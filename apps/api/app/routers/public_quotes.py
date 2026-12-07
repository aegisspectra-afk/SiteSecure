from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from ..deps import service_client
from ..notify import notify_quote_event, try_notify
from ..errors import ApiError, MESSAGES
from ..quote_approve_provision import provision_project_and_job_after_quote_approve
from ..quote_signature import (
    freeze_approval_on_version,
    store_quote_signature_document,
    try_persist_signed_quote_pdf,
)
from ..quote_tokens import hash_public_token
from ..rest import as_list
from ..supabase_service import ServiceClient

router = APIRouter(prefix="/api/v1/public/quotes", tags=["public-quotes"])

QUOTE_SELECT = (
    "id,workspace_id,customer_id,owner_user_id,number,status,version,valid_until,sent_at,viewed_at,"
    "approved_at,rejected_at,approved_name,rejection_reason,deleted_at,"
    "presentation_mode,approved_alternative_id"
)
DECISION_STATES = frozenset({"sent", "viewed"})


class PublicDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, max_length=200)
    reason: str | None = Field(default=None, max_length=2000)
    user_agent: str | None = Field(default=None, max_length=500)
    terms_accepted: bool | None = None
    signature_data_url: str | None = Field(default=None, max_length=400_000)
    # B3: required when the quote has multiple ועד-בית alternatives.
    chosen_alternative_id: str | None = Field(default=None, max_length=64)


def _client_meta(request: Request, body: PublicDecisionIn) -> dict:
    ua = (body.user_agent or "").strip() or (request.headers.get("user-agent") or "")[:500]
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    ip = forwarded or (request.client.host if request.client else None)
    meta: dict = {}
    if ua:
        meta["user_agent"] = ua
    if ip:
        meta["ip"] = ip
    return meta


def _as_date(value: object) -> date | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        return date.fromisoformat(raw[:10])
    except ValueError:
        return None


def _load_access(svc: ServiceClient, token: str) -> dict:
    digest = hash_public_token(token.strip())
    rows = as_list(
        svc.get(
            "quote_public_access",
            params={
                "token_hash": f"eq.{digest}",
                "select": "id,workspace_id,quote_id,version,expires_at,revoked_at",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    access = rows[0]
    if access.get("revoked_at"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    expires = access.get("expires_at")
    if not expires:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    try:
        exp = datetime.fromisoformat(str(expires).replace("Z", "+00:00"))
    except ValueError:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"]) from None
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=UTC)
    if exp < datetime.now(UTC):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return access


def _load_quote(svc: ServiceClient, access: dict) -> dict:
    rows = as_list(
        svc.get(
            "quotes",
            params={
                "id": f"eq.{access['quote_id']}",
                "workspace_id": f"eq.{access['workspace_id']}",
                "select": QUOTE_SELECT,
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    quote = rows[0]
    if quote.get("deleted_at"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return quote


def _load_version(svc: ServiceClient, access: dict) -> dict:
    rows = as_list(
        svc.get(
            "quote_versions",
            params={
                "quote_id": f"eq.{access['quote_id']}",
                "workspace_id": f"eq.{access['workspace_id']}",
                "version": f"eq.{access['version']}",
                "select": "id,version,snapshot,created_at",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return rows[0]


def _public_from_version(version_row: dict) -> dict:
    snapshot = version_row.get("snapshot") or {}
    public = snapshot.get("public")
    if not isinstance(public, dict):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return dict(public)


def _maybe_expire(svc: ServiceClient, quote: dict) -> dict:
    if quote.get("status") not in DECISION_STATES:
        return quote
    until = _as_date(quote.get("valid_until"))
    if until is None or until >= datetime.now(UTC).date():
        return quote
    res = svc.patch(
        "quotes",
        {"status": "expired"},
        params={"id": f"eq.{quote['id']}", "workspace_id": f"eq.{quote['workspace_id']}", "status": f"in.({','.join(DECISION_STATES)})"},
    )
    rows = as_list(res) if res.status_code == 200 else []
    if not rows:
        return quote
    patched = rows[0]
    _event(svc, patched, "expired", {})
    try_notify(notify_quote_event, svc, patched, "quote.expired")
    return patched


def _event(svc: ServiceClient, quote: dict, event_type: str, metadata: dict) -> None:
    try:
        svc.post(
            "quote_events",
            {
                "workspace_id": quote["workspace_id"],
                "quote_id": quote["id"],
                "event_type": event_type,
                "metadata": metadata,
            },
        )
    except Exception:
        return


def _audit(svc: ServiceClient, quote: dict, action: str, metadata: dict) -> None:
    try:
        svc.post(
            "audit_logs",
            {
                "workspace_id": quote["workspace_id"],
                "action": action,
                "entity_type": "quote",
                "entity_id": quote["id"],
                "metadata": metadata,
            },
        )
    except Exception:
        return


def _assemble(svc: ServiceClient, token: str, *, mark_viewed: bool) -> dict:
    access = _load_access(svc, token)
    quote = _maybe_expire(svc, _load_quote(svc, access))
    public = _public_from_version(_load_version(svc, access))
    live_version = int(quote.get("version") or 1)
    access_version = int(access.get("version") or 1)
    superseded = live_version != access_version
    if mark_viewed and not superseded:
        status = quote.get("status")
        now = datetime.now(UTC).isoformat()
        # A3: Draft Share is VIEW only — never promote draft → sent/viewed on open.
        # Formal publication remains staff POST /send only.
        # Legitimate tracking: formally sent → viewed on customer open.
        # B5: every subsequent open of a viewed quote also logs a viewed event (timeline count).
        if status == "sent":
            res = svc.patch(
                "quotes",
                {"status": "viewed", "viewed_at": now},
                params={
                    "id": f"eq.{quote['id']}",
                    "workspace_id": f"eq.{quote['workspace_id']}",
                    "status": "eq.sent",
                },
            )
            rows = as_list(res) if res.status_code == 200 else []
            if rows:
                quote = rows[0]
                _event(svc, quote, "viewed", {"version": access_version})
                _audit(svc, quote, "quotes.view_public", {"version": access_version, "source": "public"})
                try_notify(notify_quote_event, svc, quote, "quote.viewed")
            else:
                quote = _load_quote(svc, access)
        elif status == "viewed":
            _event(svc, quote, "viewed", {"version": access_version, "repeat": True})
            _audit(
                svc,
                quote,
                "quotes.view_public",
                {"version": access_version, "source": "public", "repeat": True},
            )
    can_decide = (not superseded) and quote.get("status") in DECISION_STATES
    public["status"] = "superseded" if superseded else quote.get("status")
    public["superseded"] = superseded
    public["can_approve"] = can_decide
    public["can_reject"] = can_decide
    public["live_version"] = live_version
    public["access_version"] = access_version
    public["viewed_at"] = quote.get("viewed_at")
    public["approved_at"] = quote.get("approved_at")
    public["rejected_at"] = quote.get("rejected_at")
    public["approved_name"] = quote.get("approved_name")
    signature = public.get("signature") if isinstance(public.get("signature"), dict) else {}
    captured = signature.get("captured") if isinstance(signature.get("captured"), dict) else None
    public["signature_captured"] = bool(captured) or bool(
        quote.get("approved_at") and quote.get("approved_name")
    )
    from ..public_quote_extras import attach_item_thumbnails

    # Thumbnails are derived from frozen item catalog_snapshot fields only.
    attach_item_thumbnails(public)
    # system_summary and commercial fields must come from quote_versions.snapshot only.
    # Do not overlay live system_designs / quote_items onto a published version.
    # B6: resolve frozen tour photo refs to short-lived signed URLs for the customer.
    tour = public.get("site_tour_photos")
    if isinstance(tour, list) and tour:
        resolved = []
        for row in tour[:10]:
            if not isinstance(row, dict):
                continue
            bucket = row.get("storage_bucket")
            path = row.get("storage_path")
            out = {"id": str(row.get("id") or ""), "url": row.get("url")}
            if bucket and path and not out.get("url"):
                try:
                    signed = svc.storage_sign_download(str(bucket), str(path), expires_in=3600)
                    out["url"] = signed if isinstance(signed, str) else None
                except Exception:
                    out["url"] = None
            resolved.append(out)
        public["site_tour_photos"] = resolved
    return public


@router.get("/{token}")
def get_public_quote(
    token: str,
    svc: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    return _assemble(svc, token, mark_viewed=True)


@router.get("/{token}/pdf")
def get_public_quote_pdf(
    token: str,
    svc: Annotated[ServiceClient, Depends(service_client)],
    inline: bool = False,
):
    from ..documents.logo import attach_logo_bytes, resolve_logo_bytes
    from ..pdf_response import pdf_response
    from ..quote_pdf import render_quote_pdf

    public = _assemble(svc, token, mark_viewed=False)
    for banned in ("cost_total", "margin_amount", "margin_percent", "internal_notes", "cost"):
        public.pop(banned, None)
    logo = resolve_logo_bytes(
        company=public.get("company") if isinstance(public.get("company"), dict) else None,
        download_fn=svc.storage_download_bytes,
    )
    public = attach_logo_bytes(public, logo)
    # Public token PDF must match QuoteDocument presentation="public"
    pdf_bytes, filename = render_quote_pdf(public, presentation="public")
    return pdf_response(pdf_bytes, filename, inline=inline)


@router.post("/{token}/approve")
def approve_public_quote(
    token: str,
    body: PublicDecisionIn,
    request: Request,
    svc: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    access = _load_access(svc, token)
    quote = _maybe_expire(svc, _load_quote(svc, access))
    if int(quote.get("version") or 1) != int(access.get("version") or 1):
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": "superseded"})
    if quote.get("status") not in DECISION_STATES:
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": quote.get("status")})
    from ..quote_value_guard import assert_quote_has_billable_value

    public_pre = _public_from_version(_load_version(svc, access))
    assert_quote_has_billable_value(public_pre, public_pre.get("items") if isinstance(public_pre.get("items"), list) else [])
    if not body.terms_accepted:
        raise ApiError(400, "VALIDATION_ERROR", "יש לאשר את תנאי ההצעה לפני החתימה")
    name = (body.name or "").strip() or None
    if not name:
        raise ApiError(400, "VALIDATION_ERROR", "יש להזין שם מלא לאישור")
    signature = (body.signature_data_url or "").strip() or None
    if not signature or not signature.startswith("data:image/"):
        raise ApiError(400, "VALIDATION_ERROR", "יש לחתום דיגיטלית על ההצעה")
    if len(signature) > 350_000:
        raise ApiError(400, "VALIDATION_ERROR", "קובץ החתימה גדול מדי")

    # B3: when the frozen public payload (or live quote) has alternatives, require a choice.
    alts = public_pre.get("alternatives") if isinstance(public_pre.get("alternatives"), list) else []
    mode = str(quote.get("presentation_mode") or public_pre.get("presentation_mode") or "single")
    chosen_alt = (body.chosen_alternative_id or "").strip() or None
    if mode == "alternatives" or len(alts) > 1:
        if not chosen_alt:
            raise ApiError(400, "VALIDATION_ERROR", "יש לבחור חלופה לפני האישור")
        allowed_ids = {str(a.get("id")) for a in alts if isinstance(a, dict) and a.get("id")}
        if allowed_ids and chosen_alt not in allowed_ids:
            raise ApiError(400, "VALIDATION_ERROR", "החלופה שנבחרה אינה שייכת להצעה זו")

    now = datetime.now(UTC).isoformat()
    # Store signature artifact first so we never approve without a durable ink capture.
    captured = store_quote_signature_document(
        svc,
        quote=quote,
        version=int(access["version"]),
        signer_name=name,
        signed_at=now,
        signature_data_url=signature,
    )
    approve_patch: dict = {"status": "approved", "approved_at": now, "approved_name": name}
    if chosen_alt:
        approve_patch["approved_alternative_id"] = chosen_alt
    patched = svc.patch(
        "quotes",
        approve_patch,
        params={
            "id": f"eq.{quote['id']}",
            "workspace_id": f"eq.{quote['workspace_id']}",
            "status": f"in.({','.join(DECISION_STATES)})",
            "version": f"eq.{access['version']}",
        },
    )
    rows = as_list(patched) if patched.status_code == 200 else []
    if not rows:
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": quote.get("status")})
    quote = rows[0]
    freeze_approval_on_version(
        svc,
        workspace_id=str(quote["workspace_id"]),
        quote_id=str(quote["id"]),
        version=int(access["version"]),
        approved_at=str(quote.get("approved_at") or now),
        approved_name=name,
        captured=captured,
        approved_alternative_id=chosen_alt,
    )
    # Reload frozen public snapshot for durable signed PDF + response payload.
    frozen_public = _public_from_version(_load_version(svc, access))
    # Best-effort: customer-visible signed PDF. Must not invalidate a persisted signature.
    signed_pdf = try_persist_signed_quote_pdf(
        svc,
        quote=quote,
        version=int(access["version"]),
        public_document=frozen_public,
    )
    client_meta = _client_meta(request, body)
    event_meta = {
        "version": access["version"],
        "name": name,
        "terms_accepted": True,
        # Stable product consent copy id — keep aligned with quote_snapshot.SIGNATURE_BLOCK
        # and web i18n `cqxTermsAccept` / `cqxTermsAcceptVersion`.
        "consent_text_version": "cqx_terms_v1",
        "consent_text": (
            "קראתי את הצעת המחיר, את הפרטים ואת התנאים המפורטים בה, ואני מאשר/ת אותם."
        ),
        "has_signature": True,
        "signature_document_id": captured.get("document_id"),
        "signature_storage_path": captured.get("storage_path"),
        "signature_checksum": captured.get("checksum"),
        # Server-authoritative commercial freeze (never trust browser totals).
        "customer_id": quote.get("customer_id"),
        "total_gross": quote.get("total_gross"),
        "currency": quote.get("currency") or frozen_public.get("currency") or "ILS",
        "quote_number": quote.get("number"),
        **({"chosen_alternative_id": chosen_alt} if chosen_alt else {}),
        **(
            {"signed_pdf_document_id": signed_pdf.get("document_id")}
            if isinstance(signed_pdf, dict) and signed_pdf.get("document_id")
            else {"signed_pdf_persisted": False}
        ),
        **client_meta,
    }
    _event(svc, quote, "signed", {**event_meta, "signature_bytes": captured.get("byte_size")})
    _event(svc, quote, "approved", event_meta)
    try_notify(notify_quote_event, svc, quote, "quote.approved")
    provision_project_and_job_after_quote_approve(svc, quote)
    _audit(
        svc,
        quote,
        "quotes.approve",
        {
            "version": access["version"],
            "source": "public",
            "has_signature": True,
            "signature_document_id": captured.get("document_id"),
            **(
                {"signed_pdf_document_id": signed_pdf.get("document_id")}
                if isinstance(signed_pdf, dict) and signed_pdf.get("document_id")
                else {}
            ),
            **client_meta,
        },
    )
    public = frozen_public
    public["status"] = "approved"
    public["superseded"] = False
    public["can_approve"] = False
    public["can_reject"] = False
    public["approved_at"] = quote.get("approved_at")
    public["approved_name"] = quote.get("approved_name")
    public["signature_captured"] = True
    if isinstance(signed_pdf, dict) and signed_pdf.get("document_id"):
        public["signed_pdf_document_id"] = signed_pdf["document_id"]
    return public


@router.post("/{token}/reject")
def reject_public_quote(
    token: str,
    body: PublicDecisionIn,
    request: Request,
    svc: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    access = _load_access(svc, token)
    quote = _maybe_expire(svc, _load_quote(svc, access))
    if int(quote.get("version") or 1) != int(access.get("version") or 1):
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": "superseded"})
    if quote.get("status") not in DECISION_STATES:
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": quote.get("status")})
    now = datetime.now(UTC).isoformat()
    reason = (body.reason or "").strip() or None
    patched = svc.patch(
        "quotes",
        {"status": "rejected", "rejected_at": now, "rejection_reason": reason},
        params={
            "id": f"eq.{quote['id']}",
            "workspace_id": f"eq.{quote['workspace_id']}",
            "status": f"in.({','.join(DECISION_STATES)})",
            "version": f"eq.{access['version']}",
        },
    )
    rows = as_list(patched) if patched.status_code == 200 else []
    if not rows:
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": quote.get("status")})
    quote = rows[0]
    event_meta = {"version": access["version"], "reason": reason, **_client_meta(request, body)}
    _event(svc, quote, "rejected", event_meta)
    _audit(svc, quote, "quotes.reject", {"version": access["version"], "source": "public", **_client_meta(request, body)})
    try_notify(notify_quote_event, svc, quote, "quote.rejected")
    public = _public_from_version(_load_version(svc, access))
    public["status"] = "rejected"
    public["superseded"] = False
    public["can_approve"] = False
    public["can_reject"] = False
    public["rejected_at"] = quote.get("rejected_at")
    return public


@router.post("/{token}/portal-offer")
def public_quote_portal_offer(
    token: str,
    svc: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    """After approve+sign: ensure a portal grant for the quote's customer (server-side).

    Optional — skipping this endpoint must not affect approval/signature validity.
    """
    from ..portal_offer import ensure_portal_offer_from_approved_quote

    access = _load_access(svc, token)
    quote = _maybe_expire(svc, _load_quote(svc, access))
    if int(quote.get("version") or 1) != int(access.get("version") or 1):
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": "superseded"})
    return ensure_portal_offer_from_approved_quote(svc, quote)
