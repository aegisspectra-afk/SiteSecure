"""Staff controls and customer portal reads.

Portal principals are authenticated Supabase users with a customer_portal_access
row. They are never inserted into workspace_memberships.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from ..audit import write_audit
from ..authz.engine import authorize
from ..deps import current_user, load_authz_context, service_client, user_client
from ..portal_session_auth import PortalAuth, portal_auth_flexible, require_portal_grant
from ..errors import MESSAGES, ApiError
from ..portal_access import (
    INVITE_TTL,
    PORTAL_DOCUMENT_BUCKETS,
    PORTAL_PHOTO_MAX_BYTES,
    PORTAL_VIEW_CAPABILITIES,
    QUOTE_PORTAL_STATUSES,
    document_visible,
    has_capability,
    normalize_portal_email,
    portal_allowed_site_ids,
    portal_quote_openable,
    portal_ui_status,
    project_document,
    project_equipment,
    project_installation,
    project_profile,
    project_quote,
    project_service_call,
    project_site,
    project_system,
    project_warranty,
    should_touch_login,
)
from ..quote_tokens import hash_public_token, new_public_token
from ..rest import as_list, created_or_403, patched_or_403
from ..supabase_service import ServiceClient
from ..supabase_user import UserClient

router = APIRouter(prefix="/api/v1", tags=["customer-portal"])


class PortalEnableIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=320)


class PortalScopeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scope: str = Field(pattern=r"^(customer|sites)$")
    site_ids: list[str] = Field(default_factory=list, max_length=200)


class PortalTokenIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=16, max_length=512)


class PortalServiceCallIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    site_id: str
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    priority: str = "normal"
    equipment_id: str | None = None


class PortalPhotoUploadIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mime_type: str = Field(min_length=3, max_length=120)
    original_filename: str | None = Field(default=None, max_length=200)
    byte_size: int = Field(ge=1, le=PORTAL_PHOTO_MAX_BYTES)


class PortalPhotoCompleteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    byte_size: int | None = Field(default=None, ge=0, le=PORTAL_PHOTO_MAX_BYTES)
    mime_type: str | None = Field(default=None, max_length=120)


SAFE_PORTAL_FILENAME = re.compile(r"[^A-Za-z0-9._-]+")


def _now() -> datetime:
    return datetime.now(UTC)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _raise_decision(decision) -> None:
    if not decision.allowed:
        status = 401 if decision.code == "UNAUTHENTICATED" else 403
        raise ApiError(status, decision.code or "PERMISSION_DENIED", decision.message_he, decision.details)


def _require_customer(client: UserClient, workspace_id: UUID, customer_id: UUID) -> dict:
    res = client.get(
        "customers",
        params={
            "id": f"eq.{customer_id}",
            "workspace_id": f"eq.{workspace_id}",
            "deleted_at": "is.null",
            "select": "id,email",
        },
    )
    rows = as_list(res)
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return rows[0]


def _contact_id(client: UserClient, workspace_id: UUID, customer_id: UUID, email: str) -> str | None:
    res = client.get(
        "customer_contacts",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "customer_id": f"eq.{customer_id}",
            "select": "id,email",
        },
    )
    for row in as_list(res):
        if str(row.get("email") or "").strip().lower() == email:
            return str(row["id"])
    return None


def _live_access(service: ServiceClient, workspace_id: UUID, customer_id: UUID, email: str) -> dict | None:
    res = service.get(
        "customer_portal_access",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "customer_id": f"eq.{customer_id}",
            "email": f"eq.{email}",
            "status": "in.(invited,active)",
            "select": "id,status",
            "limit": "1",
        },
    )
    rows = as_list(res)
    return rows[0] if rows else None


def _access_or_404(service: ServiceClient, workspace_id: UUID, customer_id: UUID, access_id: UUID) -> dict:
    res = service.get(
        "customer_portal_access",
        params={
            "id": f"eq.{access_id}",
            "workspace_id": f"eq.{workspace_id}",
            "customer_id": f"eq.{customer_id}",
            "select": "*",
            "limit": "1",
        },
    )
    rows = as_list(res)
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return rows[0]


def _latest_invites(service: ServiceClient, access_ids: list[str]) -> dict[str, dict]:
    if not access_ids:
        return {}
    joined = ",".join(access_ids)
    res = service.get(
        "customer_portal_invite",
        params={
            "access_id": f"in.({joined})",
            "select": "id,access_id,expires_at,consumed_at,revoked_at,created_at",
            "order": "created_at.desc",
        },
    )
    found: dict[str, dict] = {}
    for row in as_list(res):
        key = str(row["access_id"])
        if key not in found:
            found[key] = row
    return found


def _site_grants_by_access(service: ServiceClient, access_ids: list[str]) -> dict[str, list[str]]:
    if not access_ids:
        return {}
    joined = ",".join(access_ids)
    res = service.get(
        "customer_portal_site_grants",
        params={"access_id": f"in.({joined})", "select": "access_id,site_id"},
    )
    found: dict[str, list[str]] = {}
    for row in as_list(res):
        key = str(row["access_id"])
        found.setdefault(key, []).append(str(row["site_id"]))
    return found


def _validate_customer_site_ids(
    service: ServiceClient, workspace_id: UUID, customer_id: UUID, site_ids: list[str]
) -> list[str]:
    unique = list(dict.fromkeys(str(s).strip() for s in site_ids if str(s).strip()))
    if not unique:
        return []
    joined = ",".join(unique)
    res = service.get(
        "sites",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "customer_id": f"eq.{customer_id}",
            "deleted_at": "is.null",
            "id": f"in.({joined})",
            "select": "id",
        },
    )
    found = {str(row["id"]) for row in as_list(res)}
    if len(found) != len(unique):
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    return unique


def _sync_site_grants(service: ServiceClient, access_id: str, site_ids: list[str]) -> None:
    service.delete("customer_portal_site_grants", params={"access_id": f"eq.{access_id}"})
    for site_id in site_ids:
        created_or_403(
            service.post(
                "customer_portal_site_grants",
                {"access_id": access_id, "site_id": site_id},
            )
        )


def _public_access(row: dict, invite: dict | None, *, site_ids: list[str] | None = None) -> dict:
    status = portal_ui_status(row, invite)
    expires = (invite or {}).get("expires_at")
    scope = str(row.get("scope") or "customer")
    payload = {
        "id": row["id"],
        "email": row["email"],
        "status": status,
        "contact_id": row.get("contact_id"),
        "last_login_at": row.get("last_login_at"),
        "created_at": row.get("created_at"),
        "expires_at": expires if status in {"invited", "expired"} else None,
        "scope": scope,
    }
    if scope == "sites":
        payload["site_ids"] = list(site_ids) if site_ids is not None else []
    return payload


def _mint_invite(
    service: ServiceClient,
    access_id: str,
    actor_id: str,
    *,
    delivery: str,
) -> str:
    service.patch(
        "customer_portal_invite",
        {"revoked_at": _now().isoformat()},
        params={
            "access_id": f"eq.{access_id}",
            "consumed_at": "is.null",
            "revoked_at": "is.null",
        },
    )
    token = secrets.token_urlsafe(32)
    created_or_403(
        service.post(
            "customer_portal_invite",
            {
                "access_id": access_id,
                "token_hash": _hash_token(token),
                "expires_at": (_now() + INVITE_TTL).isoformat(),
                "delivery": delivery,
                "created_by": actor_id,
            },
        )
    )
    return token


def _rpc_error(text: str) -> ApiError:
    if "PORTAL_INVITE_EMAIL_MISMATCH" in text:
        return ApiError(403, "PORTAL_INVITE_EMAIL_MISMATCH", MESSAGES["PORTAL_INVITE_EMAIL_MISMATCH"])
    if "UNAUTHENTICATED" in text:
        return ApiError(401, "UNAUTHENTICATED", MESSAGES["UNAUTHENTICATED"])
    return ApiError(400, "PORTAL_INVITE_INVALID", MESSAGES["PORTAL_INVITE_INVALID"])


@router.get("/workspaces/{workspace_id}/customers/{customer_id}/portal")
def list_customer_portal(
    workspace_id: UUID,
    customer_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="customer_portal.view"))
    _require_customer(client, workspace_id, customer_id)
    res = service.get(
        "customer_portal_access",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "customer_id": f"eq.{customer_id}",
            "select": "id,email,status,contact_id,last_login_at,created_at,scope",
            "order": "created_at.desc",
        },
    )
    rows = as_list(res)
    access_ids = [str(row["id"]) for row in rows]
    invites = _latest_invites(service, access_ids)
    site_grants = _site_grants_by_access(service, access_ids)
    return {
        "access": [
            _public_access(row, invites.get(str(row["id"])), site_ids=site_grants.get(str(row["id"]), []))
            for row in rows
        ]
    }


@router.post("/workspaces/{workspace_id}/customers/{customer_id}/portal")
def enable_customer_portal(
    workspace_id: UUID,
    customer_id: UUID,
    body: PortalEnableIn,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="customer_portal.create"))
    _require_customer(client, workspace_id, customer_id)
    try:
        email = normalize_portal_email(body.email)
    except ValueError:
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"]) from None
    if _live_access(service, workspace_id, customer_id, email):
        raise ApiError(409, "PORTAL_ALREADY_ENABLED", MESSAGES["PORTAL_ALREADY_ENABLED"])
    created = created_or_403(
        service.post(
            "customer_portal_access",
            {
                "workspace_id": str(workspace_id),
                "customer_id": str(customer_id),
                "contact_id": _contact_id(client, workspace_id, customer_id, email),
                "email": email,
                "status": "invited",
                "scope": "customer",
                "capabilities": list(PORTAL_VIEW_CAPABILITIES),
                "enabled_by": user["id"],
            },
        )
    )
    token = _mint_invite(service, str(created["id"]), user["id"], delivery="copy")
    write_audit(
        client,
        str(workspace_id),
        "customer_portal.enable",
        entity_type="customer_portal_access",
        entity_id=str(created["id"]),
        metadata={"result": "success", "customer_id": str(customer_id)},
    )
    write_audit(
        client,
        str(workspace_id),
        "customer_portal.invite_create",
        entity_type="customer_portal_access",
        entity_id=str(created["id"]),
        metadata={"result": "success", "delivery": "copy"},
    )
    invite = {"expires_at": (_now() + INVITE_TTL).isoformat(), "consumed_at": None, "revoked_at": None}
    payload = _public_access({**created, "status": "invited"}, invite)
    payload["token"] = token
    return payload


@router.post("/workspaces/{workspace_id}/customers/{customer_id}/portal/{access_id}/link")
def copy_customer_portal_link(
    workspace_id: UUID,
    customer_id: UUID,
    access_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    return _rotate_invite(
        workspace_id,
        customer_id,
        access_id,
        client,
        user,
        service,
        action="customer_portal.manage",
        audit_action="customer_portal.invite_copy",
        delivery="copy",
    )


@router.post("/workspaces/{workspace_id}/customers/{customer_id}/portal/{access_id}/resend")
def resend_customer_portal(
    workspace_id: UUID,
    customer_id: UUID,
    access_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    return _rotate_invite(
        workspace_id,
        customer_id,
        access_id,
        client,
        user,
        service,
        action="customer_portal.manage",
        audit_action="customer_portal.invite_resend",
        delivery="copy",
    )


def _rotate_invite(
    workspace_id: UUID,
    customer_id: UUID,
    access_id: UUID,
    client: UserClient,
    user: dict,
    service: ServiceClient,
    *,
    action: str,
    audit_action: str,
    delivery: str,
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action=action))
    _require_customer(client, workspace_id, customer_id)
    access = _access_or_404(service, workspace_id, customer_id, access_id)
    if access["status"] != "invited":
        raise ApiError(409, "PORTAL_NOT_INVITED", MESSAGES["PORTAL_NOT_INVITED"])
    token = _mint_invite(service, str(access_id), user["id"], delivery=delivery)
    write_audit(
        client,
        str(workspace_id),
        audit_action,
        entity_type="customer_portal_access",
        entity_id=str(access_id),
        metadata={"result": "success", "delivery": delivery},
    )
    invite = {"expires_at": (_now() + INVITE_TTL).isoformat(), "consumed_at": None, "revoked_at": None}
    payload = _public_access(access, invite)
    payload["token"] = token
    return payload


@router.post("/workspaces/{workspace_id}/customers/{customer_id}/portal/{access_id}/revoke")
def revoke_customer_portal(
    workspace_id: UUID,
    customer_id: UUID,
    access_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="customer_portal.revoke"))
    _require_customer(client, workspace_id, customer_id)
    access = _access_or_404(service, workspace_id, customer_id, access_id)
    if access["status"] == "revoked":
        return _public_access(access, None)
    now = _now().isoformat()
    patched = service.patch(
        "customer_portal_access",
        {"status": "revoked", "revoked_at": now, "revoked_by": user["id"]},
        params={"id": f"eq.{access_id}"},
    )
    rows = as_list(patched)
    service.patch(
        "customer_portal_invite",
        {"revoked_at": now},
        params={
            "access_id": f"eq.{access_id}",
            "consumed_at": "is.null",
            "revoked_at": "is.null",
        },
    )
    write_audit(
        client,
        str(workspace_id),
        "customer_portal.revoke",
        entity_type="customer_portal_access",
        entity_id=str(access_id),
        metadata={"result": "success", "customer_id": str(customer_id)},
    )
    current = rows[0] if rows else {**access, "status": "revoked", "last_login_at": access.get("last_login_at")}
    return _public_access(current, None)


@router.patch("/workspaces/{workspace_id}/customers/{customer_id}/portal/{access_id}/scope")
def patch_customer_portal_scope(
    workspace_id: UUID,
    customer_id: UUID,
    access_id: UUID,
    body: PortalScopeIn,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="customer_portal.manage"))
    _require_customer(client, workspace_id, customer_id)
    access = _access_or_404(service, workspace_id, customer_id, access_id)
    if access.get("status") == "revoked":
        raise ApiError(409, "PORTAL_REVOKED", MESSAGES["NOT_FOUND"])
    scope = body.scope
    if scope == "sites" and not body.site_ids:
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    validated_ids: list[str] = []
    if scope == "sites":
        validated_ids = _validate_customer_site_ids(service, workspace_id, customer_id, body.site_ids)
    patched = patched_or_403(
        service.patch(
            "customer_portal_access",
            {"scope": scope},
            params={"id": f"eq.{access_id}"},
        )
    )
    rows = as_list(patched)
    current = rows[0] if rows else {**access, "scope": scope}
    if scope == "sites":
        _sync_site_grants(service, str(access_id), validated_ids)
    else:
        service.delete("customer_portal_site_grants", params={"access_id": f"eq.{access_id}"})
    invites = _latest_invites(service, [str(access_id)])
    invite = invites.get(str(access_id))
    site_ids = validated_ids if scope == "sites" else []
    write_audit(
        client,
        str(workspace_id),
        "customer_portal.scope_update",
        entity_type="customer_portal_access",
        entity_id=str(access_id),
        metadata={
            "result": "success",
            "customer_id": str(customer_id),
            "scope": scope,
            "site_count": len(site_ids),
        },
    )
    return _public_access(current, invite, site_ids=site_ids)


@router.get("/portal/invites/peek")
def peek_portal_invite(
    token: str,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> dict:
    raw = (token or "").strip()
    if len(raw) < 16:
        return {"status": "invalid"}
    res = client.rpc("peek_customer_portal_invite", {"p_token": raw})
    if res.status_code != 200:
        text = res.text or ""
        if "UNAUTHENTICATED" in text:
            raise ApiError(401, "UNAUTHENTICATED", MESSAGES["UNAUTHENTICATED"])
        return {"status": "invalid"}
    payload = res.json() or {}
    if not isinstance(payload, dict):
        return {"status": "invalid"}
    status = str(payload.get("status") or "invalid")
    if status != "valid":
        if status in {"invalid", "expired", "consumed", "revoked"}:
            return {"status": status}
        return {"status": "invalid"}
    invited = str(payload.get("email") or "").strip().lower()
    current = str(user.get("email") or "").strip().lower()
    if invited and current and invited != current:
        return {"status": "wrong_account", "email": invited}
    return {
        "status": "valid",
        "email": invited or None,
        "customer_name": payload.get("customer_name"),
        "workspace_name": payload.get("workspace_name"),
        "expires_at": payload.get("expires_at"),
    }


@router.post("/portal/invites/accept")
def accept_portal_invite(
    body: PortalTokenIn,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> dict:
    res = client.rpc("accept_customer_portal_invite", {"p_token": body.token.strip()})
    if res.status_code != 200:
        raise _rpc_error(res.text or "")
    access_id = res.json()
    if not access_id:
        raise ApiError(400, "PORTAL_INVITE_INVALID", MESSAGES["PORTAL_INVITE_INVALID"])
    return {"access_id": str(access_id).strip('"'), "status": "active"}


@router.get("/portal/session")
def portal_session(
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    if auth.mode == "session":
        joined = ",".join(sorted(auth.access_ids))
        res = service.get(
            "customer_portal_access",
            params={
                "id": f"in.({joined})",
                "status": "eq.active",
                "select": "id,customer_id,workspace_id,capabilities,customers(display_name)",
                "order": "created_at.asc",
            },
        )
    else:
        res = service.get(
            "customer_portal_access",
            params={
                "portal_user_id": f"eq.{auth.user_id}",
                "status": "eq.active",
                "select": "id,customer_id,workspace_id,capabilities,customers(display_name)",
                "order": "created_at.asc",
            },
        )
    grants = []
    for row in as_list(res):
        nested = row.get("customers")
        if isinstance(nested, list):
            nested = nested[0] if nested else None
        name = nested.get("display_name") if isinstance(nested, dict) else ""
        grants.append(
            {
                "access_id": row["id"],
                "customer_id": row["customer_id"],
                "customer_name": name or "",
                "capabilities": list(row.get("capabilities") or []),
            }
        )
    return {"grants": grants}


@router.get("/portal/access/{access_id}")
def portal_home(
    access_id: UUID,
    request: Request,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    uid = auth.user_id or auth.session_id or "portal-session"
    _touch_login(service, grant, uid, request)
    payload = _build_home(service, grant)
    payload["installer_brand"] = _workspace_brand(service, grant["workspace_id"])
    return payload


@router.post("/portal/access/{access_id}/documents/{document_id}/url")
def portal_document_url(
    access_id: UUID,
    document_id: UUID,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.documents.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    home_ids = _ownership_ids(service, grant)
    res = service.get(
        "documents",
        params={
            "id": f"eq.{document_id}",
            "workspace_id": f"eq.{grant['workspace_id']}",
            "select": "id,entity_type,entity_id,kind,visibility,storage_bucket,storage_path",
            "limit": "1",
        },
    )
    rows = as_list(res)
    if not rows or not document_visible(rows[0], customer_id=str(grant["customer_id"]), **home_ids):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = rows[0]
    bucket = str(row.get("storage_bucket") or "")
    path = str(row.get("storage_path") or "")
    if bucket not in PORTAL_DOCUMENT_BUCKETS or not path:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return {"url": service.storage_sign_download(bucket, path, expires_in=60)}


@router.post("/portal/access/{access_id}/service-calls")
def portal_create_service_call(
    access_id: UUID,
    body: PortalServiceCallIn,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.service.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    workspace_id = grant["workspace_id"]
    customer_id = grant["customer_id"]
    site_rows = as_list(
        service.get(
            "sites",
            params={
                "id": f"eq.{body.site_id}",
                "workspace_id": f"eq.{workspace_id}",
                "customer_id": f"eq.{customer_id}",
                "deleted_at": "is.null",
                "select": "id",
                "limit": "1",
            },
        )
    )
    if not site_rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    _portal_assert_site_allowed(service, grant, body.site_id)
    if body.equipment_id:
        eq_rows = as_list(
            service.get(
                "equipment",
                params={
                    "id": f"eq.{body.equipment_id}",
                    "workspace_id": f"eq.{workspace_id}",
                    "site_id": f"eq.{body.site_id}",
                    "select": "id,site_id",
                    "limit": "1",
                },
            )
        )
        if not eq_rows:
            raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    payload = {
        "workspace_id": str(workspace_id),
        "customer_id": str(customer_id),
        "site_id": body.site_id,
        "title": body.title.strip(),
        "priority": body.priority,
        "status": "open",
        "description": (body.description or "").strip() or None,
    }
    if body.equipment_id:
        payload["equipment_id"] = body.equipment_id
    row = created_or_403(service.post("service_calls", payload))
    return project_service_call(row)


@router.post("/portal/access/{access_id}/service-calls/{call_id}/photos/upload")
def portal_service_call_photo_upload(
    access_id: UUID,
    call_id: UUID,
    body: PortalPhotoUploadIn,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.service.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    mime = (body.mime_type or "").lower()
    if not mime.startswith("image/"):
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    _portal_load_service_call(service, grant, access_id, call_id)
    workspace_id = str(grant["workspace_id"])
    document_id = str(uuid.uuid4())
    filename = _portal_safe_filename(body.original_filename)
    storage_path = _portal_assert_storage_path(
        workspace_id,
        f"{workspace_id}/service_call/{call_id}/{document_id}/{filename}",
    )
    row = created_or_403(
        service.post(
            "documents",
            {
                "id": document_id,
                "workspace_id": workspace_id,
                "entity_type": "service_call",
                "entity_id": str(call_id),
                "kind": "photo",
                "visibility": "customer",
                "storage_bucket": "photos",
                "storage_path": storage_path,
                "mime_type": body.mime_type,
                "original_filename": body.original_filename,
                "reserved_bytes": body.byte_size,
            },
        )
    )
    signed = service.storage_sign_upload("photos", storage_path)
    return {
        "document_id": row["id"],
        "storage_bucket": "photos",
        "storage_path": storage_path,
        "upload_url": signed["upload_url"],
        "expires_in": signed.get("expires_in", 7200),
    }


@router.post("/portal/access/{access_id}/service-calls/{call_id}/photos/{document_id}/complete")
def portal_service_call_photo_complete(
    access_id: UUID,
    call_id: UUID,
    document_id: UUID,
    body: PortalPhotoCompleteIn,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.service.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    _portal_load_service_call(service, grant, access_id, call_id)
    rows = as_list(
        service.get(
            "documents",
            params={
                "id": f"eq.{document_id}",
                "workspace_id": f"eq.{grant['workspace_id']}",
                "entity_type": "eq.service_call",
                "entity_id": f"eq.{call_id}",
                "kind": "eq.photo",
                "select": "id,storage_bucket,storage_path,reserved_bytes,byte_size",
                "limit": "1",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = rows[0]
    bucket = str(row["storage_bucket"])
    path = _portal_assert_storage_path(str(grant["workspace_id"]), str(row["storage_path"]))
    try:
        storage_size = service.storage_object_size(bucket, path)
    except Exception:
        storage_size = None
    if storage_size is None:
        service.delete("documents", params={"id": f"eq.{document_id}"})
        raise ApiError(409, "STORAGE_OBJECT_MISSING", "הקובץ לא נמצא באחסון — יש להעלות מחדש")
    reserved = max(0, int(row.get("reserved_bytes") or 0))
    final_size = max(storage_size, body.byte_size or 0, reserved)
    if final_size > PORTAL_PHOTO_MAX_BYTES:
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    patched = patched_or_403(
        service.patch(
            "documents",
            {
                "byte_size": final_size,
                "reserved_bytes": 0,
                **({"mime_type": body.mime_type} if body.mime_type else {}),
            },
            params={"id": f"eq.{document_id}"},
        )
    )
    return {"id": patched["id"], "byte_size": patched.get("byte_size")}


@router.post("/portal/access/{access_id}/quotes/{quote_id}/open")
def portal_open_quote(
    access_id: UUID,
    quote_id: UUID,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.quotes.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    owned = _ownership_ids(service, grant)
    if str(quote_id) not in owned["quote_ids"]:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    rows = as_list(
        service.get(
            "quotes",
            params={
                "id": f"eq.{quote_id}",
                "workspace_id": f"eq.{grant['workspace_id']}",
                "deleted_at": "is.null",
                "select": "id,workspace_id,status,version,valid_until",
                "limit": "1",
            },
        )
    )
    if not rows or not portal_quote_openable(rows[0]):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    quote = rows[0]
    service.patch(
        "quote_public_access",
        {"revoked_at": _now().isoformat()},
        params={
            "quote_id": f"eq.{quote_id}",
            "workspace_id": f"eq.{grant['workspace_id']}",
            "revoked_at": "is.null",
        },
    )
    token = new_public_token()
    created_or_403(
        service.post(
            "quote_public_access",
            {
                "workspace_id": quote["workspace_id"],
                "quote_id": quote["id"],
                "version": quote.get("version") or 1,
                "token_hash": hash_public_token(token),
                "expires_at": _portal_quote_access_expires(quote),
            },
        )
    )
    return {"public_path": f"/q/{token}"}


@router.post("/portal/access/{access_id}/quotes/{quote_id}/signed-pdf")
def portal_signed_quote_pdf(
    access_id: UUID,
    quote_id: UUID,
    auth: Annotated[PortalAuth, Depends(portal_auth_flexible)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> dict:
    """Return a short-lived download URL for the customer-visible signed quote PDF.

    Uses the stored customer document when present; otherwise regenerates from the
    frozen quote_versions snapshot and persists best-effort. Does not mint a public
    quote token — portal auth remains a separate boundary.
    """
    from ..documents.logo import attach_logo_bytes, resolve_logo_bytes
    from ..quote_pdf import render_quote_pdf
    from ..quote_signature import (
        find_customer_signed_quote_pdf,
        try_persist_signed_quote_pdf,
    )

    grant = require_portal_grant(service, auth, access_id)
    if not has_capability(grant, "portal.quotes.view"):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    owned = _ownership_ids(service, grant)
    if str(quote_id) not in owned["quote_ids"]:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])

    rows = as_list(
        service.get(
            "quotes",
            params={
                "id": f"eq.{quote_id}",
                "workspace_id": f"eq.{grant['workspace_id']}",
                "deleted_at": "is.null",
                "select": "id,workspace_id,customer_id,number,status,version,approved_at,approved_name",
                "limit": "1",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    quote = rows[0]
    status = str(quote.get("status") or "")
    if status != "approved" or not (quote.get("approved_name") or quote.get("approved_at")):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])

    version = int(quote.get("version") or 1)
    workspace_id = str(quote["workspace_id"])
    doc = find_customer_signed_quote_pdf(
        service, workspace_id=workspace_id, quote_id=str(quote_id), version=version
    )
    if not doc:
        version_rows = as_list(
            service.get(
                "quote_versions",
                params={
                    "quote_id": f"eq.{quote_id}",
                    "workspace_id": f"eq.{workspace_id}",
                    "version": f"eq.{version}",
                    "select": "snapshot",
                    "limit": "1",
                },
            )
        )
        if not version_rows:
            raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
        snapshot = version_rows[0].get("snapshot") if isinstance(version_rows[0], dict) else None
        public = dict((snapshot or {}).get("public") or {}) if isinstance(snapshot, dict) else {}
        if not public:
            raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
        public["status"] = "approved"
        public["approved_at"] = quote.get("approved_at") or public.get("approved_at")
        public["approved_name"] = quote.get("approved_name") or public.get("approved_name")
        stored = try_persist_signed_quote_pdf(
            service, quote=quote, version=version, public_document=public
        )
        if stored and stored.get("document_id"):
            doc = {
                "id": stored["document_id"],
                "storage_bucket": stored.get("storage_bucket") or "documents",
                "storage_path": stored.get("storage_path"),
            }
        else:
            # Last resort: regenerate in-memory and upload a one-shot path via store helper failure
            # is already covered — fall through with ephemeral upload for download URL only.
            for banned in ("cost_total", "margin_amount", "margin_percent", "internal_notes", "cost"):
                public.pop(banned, None)
            logo = resolve_logo_bytes(
                company=public.get("company") if isinstance(public.get("company"), dict) else None,
                download_fn=service.storage_download_bytes,
            )
            public = attach_logo_bytes(public, logo)
            pdf_bytes, filename = render_quote_pdf(public, presentation="public")
            ephemeral_path = f"{workspace_id}/quote/{quote_id}/portal-signed-v{version}-{uuid.uuid4().hex[:8]}.pdf"
            service.storage_upload_bytes("documents", ephemeral_path, pdf_bytes, "application/pdf")
            return {
                "url": service.storage_sign_download("documents", ephemeral_path, expires_in=60),
                "filename": filename,
                "ephemeral": True,
            }

    bucket = str(doc.get("storage_bucket") or "")
    path = str(doc.get("storage_path") or "")
    if bucket not in PORTAL_DOCUMENT_BUCKETS or not path:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return {
        "url": service.storage_sign_download(bucket, path, expires_in=60),
        "document_id": doc.get("id"),
        "filename": doc.get("original_filename"),
    }


def _workspace_brand(service: ServiceClient, workspace_id: str) -> str:
    res = service.get(
        "workspace_settings",
        params={"workspace_id": f"eq.{workspace_id}", "select": "branding", "limit": "1"},
    )
    rows = as_list(res)
    if not rows:
        return ""
    branding = rows[0].get("branding")
    if not isinstance(branding, dict):
        return ""
    return str(branding.get("company_name") or branding.get("name") or "").strip()


def _require_active_grant(service: ServiceClient, user_id: str, access_id: UUID) -> dict:
    res = service.get(
        "customer_portal_access",
        params={
            "id": f"eq.{access_id}",
            "portal_user_id": f"eq.{user_id}",
            "status": "eq.active",
            "select": "id,workspace_id,customer_id,email,capabilities,status,last_login_at",
            "limit": "1",
        },
    )
    rows = as_list(res)
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    return rows[0]


def _touch_login(service: ServiceClient, grant: dict, user_id: str, request: Request) -> None:
    if not should_touch_login(grant.get("last_login_at")):
        return
    now = _now().isoformat()
    service.patch(
        "customer_portal_access",
        {"last_login_at": now},
        params={"id": f"eq.{grant['id']}"},
    )
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    ip = forwarded or (request.client.host if request.client else "")
    payload: dict[str, Any] = {
        "access_id": grant["id"],
        "portal_user_id": user_id,
        "user_agent": (request.headers.get("user-agent") or "")[:500] or None,
    }
    if ip:
        payload["ip"] = ip
    try:
        service.post("portal_login_events", payload)
    except Exception:
        return


def _ids(service: ServiceClient, table: str, params: dict) -> set[str]:
    res = service.get(table, params={**params, "select": "id"})
    return {str(row["id"]) for row in as_list(res) if row.get("id")}


def _portal_scope_site_param(grant: dict, site_ids: set[str]) -> dict[str, str]:
    if str(grant.get("scope") or "customer") != "sites" or not site_ids:
        return {}
    return {"site_id": f"in.({','.join(sorted(site_ids))})"}


def _portal_assert_site_allowed(service: ServiceClient, grant: dict, site_id: str) -> None:
    allowed = portal_allowed_site_ids(service, grant)
    if site_id not in allowed:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])


def _portal_safe_filename(name: str | None) -> str:
    raw = (name or "photo.jpg").split("/")[-1][:80]
    cleaned = SAFE_PORTAL_FILENAME.sub("_", raw).strip("._") or "photo.jpg"
    return cleaned


def _portal_assert_storage_path(workspace_id: str, path: str) -> str:
    raw = (path or "").replace("\\", "/").strip()
    if not raw or raw.startswith(("/", "./")):
        raise ApiError(403, "SCOPE_DENIED", MESSAGES["SCOPE_DENIED"])
    parts = [part for part in raw.split("/") if part]
    if not parts or ".." in parts or parts[0] != workspace_id:
        raise ApiError(403, "SCOPE_DENIED", MESSAGES["SCOPE_DENIED"])
    return "/".join(parts)


def _portal_quote_access_expires(quote: dict, *, now: datetime | None = None) -> str:
    clock = now or datetime.now(UTC)
    raw = str(quote.get("valid_until") or "").strip()
    if raw:
        try:
            until = date.fromisoformat(raw[:10])
            return datetime.combine(until, time(23, 59, 59), tzinfo=UTC).isoformat()
        except ValueError:
            pass
    return (clock + timedelta(days=30)).isoformat()


def _portal_load_service_call(
    service: ServiceClient, grant: dict, access_id: UUID, call_id: UUID
) -> dict:
    rows = as_list(
        service.get(
            "service_calls",
            params={
                "id": f"eq.{call_id}",
                "workspace_id": f"eq.{grant['workspace_id']}",
                "customer_id": f"eq.{grant['customer_id']}",
                "select": "id,site_id,workspace_id,customer_id",
                "limit": "1",
            },
        )
    )
    if not rows:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = rows[0]
    _portal_assert_site_allowed(service, grant, str(row.get("site_id") or ""))
    return row


def _ownership_ids(service: ServiceClient, grant: dict) -> dict[str, set[str]]:
    workspace_id = grant["workspace_id"]
    customer_id = grant["customer_id"]
    site_ids = portal_allowed_site_ids(service, grant)
    site_scope = _portal_scope_site_param(grant, site_ids)
    job_ids = _ids(
        service,
        "jobs",
        {"workspace_id": f"eq.{workspace_id}", "customer_id": f"eq.{customer_id}", **site_scope},
    )
    quote_params = {
        "workspace_id": f"eq.{workspace_id}",
        "customer_id": f"eq.{customer_id}",
        "deleted_at": "is.null",
        **site_scope,
    }
    quote_ids = _ids(service, "quotes", quote_params)
    warranty_ids = _ids(
        service,
        "warranties",
        {"workspace_id": f"eq.{workspace_id}", "customer_id": f"eq.{customer_id}", **site_scope},
    )
    project_ids = _ids(
        service,
        "projects",
        {"workspace_id": f"eq.{workspace_id}", "customer_id": f"eq.{customer_id}", **site_scope},
    )
    service_call_ids = _ids(
        service,
        "service_calls",
        {"workspace_id": f"eq.{workspace_id}", "customer_id": f"eq.{customer_id}", **site_scope},
    )
    system_ids: set[str] = set()
    if site_ids:
        joined = ",".join(sorted(site_ids))
        system_ids = _ids(
            service,
            "systems",
            {"workspace_id": f"eq.{workspace_id}", "site_id": f"in.({joined})"},
        )
    return {
        "site_ids": site_ids,
        "job_ids": job_ids,
        "quote_ids": quote_ids,
        "warranty_ids": warranty_ids,
        "project_ids": project_ids,
        "system_ids": system_ids,
        "service_call_ids": service_call_ids,
    }


def _build_home(service: ServiceClient, grant: dict) -> dict:
    workspace_id = grant["workspace_id"]
    customer_id = grant["customer_id"]
    customer_res = service.get(
        "customers",
        params={
            "id": f"eq.{customer_id}",
            "workspace_id": f"eq.{workspace_id}",
            "deleted_at": "is.null",
            "select": "id,display_name,type,phone",
            "limit": "1",
        },
    )
    customers = as_list(customer_res)
    if not customers:
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    workspace_res = service.get(
        "workspaces",
        params={"id": f"eq.{workspace_id}", "status": "eq.active", "select": "id,name", "limit": "1"},
    )
    if not as_list(workspace_res):
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])

    owned = _ownership_ids(service, grant)
    site_scope = _portal_scope_site_param(grant, owned["site_ids"])
    sites = []
    if has_capability(grant, "portal.sites.view") and owned["site_ids"]:
        site_rows = as_list(
            service.get(
                "sites",
                params={
                    "id": f"in.({','.join(sorted(owned['site_ids']))})",
                    "select": "id,name,code,installation_status,address",
                    "order": "name.asc",
                },
            )
        )
        sites = [project_site(row) for row in site_rows]

    installations = []
    if has_capability(grant, "portal.installations.view"):
        job_rows = as_list(
            service.get(
                "jobs",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "customer_id": f"eq.{customer_id}",
                    "kind": "eq.installation",
                    "status": "eq.completed",
                    "select": "id,number,title,status,completed_at,site_id",
                    "order": "completed_at.desc",
                    **site_scope,
                },
            )
        )
        installations = [project_installation(row) for row in job_rows]

    systems = []
    if (
        (has_capability(grant, "portal.equipment.view") or has_capability(grant, "portal.installations.view"))
        and owned["site_ids"]
    ):
        system_rows = as_list(
            service.get(
                "systems",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "site_id": f"in.({','.join(sorted(owned['site_ids']))})",
                    "status": "in.(active,inactive)",
                    "select": "id,site_id,type,name,status,manufacturer,model",
                    "order": "name.asc",
                },
            )
        )
        systems = [item for item in (project_system(row) for row in system_rows) if item]

    equipment = []
    if has_capability(grant, "portal.equipment.view") and owned["site_ids"]:
        eq_rows = as_list(
            service.get(
                "equipment",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "site_id": f"in.({','.join(sorted(owned['site_ids']))})",
                    "status": "eq.installed",
                    "select": "id,site_id,system_id,name,category,manufacturer,model,serial,installed_at,status",
                    "order": "name.asc",
                },
            )
        )
        equipment = [project_equipment(row) for row in eq_rows]

    warranties = []
    if has_capability(grant, "portal.warranties.view"):
        warranty_rows = as_list(
            service.get(
                "warranties",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "customer_id": f"eq.{customer_id}",
                    "select": "id,number,type,status,starts_on,ends_on,site_id",
                    "order": "ends_on.desc",
                    **site_scope,
                },
            )
        )
        warranties = [project_warranty(row) for row in warranty_rows]

    quotes = []
    if has_capability(grant, "portal.quotes.view"):
        quote_rows = as_list(
            service.get(
                "quotes",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "customer_id": f"eq.{customer_id}",
                    "deleted_at": "is.null",
                    "status": f"in.({','.join(sorted(QUOTE_PORTAL_STATUSES))})",
                    "select": "id,number,title,status,total_gross,sent_at,valid_until,approved_at,approved_name,rejected_at",
                    "order": "sent_at.desc",
                    **site_scope,
                },
            )
        )
        quotes = [item for item in (project_quote(row) for row in quote_rows) if item]

    service_calls = []
    if has_capability(grant, "portal.service.view"):
        call_rows = as_list(
            service.get(
                "service_calls",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "customer_id": f"eq.{customer_id}",
                    "select": "id,number,title,status,created_at,site_id",
                    "order": "created_at.desc",
                    **site_scope,
                },
            )
        )
        service_calls = [project_service_call(row) for row in call_rows]

    documents = []
    if has_capability(grant, "portal.documents.view"):
        doc_rows = as_list(
            service.get(
                "documents",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "visibility": "eq.customer",
                    "select": "id,entity_type,entity_id,kind,visibility,storage_bucket,original_filename,mime_type,created_at",
                    "order": "created_at.desc",
                    "limit": "200",
                },
            )
        )
        documents = [
            project_document(row)
            for row in doc_rows
            if document_visible(row, customer_id=str(customer_id), **owned)
        ]

    return {
        "access_id": grant["id"],
        "customer_name": customers[0].get("display_name") or "",
        "profile": project_profile(customers[0], str(grant.get("email") or "")),
        "sites": sites,
        "systems": systems,
        "installations": installations,
        "equipment": equipment,
        "warranties": warranties,
        "quotes": quotes,
        "service": service_calls,
        "documents": documents,
    }
