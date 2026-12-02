"""Post-signature portal offer — ensure a live grant from the quote's customer.

Does not trust client-supplied customer IDs. Caller must already prove possession
of a valid public quote token for an approved quote.
"""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from .errors import ApiError, MESSAGES
from .portal_access import INVITE_TTL, PORTAL_VIEW_CAPABILITIES, normalize_portal_email
from .portal_otp import normalize_portal_phone, phone_match_key
from .rest import as_list, created_or_403
from .supabase_service import ServiceClient


def _mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) < 4:
        return ""
    return f"***{digits[-4:]}"


def _synthetic_portal_email(customer_id: str) -> str:
    compact = re.sub(r"[^a-f0-9]", "", str(customer_id).lower())[:32] or "customer"
    return f"portal+{compact}@customers.sitesecure.local"


def _hash_invite(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _mint_invite_token(service: ServiceClient, access_id: str) -> str:
    token = secrets.token_urlsafe(32)
    expires = (datetime.now(UTC) + INVITE_TTL).isoformat()
    created_or_403(
        service.post(
            "customer_portal_invite",
            {
                "access_id": access_id,
                "token_hash": _hash_invite(token),
                "expires_at": expires,
                "delivery": "copy",
            },
        )
    )
    return token


def _live_access_for_customer(service: ServiceClient, workspace_id: str, customer_id: str) -> dict | None:
    rows = as_list(
        service.get(
            "customer_portal_access",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "customer_id": f"eq.{customer_id}",
                "status": "in.(invited,active)",
                "select": "id,email,status,customer_id,workspace_id",
                "order": "created_at.desc",
                "limit": "5",
            },
        )
    )
    return rows[0] if rows else None


def ensure_portal_offer_from_approved_quote(service: ServiceClient, quote: dict[str, Any]) -> dict[str, Any]:
    """Create/reuse portal access for quote.customer_id; return OTP or invite handoff."""
    if str(quote.get("status") or "") != "approved":
        raise ApiError(403, "RESOURCE_STATE", MESSAGES["RESOURCE_STATE"], {"state": quote.get("status")})

    workspace_id = str(quote["workspace_id"])
    customer_id = str(quote.get("customer_id") or "")
    if not customer_id:
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])

    customers = as_list(
        service.get(
            "customers",
            params={
                "id": f"eq.{customer_id}",
                "workspace_id": f"eq.{workspace_id}",
                "deleted_at": "is.null",
                "select": "id,display_name,email,phone",
                "limit": "1",
            },
        )
    )
    if not customers:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    customer = customers[0]
    phone_raw = str(customer.get("phone") or "").strip()
    email_raw = str(customer.get("email") or "").strip()

    phone_norm = normalize_portal_phone(phone_raw) if phone_raw else ""
    if phone_norm and len(phone_match_key(phone_norm)) < 7:
        phone_norm = ""

    grant_email: str | None = None
    if email_raw:
        try:
            grant_email = normalize_portal_email(email_raw)
        except ValueError:
            grant_email = None
    if not grant_email:
        grant_email = _synthetic_portal_email(customer_id)

    if not phone_norm and not email_raw:
        return {
            "available": False,
            "reason": "no_contact",
            "message": "לא נמצאו פרטי קשר ללקוח לפתיחת חשבון פורטל.",
        }

    access = _live_access_for_customer(service, workspace_id, customer_id)
    if access is None:
        access = created_or_403(
            service.post(
                "customer_portal_access",
                {
                    "workspace_id": workspace_id,
                    "customer_id": customer_id,
                    "email": grant_email,
                    "status": "invited",
                    "scope": "customer",
                    "capabilities": list(PORTAL_VIEW_CAPABILITIES),
                },
            )
        )

    # Prefer OTP when customer phone is on file (possession proof).
    if phone_norm:
        return {
            "available": True,
            "mode": "otp",
            "phone": phone_norm,
            "phone_hint": _mask_phone(phone_norm),
            "login_path": f"/portal/login?phone={phone_norm}",
            "access_status": access.get("status"),
            "customer_name": customer.get("display_name") or "",
        }

    # Email invite path — requires matching Supabase Auth email on accept.
    token = _mint_invite_token(service, str(access["id"]))
    return {
        "available": True,
        "mode": "invite",
        "email_hint": grant_email.split("@")[0][:2] + "***@" + grant_email.split("@")[-1],
        "invite_path": f"/portal/invite/{token}",
        "access_status": access.get("status"),
        "customer_name": customer.get("display_name") or "",
    }
