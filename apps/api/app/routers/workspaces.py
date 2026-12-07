from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timezone
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from ..audit import write_audit
from ..authz.catalog import default_plan_key, load_catalog
from ..authz.engine import authorize
from ..authz.limits import evaluate_seat_limit
from ..authz.usage import fetch_occupancy, occupant_for_email
from ..deps import ServiceClient, UserClient, current_user, load_authz_context, service_client, user_client
from ..errors import MESSAGES, ApiError
from ..identity import is_workforce_only_principal

router = APIRouter(prefix="/api/v1", tags=["workspaces"])

# Workspace team invite roles — owner only via platform admin bootstrap.
TEAM_INVITE_ROLES = frozenset({"administrator", "manager", "sales", "technician", "viewer"})

BusinessType = Literal[
    "security_company",
    "security_installer",
    "low_voltage",
    "integrator",
    "electrician",
    "other",
]

_ALLOWED_BUSINESS_TYPES = frozenset(
    {
        "security_company",
        "security_installer",
        "low_voltage",
        "integrator",
        "electrician",
        "other",
    }
)
_ALLOWED_ONBOARDING_STEPS = frozenset(
    {"business_vat", "payment_terms", "catalog", "first_customer", "first_quote"}
)


def _maybe_seed_starter_catalog(svc: ServiceClient, workspace_id: str, want_starter: bool) -> None:
    """Idempotent opt-in starter catalog. No-op when the owner chose without catalog."""
    if not want_starter:
        return
    starter = svc.rpc("seed_starter_catalog", {"p_workspace_id": str(workspace_id)})
    if starter.status_code != 200:
        raise ApiError(
            503,
            "API_UNAVAILABLE",
            "לא ניתן לטעון את הקטלוג ההתחלתי כרגע",
            details={"workspace_id": str(workspace_id)},
        )


def _normalize_intended_plan(raw: str | None) -> str | None:
    if raw is None:
        return None
    val = raw.strip().lower()
    if not val:
        return None
    if val == "solo":
        val = "free"
    plan_keys = load_catalog().get("_plan_features") or {}
    if val not in plan_keys:
        raise ApiError(400, "VALIDATION_ERROR", "תוכנית שנבחרה אינה תקינה")
    return val


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    plan_key: str | None = None
    business_type: BusinessType | None = None
    onboarding: bool = False
    intended_plan_key: str | None = None
    intended_extra_seats: int | None = Field(default=None, ge=0, le=500)
    onboarding_metadata: dict[str, Any] | None = None
    # Optional starter CCTV catalog (Q2). Default False: onboarding must opt in explicitly.
    seed_starter_catalog: bool = False


def _self_serve_rpc_plan_key(svc: ServiceClient, plan_key: str) -> str:
    """§8 self-serve default is free; unmigrated databases may still list solo only."""
    if plan_key not in {"free", "solo"}:
        return plan_key
    for candidate in ("free", "solo"):
        res = svc.get("plans", params={"key": f"eq.{candidate}", "select": "key"})
        if res.status_code == 200 and res.json():
            return candidate
    return plan_key


class WorkspaceOut(BaseModel):
    id: str
    name: str
    status: str
    timezone: str | None = None
    vat_percent: float | None = None
    business_type: str | None = None
    onboarding_completed: bool = True
    onboarding_completed_at: str | None = None
    onboarding_metadata: dict[str, Any] = Field(default_factory=dict)
    is_beta: bool = False
    beta_program: str | None = None
    beta_enrolled_at: str | None = None


class WorkspacePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    timezone: str | None = None
    vat_percent: float | None = Field(default=None, ge=0, le=100)
    business_type: BusinessType | None = None


class WorkspaceOnboardingPatch(BaseModel):
    step: Literal[
        "business_vat",
        "payment_terms",
        "catalog",
        "first_customer",
        "first_quote",
    ] | None = None
    name: str | None = Field(default=None, min_length=2, max_length=120)
    timezone: str | None = Field(default=None, min_length=1, max_length=80)
    vat_percent: float | None = Field(default=None, ge=0, le=100)
    business_type: BusinessType | None = None
    specialties: list[str] | None = Field(default=None, max_length=20)
    team_size: str | int | None = None
    payment_terms_saved: bool | None = None
    catalog_imported: bool | None = None
    catalog_count: int | None = Field(default=None, ge=0)
    first_customer_id: str | None = Field(default=None, max_length=64)
    first_quote_id: str | None = Field(default=None, max_length=64)
    skipped_steps: list[str] | None = Field(default=None, max_length=10)
    preferences: dict[str, Any] | None = None


class WorkspaceOnboardingCompleteIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    timezone: str | None = Field(default=None, min_length=1, max_length=80)
    vat_percent: float | None = Field(default=None, ge=0, le=100)
    business_type: BusinessType | None = None
    specialties: list[str] | None = Field(default=None, max_length=20)
    team_size: str | int | None = None
    skipped_steps: list[str] | None = Field(default=None, max_length=10)
    preferences: dict[str, Any] | None = None


class InviteCreate(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role_key: str | None = None


class InviteOut(BaseModel):
    id: str
    email: str
    role_key: str
    expires_at: str
    token: str | None = None
    status: Literal["pending", "accepted", "expired", "revoked"] | None = None
    created_at: str | None = None
    accepted_at: str | None = None
    revoked_at: str | None = None


class InviteAccept(BaseModel):
    token: str = Field(min_length=16)


class InvitePreviewOut(BaseModel):
    status: Literal[
        "valid",
        "invalid",
        "expired",
        "already_accepted",
        "revoked",
        "wrong_account",
    ]
    workspace_id: str | None = None
    workspace_name: str | None = None
    role_key: str | None = None
    email: str | None = None
    expires_at: str | None = None


class InviteAcceptOut(BaseModel):
    workspace_id: str
    status: Literal["success"] = "success"


def _workspace_invite_status(row: dict) -> str:
    if row.get("revoked_at"):
        return "revoked"
    if row.get("accepted_at"):
        return "accepted"
    expires = row.get("expires_at")
    if expires:
        try:
            exp = datetime.fromisoformat(str(expires).replace("Z", "+00:00"))
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp <= datetime.now(timezone.utc):
                return "expired"
        except ValueError:
            pass
    return "pending"


def _serialize_workspace_invite(row: dict, *, token: str | None = None) -> dict:
    out = {
        "id": row["id"],
        "email": row.get("email"),
        "role_key": row.get("role_key"),
        "expires_at": row.get("expires_at"),
        "created_at": row.get("created_at"),
        "accepted_at": row.get("accepted_at"),
        "revoked_at": row.get("revoked_at"),
        "status": _workspace_invite_status(row),
        "token": token,
    }
    return out


def _workspace_out(row: dict) -> WorkspaceOut:
    raw_completed_at = row.get("onboarding_completed_at")
    onboarding_completed = (
        True if "onboarding_completed_at" not in row else raw_completed_at is not None
    )
    raw_meta = row.get("onboarding_metadata")
    return WorkspaceOut(
        id=row["id"],
        name=row["name"],
        status=row["status"],
        timezone=row.get("timezone"),
        vat_percent=float(row["vat_percent"]) if row.get("vat_percent") is not None else None,
        business_type=row.get("business_type"),
        onboarding_completed=onboarding_completed,
        onboarding_completed_at=(
            str(raw_completed_at) if raw_completed_at is not None else None
        ),
        onboarding_metadata=dict(raw_meta) if isinstance(raw_meta, dict) else {},
        is_beta=bool(row.get("is_beta")),
        beta_program=row.get("beta_program"),
        beta_enrolled_at=row.get("beta_enrolled_at"),
    )


def _iter_owner_workspaces(svc: ServiceClient, user_id: str):
    res = svc.get(
        "workspace_memberships",
        params={
            "user_id": f"eq.{user_id}",
            "role_key": "eq.owner",
            "status": "eq.active",
            "select": "workspace_id,workspaces(*)",
            "order": "created_at.desc",
        },
    )
    if res.status_code != 200:
        return
    for membership in res.json() or []:
        nested = membership.get("workspaces")
        if isinstance(nested, list):
            nested = nested[0] if nested else None
        if not isinstance(nested, dict):
            continue
        if str(nested.get("status") or "") != "active":
            continue
        yield nested


def _find_incomplete_owner_workspace(svc: ServiceClient, user_id: str) -> dict | None:
    for nested in _iter_owner_workspaces(svc, user_id):
        if "onboarding_completed_at" in nested and nested.get("onboarding_completed_at") is None:
            return nested
    return None


def _find_completed_owner_workspace(svc: ServiceClient, user_id: str) -> dict | None:
    for nested in _iter_owner_workspaces(svc, user_id):
        if nested.get("onboarding_completed_at"):
            return nested
    return None


def _raise_decision(decision) -> None:
    if not decision.allowed:
        if decision.code == "UNAUTHENTICATED":
            status = 401
        elif decision.code == "PLAN_LIMIT_REACHED":
            status = 409
        else:
            status = 403
        raise ApiError(status, decision.code or "PERMISSION_DENIED", decision.message_he, decision.details)


@router.post("/workspaces", response_model=WorkspaceOut)
def create_workspace(
    body: WorkspaceCreate,
    client: Annotated[UserClient, Depends(user_client)],
    svc: Annotated[ServiceClient, Depends(service_client)],
    user: Annotated[dict, Depends(current_user)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> WorkspaceOut:
    if is_workforce_only_principal(user):
        raise ApiError(
            403,
            "WORKFORCE_USER_CANNOT_CREATE_WORKSPACE",
            MESSAGES["WORKFORCE_USER_CANNOT_CREATE_WORKSPACE"],
        )

    idem_key: str | None = None
    if idempotency_key is not None and idempotency_key.strip() != "":
        idem_key = idempotency_key.strip()
        if len(idem_key) < 8 or len(idem_key) > 100:
            raise ApiError(400, "VALIDATION_ERROR", "מזהה בקשה (Idempotency-Key) אינו תקין")

    intended_plan_key = _normalize_intended_plan(body.intended_plan_key)
    onboarding_meta: dict[str, Any] = (
        dict(body.onboarding_metadata) if isinstance(body.onboarding_metadata, dict) else {}
    )
    if intended_plan_key:
        onboarding_meta["intended_plan_key"] = intended_plan_key
        if body.intended_extra_seats is not None:
            onboarding_meta["intended_extra_seats"] = (
                0 if intended_plan_key in {"free", "enterprise"} else int(body.intended_extra_seats)
            )
    elif body.intended_extra_seats is not None:
        onboarding_meta["intended_extra_seats"] = int(body.intended_extra_seats)
    if body.business_type:
        onboarding_meta["business_type"] = body.business_type

    # Persist explicit catalog choice for resume / analytics. Default = without catalog.
    meta_choice = str(onboarding_meta.get("catalog_choice") or "").strip()
    if meta_choice not in {"with_catalog", "without_catalog"}:
        onboarding_meta["catalog_choice"] = (
            "with_catalog" if body.seed_starter_catalog else "without_catalog"
        )
    want_starter = body.seed_starter_catalog or onboarding_meta.get("catalog_choice") == "with_catalog"

    user_id = str(user.get("id") or "")
    use_v2 = bool(body.onboarding or idem_key or onboarding_meta)

    # Idempotent replay & incomplete-workspace resume before creation.
    if idem_key and user_id:
        existing_idem = svc.get(
            "workspaces",
            params={
                "created_by": f"eq.{user_id}",
                "idempotency_key": f"eq.{idem_key}",
                "select": "*",
                "limit": "1",
            },
        )
        if existing_idem.status_code == 200 and existing_idem.json():
            row = existing_idem.json()[0]
            # Replay may predate a successful starter seed — re-apply if opted in (idempotent).
            replay_meta = row.get("onboarding_metadata") if isinstance(row.get("onboarding_metadata"), dict) else {}
            replay_want = want_starter or replay_meta.get("catalog_choice") == "with_catalog"
            _maybe_seed_starter_catalog(svc, str(row["id"]), replay_want)
            svc.patch(
                "profiles",
                {"last_workspace_id": row["id"]},
                params={"id": f"eq.{user_id}"},
            )
            return _workspace_out(row)

    if body.onboarding and user_id:
        incomplete_ws = _find_incomplete_owner_workspace(svc, user_id)
        if incomplete_ws is not None:
            ws_id = str(incomplete_ws["id"])
            merged_meta = {
                **(
                    incomplete_ws.get("onboarding_metadata")
                    if isinstance(incomplete_ws.get("onboarding_metadata"), dict)
                    else {}
                ),
                **onboarding_meta,
            }
            patch_payload: dict[str, Any] = {
                "name": body.name.strip(),
                "onboarding_metadata": merged_meta,
            }
            if body.business_type:
                patch_payload["business_type"] = body.business_type
            if idem_key and not incomplete_ws.get("idempotency_key"):
                patch_payload["idempotency_key"] = idem_key
            if not incomplete_ws.get("created_by"):
                patch_payload["created_by"] = user_id
            patched = svc.patch(
                "workspaces",
                patch_payload,
                params={"id": f"eq.{ws_id}", "select": "*"},
            )
            svc.patch(
                "profiles",
                {"last_workspace_id": ws_id},
                params={"id": f"eq.{user_id}"},
            )
            row = patched.json()[0] if patched.status_code in {200, 204} and patched.json() else {
                **incomplete_ws,
                **patch_payload,
            }
            resume_want = want_starter or merged_meta.get("catalog_choice") == "with_catalog"
            _maybe_seed_starter_catalog(svc, ws_id, resume_want)
            return _workspace_out(row)
        # Onboarding restart after completion must not mint a second owner workspace.
        completed_ws = _find_completed_owner_workspace(svc, user_id)
        if completed_ws is not None:
            raise ApiError(
                409,
                "WORKSPACE_ONBOARDING_ALREADY_COMPLETE",
                MESSAGES["WORKSPACE_ONBOARDING_ALREADY_COMPLETE"],
                details={"workspace_id": str(completed_ws.get("id") or "")},
            )

    plan_key = default_plan_key()
    # RPC inserts subscriptions.status='active' as process-granted access, not a paid invoice.
    # Do not expose this as billed. Payment providers are Phase 7 (deferred).
    # Fail closed before RPC: Solo optional products must be disable-ready when plan-eligible.
    # After 20261019180000 the RPC seeds overrides atomically; API dual-write remains for compatibility.
    from .workspace_products import assert_solo_default_off_ready, seed_solo_default_product_overrides

    assert_solo_default_off_ready(svc, plan_key)

    rpc_plan_key = _self_serve_rpc_plan_key(svc, plan_key)
    if use_v2:
        res = svc.rpc(
            "create_workspace_v2",
            {
                "p_name": body.name.strip(),
                "p_plan_key": rpc_plan_key,
                "p_idempotency_key": idem_key,
                "p_onboarding": body.onboarding,
                "p_onboarding_metadata": onboarding_meta,
                "p_user_id": user_id,
            },
        )
        if res.status_code == 404:
            res = client.rpc(
                "create_workspace",
                {"p_name": body.name.strip(), "p_plan_key": rpc_plan_key},
            )
    else:
        res = client.rpc(
            "create_workspace",
            {"p_name": body.name.strip(), "p_plan_key": rpc_plan_key},
        )
    if res.status_code != 200:
        detail = res.text or ""
        if idem_key and user_id and ("23505" in detail or "duplicate key" in detail.lower()):
            existing_idem = svc.get(
                "workspaces",
                params={
                    "created_by": f"eq.{user_id}",
                    "idempotency_key": f"eq.{idem_key}",
                    "select": "*",
                    "limit": "1",
                },
            )
            if existing_idem.status_code == 200 and existing_idem.json():
                return _workspace_out(existing_idem.json()[0])
        if "PRODUCT_DEFAULTS_UNAVAILABLE" in detail:
            # Stable client message only — do not forward SQL DETAIL / PostgREST body.
            raise ApiError(
                503,
                "PRODUCT_DEFAULTS_UNAVAILABLE",
                MESSAGES["PRODUCT_DEFAULTS_UNAVAILABLE"],
            )
        if "INVALID_NAME" in detail:
            raise ApiError(400, "INVALID_NAME", MESSAGES["INVALID_NAME"])
        if "INVALID_IDEMPOTENCY_KEY" in detail:
            raise ApiError(400, "VALIDATION_ERROR", "מזהה בקשה (Idempotency-Key) אינו תקין")
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן ליצור סביבת עבודה")
    workspace_id = res.json()
    reader = svc if use_v2 else client
    ws = reader.get("workspaces", params={"id": f"eq.{workspace_id}", "select": "*"})
    if ws.status_code != 200 or not ws.json():
        raise ApiError(500, "BUSINESS_RULE", "הסביבה נוצרה אך לא ניתן לטעון אותה")
    row = ws.json()[0]
    if body.business_type and row.get("business_type") != body.business_type:
        patched = (svc if use_v2 else client).patch(
            "workspaces",
            {"business_type": body.business_type},
            params={"id": f"eq.{workspace_id}", "select": "*"},
        )
        if patched.status_code in {200, 204} and patched.json():
            row = patched.json()[0]
    # Dual-write: merge-upsert enabled=false for required Solo keys (idempotent with RPC seed).
    # Existing workspaces are not bulk-changed; only new creates are seeded.
    try:
        seed_solo_default_product_overrides(svc, str(workspace_id), plan_key)
    except ApiError as exc:
        # Pre-RPC-migration path: workspace may already be committed. Keep explicit failure.
        raise ApiError(
            503,
            "WORKSPACE_PRODUCT_DEFAULTS_FAILED",
            MESSAGES["WORKSPACE_PRODUCT_DEFAULTS_FAILED"],
            details={
                "workspace_id": str(workspace_id),
                "plan_key": plan_key,
                "cause": exc.code,
                "cause_details": exc.details,
            },
        ) from exc

    # Optional starter catalog (SS-* sample products). Never auto-seed unless opted in.
    _maybe_seed_starter_catalog(svc, str(workspace_id), want_starter)

    write_audit(
        client,
        str(workspace_id),
        "workspace.create",
        entity_type="workspace",
        entity_id=str(workspace_id),
        metadata={
            "result": "success",
            "name": row["name"],
            "role_key": "owner",
            "business_type": row.get("business_type"),
            "onboarding": bool(body.onboarding),
            **({"intended_plan_key": intended_plan_key} if intended_plan_key else {}),
        },
    )
    return _workspace_out(row)


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceOut)
def get_workspace(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> WorkspaceOut:
    load_authz_context(client, user["id"], str(workspace_id))
    ws = client.get("workspaces", params={"id": f"eq.{workspace_id}", "select": "*"})
    if ws.status_code != 200 or not ws.json():
        raise ApiError(404, "NOT_FOUND", "לא נמצא")
    row = ws.json()[0]
    return _workspace_out(row)


@router.patch("/workspaces/{workspace_id}", response_model=WorkspaceOut)
def patch_workspace(
    workspace_id: UUID,
    body: WorkspacePatch,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> WorkspaceOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="workspace.edit"))
    patch = body.model_dump(exclude_none=True)
    res = client.patch("workspaces", patch, params={"id": f"eq.{workspace_id}"})
    if res.status_code not in {200, 204} or not res.json():
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    row = res.json()[0]
    write_audit(
        client,
        str(workspace_id),
        "workspace.edit",
        entity_type="workspace",
        entity_id=str(workspace_id),
        metadata={"result": "success", "fields": sorted(patch.keys())},
    )
    return _workspace_out(row)


@router.patch("/workspaces/{workspace_id}/onboarding", response_model=WorkspaceOut)
def patch_workspace_onboarding(
    workspace_id: UUID,
    body: WorkspaceOnboardingPatch,
    client: Annotated[UserClient, Depends(user_client)],
    svc: Annotated[ServiceClient, Depends(service_client)],
    user: Annotated[dict, Depends(current_user)],
) -> WorkspaceOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="workspace.edit"))

    ws = svc.get("workspaces", params={"id": f"eq.{workspace_id}", "select": "*"})
    if ws.status_code != 200 or not ws.json():
        raise ApiError(404, "NOT_FOUND", "לא נמצא")
    existing = ws.json()[0]
    existing_meta = (
        dict(existing.get("onboarding_metadata"))
        if isinstance(existing.get("onboarding_metadata"), dict)
        else {}
    )

    ws_patch: dict[str, Any] = {}
    if body.name is not None:
        ws_patch["name"] = body.name.strip()
    if body.timezone is not None:
        ws_patch["timezone"] = body.timezone.strip()
    if body.vat_percent is not None:
        ws_patch["vat_percent"] = body.vat_percent
    if body.business_type is not None:
        ws_patch["business_type"] = body.business_type

    meta_updates: dict[str, Any] = {}
    if body.step is not None:
        meta_updates["step"] = body.step
    if body.specialties is not None:
        meta_updates["specialties"] = [
            str(s).strip()[:80] for s in body.specialties if str(s).strip()
        ][:20]
    if body.team_size is not None:
        meta_updates["team_size"] = body.team_size
    if body.payment_terms_saved is not None:
        meta_updates["payment_terms_saved"] = body.payment_terms_saved
    if body.catalog_imported is not None:
        meta_updates["catalog_imported"] = body.catalog_imported
    if body.catalog_count is not None:
        meta_updates["catalog_count"] = body.catalog_count
    if body.first_customer_id is not None:
        meta_updates["first_customer_id"] = body.first_customer_id
    if body.first_quote_id is not None:
        meta_updates["first_quote_id"] = body.first_quote_id
    if body.skipped_steps is not None:
        invalid_steps = [s for s in body.skipped_steps if s not in _ALLOWED_ONBOARDING_STEPS]
        if invalid_steps:
            raise ApiError(400, "VALIDATION_ERROR", "שלב דילוג אינו תקין")
        meta_updates["skipped_steps"] = list(dict.fromkeys(body.skipped_steps))
    if body.preferences is not None:
        meta_updates["preferences"] = {
            **(existing_meta.get("preferences") if isinstance(existing_meta.get("preferences"), dict) else {}),
            **body.preferences,
        }

    merged_meta = {
        **existing_meta,
        **meta_updates,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    ws_patch["onboarding_metadata"] = merged_meta

    patched = svc.patch(
        "workspaces",
        ws_patch,
        params={"id": f"eq.{workspace_id}", "select": "*"},
    )
    if patched.status_code not in {200, 204} or not patched.json():
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן לשמור את התקדמות ההקמה")
    return _workspace_out(patched.json()[0])


@router.post("/workspaces/{workspace_id}/onboarding/complete", response_model=WorkspaceOut)
def complete_workspace_onboarding(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    svc: Annotated[ServiceClient, Depends(service_client)],
    user: Annotated[dict, Depends(current_user)],
    body: WorkspaceOnboardingCompleteIn | None = None,
) -> WorkspaceOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="workspace.edit"))
    if ctx.role_key not in {"owner", "administrator"}:
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])

    ws = svc.get("workspaces", params={"id": f"eq.{workspace_id}", "select": "*"})
    if ws.status_code != 200 or not ws.json():
        raise ApiError(404, "NOT_FOUND", "לא נמצא")
    existing = ws.json()[0]

    candidate_name = (body.name if body and body.name is not None else existing.get("name") or "").strip()
    if len(candidate_name) < 2:
        raise ApiError(400, "VALIDATION_ERROR", "נדרש שם עסק תקין להשלמת ההקמה")

    candidate_business_type = (
        body.business_type if body and body.business_type is not None else existing.get("business_type")
    )
    if not candidate_business_type or str(candidate_business_type) not in _ALLOWED_BUSINESS_TYPES:
        raise ApiError(400, "VALIDATION_ERROR", "יש לבחור סוג פעילות לפני השלמת ההקמה")

    raw_vat = body.vat_percent if body and body.vat_percent is not None else existing.get("vat_percent")
    if raw_vat is None:
        raise ApiError(400, "VALIDATION_ERROR", "יש להגדיר שיעור מע״מ לפני השלמת ההקמה")
    vat_val = float(raw_vat)
    if vat_val < 0 or vat_val > 100:
        raise ApiError(400, "VALIDATION_ERROR", "אחוז מע״מ חייב להיות בין 0 ל-100")

    candidate_tz = (body.timezone if body and body.timezone is not None else existing.get("timezone") or "").strip()
    if not candidate_tz:
        raise ApiError(400, "VALIDATION_ERROR", "אזור זמן נדרש להשלמת ההקמה")

    existing_meta = (
        dict(existing.get("onboarding_metadata"))
        if isinstance(existing.get("onboarding_metadata"), dict)
        else {}
    )
    completed_at = existing.get("onboarding_completed_at") or datetime.now(timezone.utc).isoformat()
    meta_updates: dict[str, Any] = {
        "completed_by": user["id"],
        "completed_at": completed_at,
    }
    if body:
        if body.specialties is not None:
            meta_updates["specialties"] = [
                str(s).strip()[:80] for s in body.specialties if str(s).strip()
            ][:20]
        if body.team_size is not None:
            meta_updates["team_size"] = body.team_size
        if body.skipped_steps is not None:
            invalid_steps = [s for s in body.skipped_steps if s not in _ALLOWED_ONBOARDING_STEPS]
            if invalid_steps:
                raise ApiError(400, "VALIDATION_ERROR", "שלב דילוג אינו תקין")
            meta_updates["skipped_steps"] = list(dict.fromkeys(body.skipped_steps))
        if body.preferences is not None:
            meta_updates["preferences"] = {
                **(existing_meta.get("preferences") if isinstance(existing_meta.get("preferences"), dict) else {}),
                **body.preferences,
            }

    update_payload: dict[str, Any] = {
        "name": candidate_name,
        "business_type": str(candidate_business_type),
        "vat_percent": vat_val,
        "timezone": candidate_tz,
        "onboarding_completed_at": completed_at,
        "onboarding_metadata": {**existing_meta, **meta_updates},
    }
    patched = svc.patch(
        "workspaces",
        update_payload,
        params={"id": f"eq.{workspace_id}", "select": "*"},
    )
    if patched.status_code not in {200, 204} or not patched.json():
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן להשלים את ההקמה")
    row = patched.json()[0]

    # Clear profile onboarding draft now that workspace onboarding is completed.
    client.patch(
        "profiles",
        {"onboarding_draft": {}, "last_workspace_id": str(workspace_id)},
        params={"id": f"eq.{user['id']}"},
    )

    if not existing.get("onboarding_completed_at"):
        write_audit(
            client,
            str(workspace_id),
            "workspace.onboarding_complete",
            entity_type="workspace",
            entity_id=str(workspace_id),
            metadata={
                "result": "success",
                "business_type": row.get("business_type"),
                "vat_percent": row.get("vat_percent"),
                "timezone": row.get("timezone"),
            },
        )
    return _workspace_out(row)


@router.post("/workspaces/{workspace_id}/invitations", response_model=InviteOut)
def create_invitation(
    workspace_id: UUID,
    body: InviteCreate,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> InviteOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    role_key = (body.role_key or "technician").strip() or "technician"
    if role_key == "owner" or role_key not in TEAM_INVITE_ROLES:
        write_audit(
            client,
            str(workspace_id),
            "users.invite",
            metadata={"result": "denied", "code": "OWNER_INVITE_RESTRICTED", "role_key": role_key},
        )
        raise ApiError(
            403,
            "BUSINESS_RULE",
            "לא ניתן להזמין בעלים. הזמנת צוות מוגבלת לתפקידים המותרים בסביבה.",
        )
    decision = authorize(ctx=ctx, action="users.invite", invite_role=role_key)
    if not decision.allowed:
        write_audit(
            client,
            str(workspace_id),
            "users.invite",
            metadata={"result": "denied", "code": decision.code, "role_key": role_key},
        )
        _raise_decision(decision)
    occupancy = fetch_occupancy(client, str(workspace_id))
    email = str(body.email).strip().lower()
    from ..user_archive import raise_if_email_archived

    raise_if_email_archived(service, email)
    existing = occupant_for_email(occupancy, email)
    if existing is not None:
        code = "INVITE_USER_EXISTS" if existing.kind == "member" else "INVITE_ALREADY_PENDING"
        write_audit(
            client,
            str(workspace_id),
            "users.invite",
            metadata={"result": "denied", "code": code, "email": email, "role_key": role_key},
        )
        raise ApiError(403, code, MESSAGES[code])
    limit = evaluate_seat_limit(
        plan_key=ctx.plan_key,
        invite_role=role_key,
        occupied_roles=occupancy.roles,
        extra_seats=getattr(ctx, "extra_seats", 0) or 0,
    )
    if not limit.allowed:
        write_audit(
            client,
            str(workspace_id),
            "users.invite",
            metadata={"result": "denied", "code": limit.code, "role_key": role_key},
        )
        _raise_decision(limit)
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    res = client.post(
        "invitations",
        {
            "workspace_id": str(workspace_id),
            "email": email,
            "role_key": role_key,
            "token_hash": token_hash,
            "invited_by": user["id"],
        },
    )
    if res.status_code not in {200, 201} or not res.json():
        raise ApiError(403, "PERMISSION_DENIED", "לא ניתן ליצור הזמנה")
    row = res.json()[0]
    write_audit(
        client,
        str(workspace_id),
        "users.invite",
        entity_type="invitation",
        entity_id=row["id"],
        metadata={"result": "success", "email": row["email"], "role_key": row["role_key"]},
    )
    return InviteOut(**_serialize_workspace_invite(row, token=token))


@router.get("/workspaces/{workspace_id}/invitations")
def list_invitations(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> list[dict]:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="users.invite"))
    res = client.get(
        "invitations",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,email,role_key,expires_at,accepted_at,revoked_at,created_at",
            "order": "created_at.desc",
        },
    )
    if res.status_code != 200:
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    return [_serialize_workspace_invite(row) for row in (res.json() or [])]


@router.post("/workspaces/{workspace_id}/invitations/{invitation_id}/revoke")
def revoke_invitation(
    workspace_id: UUID,
    invitation_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> dict:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="users.invite"))
    existing = client.get(
        "invitations",
        params={
            "id": f"eq.{invitation_id}",
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,email,role_key,expires_at,accepted_at,revoked_at,created_at,workspace_id",
            "limit": "1",
        },
    )
    if existing.status_code != 200 or not existing.json():
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = existing.json()[0]
    if row.get("accepted_at"):
        raise ApiError(409, "INVITE_ALREADY_ACCEPTED", MESSAGES["INVITE_ALREADY_ACCEPTED"])
    if row.get("revoked_at"):
        return _serialize_workspace_invite(row)
    now = datetime.now(timezone.utc).isoformat()
    patched = client.patch(
        "invitations",
        {"revoked_at": now},
        params={
            "id": f"eq.{invitation_id}",
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,email,role_key,expires_at,accepted_at,revoked_at,created_at",
        },
    )
    if patched.status_code not in {200, 204} or not patched.json():
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    out = patched.json()[0]
    write_audit(
        client,
        str(workspace_id),
        "users.invite",
        entity_type="invitation",
        entity_id=str(invitation_id),
        metadata={"result": "revoked", "email": out.get("email"), "role_key": out.get("role_key")},
    )
    return _serialize_workspace_invite(out)


@router.post("/workspaces/{workspace_id}/invitations/{invitation_id}/reissue", response_model=InviteOut)
def reissue_invitation(
    workspace_id: UUID,
    invitation_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> InviteOut:
    """Revoke pending/expired invite and create a replacement token for the same email/role."""
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="users.invite"))
    existing = client.get(
        "invitations",
        params={
            "id": f"eq.{invitation_id}",
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,email,role_key,accepted_at,revoked_at",
            "limit": "1",
        },
    )
    if existing.status_code != 200 or not existing.json():
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = existing.json()[0]
    if row.get("accepted_at"):
        raise ApiError(409, "INVITE_ALREADY_ACCEPTED", MESSAGES["INVITE_ALREADY_ACCEPTED"])
    if not row.get("revoked_at"):
        now = datetime.now(timezone.utc).isoformat()
        client.patch(
            "invitations",
            {"revoked_at": now},
            params={"id": f"eq.{invitation_id}", "workspace_id": f"eq.{workspace_id}"},
        )
        write_audit(
            client,
            str(workspace_id),
            "users.invite",
            entity_type="invitation",
            entity_id=str(invitation_id),
            metadata={"result": "revoked", "reason": "reissue", "email": row.get("email")},
        )
    return create_invitation(
        workspace_id,
        InviteCreate(email=str(row["email"]), role_key=str(row["role_key"])),
        client,
        user,
        service,
    )


def _invite_rpc_error(text: str) -> ApiError:
    mapping = (
        ("INVITE_EMAIL_MISMATCH", 403, "INVITE_EMAIL_MISMATCH"),
        ("INVITE_EXPIRED", 400, "INVITE_EXPIRED"),
        ("INVITE_REVOKED", 400, "INVITE_REVOKED"),
        ("INVITE_ALREADY_ACCEPTED", 409, "INVITE_ALREADY_ACCEPTED"),
        ("PLAN_LIMIT_REACHED", 409, "PLAN_LIMIT_REACHED"),
        ("ROLE_NOT_ALLOWED", 403, "ROLE_NOT_ALLOWED"),
        ("SUBSCRIPTION_INVALID", 403, "SUBSCRIPTION_INVALID"),
        ("TENANT_INACTIVE", 403, "TENANT_INACTIVE"),
        ("UNAUTHENTICATED", 401, "UNAUTHENTICATED"),
        ("INVITE_INVALID", 400, "INVITE_INVALID"),
    )
    for needle, status, code in mapping:
        if needle in text:
            return ApiError(status, code, MESSAGES.get(code, MESSAGES["INVITE_INVALID"]))
    return ApiError(400, "INVITE_INVALID", MESSAGES["INVITE_INVALID"])


_INVITE_STATUS_OK = frozenset({"invalid", "expired", "already_accepted", "revoked"})


@router.get("/invitations/public-peek", response_model=InvitePreviewOut)
def public_peek_invitation(
    token: str,
    service: Annotated[ServiceClient, Depends(service_client)],
) -> InvitePreviewOut:
    """Pre-auth invite preview. Does not create membership or expose token hash."""
    raw = (token or "").strip()
    if len(raw) < 16:
        return InvitePreviewOut(status="invalid")
    res = service.rpc("invitation_public_preview", {"p_token": raw})
    if res.status_code != 200:
        return InvitePreviewOut(status="invalid")
    payload = res.json() or {}
    if not isinstance(payload, dict):
        return InvitePreviewOut(status="invalid")
    status = str(payload.get("status") or "invalid")
    if status != "valid":
        return InvitePreviewOut(status=status if status in _INVITE_STATUS_OK else "invalid")
    return InvitePreviewOut(
        status="valid",
        workspace_id=None,
        workspace_name=str(payload["workspace_name"]) if payload.get("workspace_name") else None,
        role_key=str(payload["role_key"]) if payload.get("role_key") else None,
        email=str(payload["email"]).strip().lower() if payload.get("email") else None,
        expires_at=str(payload["expires_at"]) if payload.get("expires_at") else None,
    )


@router.get("/invitations/peek", response_model=InvitePreviewOut)
def peek_invitation(
    token: str,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> InvitePreviewOut:
    raw = (token or "").strip()
    if len(raw) < 16:
        return InvitePreviewOut(status="invalid")
    res = client.rpc("invitation_preview", {"p_token": raw})
    if res.status_code != 200:
        text = res.text
        if "UNAUTHENTICATED" in text:
            raise ApiError(401, "UNAUTHENTICATED", MESSAGES["UNAUTHENTICATED"])
        return InvitePreviewOut(status="invalid")
    payload = res.json() or {}
    if not isinstance(payload, dict):
        return InvitePreviewOut(status="invalid")
    status = str(payload.get("status") or "invalid")
    if status != "valid":
        return InvitePreviewOut(status=status if status in _INVITE_STATUS_OK else "invalid")
    invited_email = str(payload.get("email") or "").strip().lower()
    user_email = str(user.get("email") or "").strip().lower()
    if invited_email and user_email and invited_email != user_email:
        return InvitePreviewOut(
            status="wrong_account",
            email=invited_email,
            workspace_name=None,
            role_key=None,
            workspace_id=None,
            expires_at=None,
        )
    return InvitePreviewOut(
        status="valid",
        workspace_id=str(payload["workspace_id"]) if payload.get("workspace_id") else None,
        workspace_name=str(payload["workspace_name"]) if payload.get("workspace_name") else None,
        role_key=str(payload["role_key"]) if payload.get("role_key") else None,
        email=invited_email or None,
        expires_at=str(payload["expires_at"]) if payload.get("expires_at") else None,
    )


@router.post("/invitations/accept", response_model=InviteAcceptOut)
def accept_invitation(
    body: InviteAccept,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
    service: Annotated[ServiceClient, Depends(service_client)],
) -> InviteAcceptOut:
    res = client.rpc("accept_invitation", {"p_token": body.token.strip()})
    if res.status_code != 200:
        raise _invite_rpc_error(res.text)
    workspace_id = res.json()
    if not workspace_id:
        raise ApiError(400, "INVITE_INVALID", MESSAGES["INVITE_INVALID"])
    from ..platform import write_platform_admin_event

    write_platform_admin_event(
        service,
        actor_user_id=user["id"],
        action="invitation_accepted",
        target_user_id=user["id"],
        target_workspace_id=str(workspace_id).strip('"'),
        metadata={"result": "success"},
    )
    return InviteAcceptOut(workspace_id=str(workspace_id).strip('"'), status="success")
