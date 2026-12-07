"""Persist customer quote signatures as durable artifacts (documents + storage + snapshot)."""

from __future__ import annotations

import base64
import hashlib
import re
import uuid
from typing import Any

from .authz.limits import evaluate_storage_limit, raise_plan_limit
from .errors import ApiError
from .rest import as_list
from .supabase_service import ServiceClient

_DATA_URL_RE = re.compile(
    r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE | re.DOTALL,
)


def parse_signature_data_url(data_url: str) -> tuple[bytes, str]:
    """Return (raw_bytes, mime_type) for a PNG/JPEG/WebP data URL."""
    raw = (data_url or "").strip()
    match = _DATA_URL_RE.match(raw)
    if not match:
        raise ApiError(400, "VALIDATION_ERROR", "יש לחתום דיגיטלית על ההצעה")
    mime = f"image/{match.group(1).lower()}"
    if mime == "image/jpg":
        mime = "image/jpeg"
    try:
        payload = base64.b64decode(re.sub(r"\s+", "", match.group(2)), validate=False)
    except Exception as exc:
        raise ApiError(400, "VALIDATION_ERROR", "קובץ החתימה אינו תקין") from exc
    if not payload:
        raise ApiError(400, "VALIDATION_ERROR", "קובץ החתימה אינו תקין")
    return payload, mime


def _storage_used_bytes_svc(svc: ServiceClient, workspace_id: str) -> int:
    res = svc.get(
        "documents",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": "byte_size,reserved_bytes,created_at",
        },
    )
    if res.status_code != 200:
        return 0
    from datetime import UTC, datetime

    now = datetime.now(UTC)
    total = 0
    for row in res.json() or []:
        if not isinstance(row, dict):
            continue
        if row.get("byte_size") is not None:
            try:
                total += max(0, int(row.get("byte_size") or 0))
            except (TypeError, ValueError):
                pass
            continue
        created_raw = str(row.get("created_at") or "")
        try:
            created = datetime.fromisoformat(created_raw.replace("Z", "+00:00"))
        except ValueError:
            continue
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
        if (now - created).total_seconds() > 24 * 3600:
            continue
        try:
            total += max(0, int(row.get("reserved_bytes") or 0))
        except (TypeError, ValueError):
            pass
    return total


def store_signature_document(
    svc: ServiceClient,
    *,
    workspace_id: str,
    entity_type: str,
    entity_id: str,
    file_stem: str,
    signed_at: str,
    signature_data_url: str,
    plan_key: str | None = None,
) -> dict[str, Any]:
    """Upload a signature image to the private "signatures" bucket and insert a documents row.

    Path: {workspace}/{entity_type}/{entity_id}/{document_id}/{file_stem}.{ext}. Storage quota
    is checked first; the object is removed again if the documents row cannot be written.
    """
    image_bytes, mime_type = parse_signature_data_url(signature_data_url)
    document_id = str(uuid.uuid4())
    ext = "png" if mime_type == "image/png" else "jpg" if mime_type == "image/jpeg" else "webp"
    storage_bucket = "signatures"
    storage_path = f"{workspace_id}/{entity_type}/{entity_id}/{document_id}/{file_stem}.{ext}"
    checksum = hashlib.sha256(image_bytes).hexdigest()

    resolved_plan = plan_key
    if not resolved_plan:
        sub = svc.get(
            "subscriptions",
            params={"workspace_id": f"eq.{workspace_id}", "select": "plan_key", "limit": "1"},
        )
        rows = sub.json() if sub.status_code == 200 else []
        if isinstance(rows, list) and rows:
            resolved_plan = str(rows[0].get("plan_key") or "free")
        else:
            resolved_plan = "solo"

    used = _storage_used_bytes_svc(svc, workspace_id)
    raise_plan_limit(
        evaluate_storage_limit(
            plan_key=resolved_plan,
            used_bytes=used,
            requested_bytes=len(image_bytes),
        )
    )

    svc.storage_upload_bytes(storage_bucket, storage_path, image_bytes, mime_type)

    doc_res = svc.post(
        "documents",
        {
            "id": document_id,
            "workspace_id": workspace_id,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "kind": "signature",
            "storage_bucket": storage_bucket,
            "storage_path": storage_path,
            "mime_type": mime_type,
            "byte_size": len(image_bytes),
            "reserved_bytes": 0,
            "checksum": checksum,
            "original_filename": f"{file_stem}.{ext}",
            "captured_at": signed_at,
        },
    )
    # PostgREST create returns 201; as_list() only accepts 200 and would raise BUSINESS_RULE.
    if doc_res.status_code not in {200, 201}:
        try:
            svc.storage_remove(storage_bucket, storage_path)
        except Exception:
            pass
        if "PLAN_LIMIT_REACHED" in (doc_res.text or ""):
            raise ApiError(
                403,
                "PLAN_LIMIT_REACHED",
                "אין מספיק שטח אחסון להעלאת הקובץ",
                {"resource": "storage"},
            )
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לשמור את החתימה")
    raw = doc_res.json()
    docs = raw if isinstance(raw, list) else ([raw] if isinstance(raw, dict) and raw else [])
    if not docs:
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לשמור את החתימה")
    return {
        "document_id": document_id,
        "storage_bucket": storage_bucket,
        "storage_path": storage_path,
        "mime_type": mime_type,
        "byte_size": len(image_bytes),
        "checksum": checksum,
    }


def store_quote_signature_document(
    svc: ServiceClient,
    *,
    quote: dict[str, Any],
    version: int,
    signer_name: str,
    signed_at: str,
    signature_data_url: str,
    plan_key: str | None = None,
) -> dict[str, Any]:
    """Upload signature bytes and insert a documents row. Does not mutate quote_versions."""
    stored = store_signature_document(
        svc,
        workspace_id=str(quote["workspace_id"]),
        entity_type="quote",
        entity_id=str(quote["id"]),
        file_stem=f"signature-v{version}",
        signed_at=signed_at,
        signature_data_url=signature_data_url,
        plan_key=plan_key,
    )
    return {
        "signer_name": signer_name,
        "signed_at": signed_at,
        "quote_id": str(quote["id"]),
        "quote_version": int(version),
        **stored,
        "image_data_url": signature_data_url.strip(),
    }


def freeze_approval_on_version(
    svc: ServiceClient,
    *,
    workspace_id: str,
    quote_id: str,
    version: int,
    approved_at: str,
    approved_name: str,
    captured: dict[str, Any],
    approved_alternative_id: str | None = None,
) -> None:
    """Lock the approved public snapshot (status + signature artifact) onto quote_versions."""
    rows = as_list(
        svc.get(
            "quote_versions",
            params={
                "quote_id": f"eq.{quote_id}",
                "workspace_id": f"eq.{workspace_id}",
                "version": f"eq.{version}",
                "select": "id,snapshot",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", "גרסת ההצעה לא נמצאה")
    row = rows[0]
    snapshot = dict(row.get("snapshot") or {})
    public = dict(snapshot.get("public") or {})
    public["status"] = "approved"
    public["approved_at"] = approved_at
    public["approved_name"] = approved_name
    public["signature_captured"] = True
    if approved_alternative_id:
        public["approved_alternative_id"] = approved_alternative_id
    signature = dict(public.get("signature") or {}) if isinstance(public.get("signature"), dict) else {}
    signature["captured"] = captured
    public["signature"] = signature
    snapshot["public"] = public
    patched = svc.patch(
        "quote_versions",
        {"snapshot": snapshot},
        params={"id": f"eq.{row['id']}", "workspace_id": f"eq.{workspace_id}"},
    )
    if patched.status_code not in {200, 204}:
        raise ApiError(503, "API_UNAVAILABLE", "לא ניתן לנעול את גרסת ההצעה החתומה")


def _signed_pdf_storage_path(workspace_id: str, quote_id: str, version: int) -> str:
    """Deterministic path so re-approve / retries stay idempotent under UNIQUE(bucket,path)."""
    return f"{workspace_id}/quote/{quote_id}/signed-v{version}.pdf"


def find_customer_signed_quote_pdf(
    svc: ServiceClient,
    *,
    workspace_id: str,
    quote_id: str,
    version: int | None = None,
) -> dict[str, Any] | None:
    """Return the customer-visible signed PDF document row, if present."""
    rows = as_list(
        svc.get(
            "documents",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "entity_type": "eq.quote",
                "entity_id": f"eq.{quote_id}",
                "visibility": "eq.customer",
                "kind": "eq.document",
                "select": "id,storage_bucket,storage_path,original_filename,mime_type,byte_size,checksum,created_at",
                "order": "created_at.desc",
                "limit": "10",
            },
        )
    )
    for row in rows:
        if not isinstance(row, dict):
            continue
        if str(row.get("mime_type") or "") != "application/pdf":
            continue
        path = str(row.get("storage_path") or "")
        name = str(row.get("original_filename") or "")
        if version is not None:
            marker = f"signed-v{int(version)}"
            if marker not in path and marker not in name:
                continue
        if "signed" not in path.lower() and "signed" not in name.lower():
            continue
        return row
    return None


def store_signed_quote_pdf_document(
    svc: ServiceClient,
    *,
    quote: dict[str, Any],
    version: int,
    public_document: dict[str, Any],
    plan_key: str | None = None,
) -> dict[str, Any] | None:
    """Persist a customer-visible signed quote PDF. Idempotent per quote+version path.

    Does not overwrite unsigned exports. Failures should be handled by callers as
    best-effort — signature approval must remain valid even if this returns None.
    """
    from .documents.logo import attach_logo_bytes, resolve_logo_bytes
    from .quote_pdf import render_quote_pdf

    workspace_id = str(quote["workspace_id"])
    quote_id = str(quote["id"])
    existing = find_customer_signed_quote_pdf(
        svc, workspace_id=workspace_id, quote_id=quote_id, version=version
    )
    if existing:
        return {
            "document_id": existing["id"],
            "storage_bucket": existing.get("storage_bucket"),
            "storage_path": existing.get("storage_path"),
            "mime_type": existing.get("mime_type") or "application/pdf",
            "byte_size": existing.get("byte_size"),
            "checksum": existing.get("checksum"),
            "reused": True,
        }

    payload = dict(public_document)
    for banned in ("cost_total", "margin_amount", "margin_percent", "internal_notes", "cost"):
        payload.pop(banned, None)
    logo = resolve_logo_bytes(
        company=payload.get("company") if isinstance(payload.get("company"), dict) else None,
        download_fn=svc.storage_download_bytes,
    )
    payload = attach_logo_bytes(payload, logo)
    # Signed customer PDF uses the same public document presentation as the web page.
    pdf_bytes, filename = render_quote_pdf(payload, presentation="public")
    if not pdf_bytes:
        return None

    number = str(quote.get("number") or payload.get("number") or "quote").replace("/", "-")
    safe_name = f"SITE-SECURE-QUOTE-{number}-v{version}-signed.pdf"
    if not filename.lower().endswith(".pdf"):
        filename = safe_name
    else:
        # Prefer explicit signed naming so portal filters stay stable.
        filename = safe_name

    storage_bucket = "documents"
    storage_path = _signed_pdf_storage_path(workspace_id, quote_id, version)
    checksum = hashlib.sha256(pdf_bytes).hexdigest()
    document_id = str(uuid.uuid4())

    resolved_plan = plan_key
    if not resolved_plan:
        sub = svc.get(
            "subscriptions",
            params={"workspace_id": f"eq.{workspace_id}", "select": "plan_key", "limit": "1"},
        )
        rows = sub.json() if sub.status_code == 200 else []
        if isinstance(rows, list) and rows:
            resolved_plan = str(rows[0].get("plan_key") or "free")
        else:
            resolved_plan = "solo"

    used = _storage_used_bytes_svc(svc, workspace_id)
    raise_plan_limit(
        evaluate_storage_limit(
            plan_key=resolved_plan,
            used_bytes=used,
            requested_bytes=len(pdf_bytes),
        )
    )

    svc.storage_upload_bytes(storage_bucket, storage_path, pdf_bytes, "application/pdf")
    doc_res = svc.post(
        "documents",
        {
            "id": document_id,
            "workspace_id": workspace_id,
            "entity_type": "quote",
            "entity_id": quote_id,
            "kind": "document",
            "visibility": "customer",
            "storage_bucket": storage_bucket,
            "storage_path": storage_path,
            "mime_type": "application/pdf",
            "byte_size": len(pdf_bytes),
            "reserved_bytes": 0,
            "checksum": checksum,
            "original_filename": filename,
            "captured_at": quote.get("approved_at"),
        },
    )
    if doc_res.status_code not in {200, 201}:
        try:
            svc.storage_remove(storage_bucket, storage_path)
        except Exception:
            pass
        # Race: another writer inserted the deterministic path — reuse it.
        reused = find_customer_signed_quote_pdf(
            svc, workspace_id=workspace_id, quote_id=quote_id, version=version
        )
        if reused:
            return {
                "document_id": reused["id"],
                "storage_bucket": reused.get("storage_bucket"),
                "storage_path": reused.get("storage_path"),
                "mime_type": reused.get("mime_type") or "application/pdf",
                "byte_size": reused.get("byte_size"),
                "checksum": reused.get("checksum"),
                "reused": True,
            }
        return None

    raw = doc_res.json()
    docs = raw if isinstance(raw, list) else ([raw] if isinstance(raw, dict) and raw else [])
    if not docs:
        return None
    return {
        "document_id": document_id,
        "storage_bucket": storage_bucket,
        "storage_path": storage_path,
        "mime_type": "application/pdf",
        "byte_size": len(pdf_bytes),
        "checksum": checksum,
        "reused": False,
    }


def try_persist_signed_quote_pdf(
    svc: ServiceClient,
    *,
    quote: dict[str, Any],
    version: int,
    public_document: dict[str, Any],
) -> dict[str, Any] | None:
    """Best-effort wrapper — never raises into the approve success path."""
    try:
        return store_signed_quote_pdf_document(
            svc,
            quote=quote,
            version=version,
            public_document=public_document,
        )
    except Exception:
        return None
