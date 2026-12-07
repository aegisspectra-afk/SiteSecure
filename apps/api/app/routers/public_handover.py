"""Public installation handover certificate — token access + PDF."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from ..deps import service_client
from ..errors import ApiError, MESSAGES
from ..handover_pdf import render_handover_pdf
from ..installation_complete import assemble_handover_document
from ..pdf_response import pdf_response
from ..quote_tokens import hash_public_token
from ..rest import as_list
from ..supabase_service import ServiceClient

router = APIRouter(prefix="/api/v1/public/handover", tags=["public-handover"])

_RATE: dict[str, list[float]] = {}
# Overridable in tests — production stays at 60/minute per IP.
RATE_LIMIT = 60
RATE_WINDOW_SECONDS = 60.0


def clear_rate_limit_buckets() -> None:
    """Test helper: reset in-memory public handover rate buckets."""
    _RATE.clear()


def _rate_limit(request: Request, *, limit: int | None = None, window: float | None = None) -> None:
    lim = RATE_LIMIT if limit is None else limit
    win = RATE_WINDOW_SECONDS if window is None else window
    ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    ip = ip or (request.client.host if request.client else "unknown")
    now = datetime.now(UTC).timestamp()
    bucket = [t for t in _RATE.get(ip, []) if now - t < win]
    if len(bucket) >= lim:
        raise ApiError(429, "RATE_LIMITED", "יותר מדי בקשות")
    bucket.append(now)
    _RATE[ip] = bucket


def _load_access(svc: ServiceClient, token: str) -> dict:
    digest = hash_public_token(token.strip())
    rows = as_list(
        svc.get(
            "handover_public_access",
            params={
                "token_hash": f"eq.{digest}",
                "select": "id,workspace_id,job_id,expires_at,revoked_at",
                "limit": "1",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    access = rows[0]
    if access.get("revoked_at"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    try:
        exp = datetime.fromisoformat(str(access.get("expires_at") or "").replace("Z", "+00:00"))
    except ValueError as exc:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"]) from exc
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=UTC)
    if exp < datetime.now(UTC):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return access


@router.get("/{token}")
def get_public_handover(
    token: str,
    request: Request,
    svc: Annotated[ServiceClient, Depends(service_client)],
) -> dict[str, Any]:
    _rate_limit(request)
    access = _load_access(svc, token)
    document = assemble_handover_document(svc, access)
    # Public payload gets the legal projection only; raw snapshot stays in completion_result.
    document.pop("legal_snapshot", None)
    return document


@router.get("/{token}/pdf")
def get_public_handover_pdf(
    token: str,
    request: Request,
    svc: Annotated[ServiceClient, Depends(service_client)],
    form: str = Query(default="digital"),
) -> Response:
    _rate_limit(request)
    access = _load_access(svc, token)
    document = assemble_handover_document(svc, access)
    variant = (form or "digital").strip().lower()
    if variant not in {"digital", "physical"}:
        raise ApiError(400, "VALIDATION_ERROR", "סוג טופס לא תקין", {"field": "form"})
    if variant == "physical" and isinstance(document.get("delivery"), dict):
        delivery = dict(document["delivery"])
        rsig = delivery.get("recipient_signature") if isinstance(delivery.get("recipient_signature"), dict) else {}
        dsig = delivery.get("deliverer_signature") if isinstance(delivery.get("deliverer_signature"), dict) else {}
        delivery["recipient_signature"] = {**rsig, "image_data_url": None, "confirmation_text": None}
        delivery["deliverer_signature"] = {**dsig, "image_data_url": None}
        delivery["signing_mode"] = "physical"
        delivery["signing_mode_label"] = "מסירה פיזית"
        document = {**document, "delivery": delivery}
    raw, filename = render_handover_pdf(document, form_variant=variant)
    return pdf_response(raw, filename)
