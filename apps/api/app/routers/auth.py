from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..authz.catalog import default_plan_key, load_catalog
from ..deps import UserClient, current_user, user_client
from ..errors import ApiError
from ..platform import platform_role_for

router = APIRouter(prefix="/api/v1", tags=["auth"])

_ALLOWED_DRAFT_STEPS = frozenset(
    {
        "profile",
        "workspace",
        "business_vat",
        "payment_terms",
        "catalog",
        "first_customer",
        "first_quote",
    }
)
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


def _normalize_intended_plan_key(raw: str | None) -> str | None:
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


class ProfileOut(BaseModel):
    id: str
    full_name: str = ""
    phone: str | None = None
    locale: str = "he"
    last_workspace_id: str | None = None
    recognition_badges: list[str] = Field(default_factory=list)
    onboarding_draft: dict[str, Any] = Field(default_factory=dict)


class MembershipOut(BaseModel):
    workspace_id: str
    workspace_name: str
    workspace_status: str
    role_key: str
    workspace_role_key: str | None = None
    technician_code: str | None = None
    program_type: str | None = None
    plan_key: str
    features: list[str]
    permissions: list[str] = Field(default_factory=list)
    onboarding_completed: bool = True
    onboarding_completed_at: str | None = None
    onboarding_metadata: dict[str, Any] = Field(default_factory=dict)
    is_beta: bool = False
    beta_program: str | None = None
    is_demo: bool = False


class SessionOut(BaseModel):
    user_id: str
    email: str | None = None
    profile: ProfileOut | None = None
    memberships: list[MembershipOut]
    has_workspace: bool
    is_platform_admin: bool = False
    # V1: true ⇒ platform_super_admin. Never derived from workspace role or badges.
    platform_role: str | None = None


class ProfilePatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str | None = None
    locale: str | None = None


class OnboardingDraftPatch(BaseModel):
    step: Literal[
        "profile",
        "workspace",
        "business_vat",
        "payment_terms",
        "catalog",
        "first_customer",
        "first_quote",
    ] | None = None
    full_name: str | None = Field(default=None, max_length=200)
    workspace_id: str | None = Field(default=None, max_length=64)
    workspace_name: str | None = Field(default=None, max_length=120)
    business_type: str | None = Field(default=None, max_length=60)
    specialties: list[str] | None = Field(default=None, max_length=20)
    team_size: str | int | None = None
    vat_percent: float | None = Field(default=None, ge=0, le=100)
    timezone: str | None = Field(default=None, max_length=80)
    payment_terms: str | None = Field(default=None, max_length=2000)
    intended_plan_key: str | None = Field(default=None, max_length=32)
    intended_extra_seats: int | None = Field(default=None, ge=0, le=500)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=100)
    customer_id: str | None = Field(default=None, max_length=64)
    catalog_imported: bool | None = None
    catalog_choice: Literal["with_catalog", "without_catalog"] | None = None
    skipped_steps: list[str] | None = Field(default=None, max_length=10)
    preferences: dict[str, Any] | None = None
    clear: bool = False


class OnboardingDraftOut(BaseModel):
    onboarding_draft: dict[str, Any] = Field(default_factory=dict)


class ActiveWorkspaceIn(BaseModel):
    workspace_id: str = Field(min_length=1, max_length=64)


class ActiveWorkspaceOut(BaseModel):
    workspace_id: str
    last_workspace_id: str


@router.get("/auth/session", response_model=SessionOut)
def get_session(
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> SessionOut:
    user_id = user["id"]
    profile_res = client.get("profiles", params={"id": f"eq.{user_id}", "select": "*"})
    profile_row = (profile_res.json() or [None])[0] if profile_res.status_code == 200 else None

    members_res = client.get(
        "workspace_memberships",
        params={
            "user_id": f"eq.{user_id}",
            "status": "eq.active",
            "select": "workspace_id,role_key,workspace_role_key,technician_code,program_type,workspaces(id,name,status,is_beta,beta_program,is_demo,onboarding_completed_at,onboarding_metadata)",
            # Important for UI stability: the frontend uses `memberships[0]` as the active workspace.
            # Make the ordering deterministic.
            "order": "created_at.desc",
        },
    )
    memberships: list[MembershipOut] = []
    if members_res.status_code == 200:
        for row in members_res.json():
            ws_id = row["workspace_id"]
            nested = row.get("workspaces")
            if isinstance(nested, list):
                nested = nested[0] if nested else None
            if not isinstance(nested, dict):
                continue
            # Hide disposable / suspended workspaces from the active session list.
            if str(nested.get("status") or "") != "active":
                continue
            ent_res = client.rpc("my_workspace_entitlements", {"p_workspace_id": ws_id})
            # Fail closed for UX: never invent catalog base-plan features on resolver failure.
            # Empty features keep nav/actions gated; plan_key stays conservative default.
            plan_key = default_plan_key()
            features: list[str] = []
            if ent_res.status_code == 200:
                payload = ent_res.json()
                if isinstance(payload, dict) and "features" in payload:
                    plan_key = payload.get("plan_key") or default_plan_key()
                    features = list(payload.get("features") or [])
            role_key = row["role_key"]
            workspace_role_key = row.get("workspace_role_key") or role_key
            permissions: list[str] = []
            try:
                from ..workspace_rbac import resolve_role_grants

                permissions = sorted(resolve_role_grants(client, ws_id, workspace_role_key, role_key))
            except Exception:
                catalog = load_catalog()
                permissions = sorted(catalog.get("_grants", {}).get(role_key) or [])
            raw_completed_at = nested.get("onboarding_completed_at")
            onboarding_completed = (
                True
                if "onboarding_completed_at" not in nested
                else raw_completed_at is not None
            )
            raw_meta = nested.get("onboarding_metadata")
            onboarding_metadata = dict(raw_meta) if isinstance(raw_meta, dict) else {}
            memberships.append(
                MembershipOut(
                    workspace_id=ws_id,
                    workspace_name=nested["name"],
                    workspace_status=nested["status"],
                    role_key=role_key,
                    workspace_role_key=workspace_role_key,
                    technician_code=row.get("technician_code"),
                    program_type=row.get("program_type"),
                    plan_key=plan_key,
                    features=features,
                    permissions=permissions,
                    onboarding_completed=onboarding_completed,
                    onboarding_completed_at=(
                        str(raw_completed_at) if raw_completed_at is not None else None
                    ),
                    onboarding_metadata=onboarding_metadata,
                    is_beta=bool(nested.get("is_beta")),
                    beta_program=nested.get("beta_program"),
                    is_demo=bool(nested.get("is_demo")),
                )
            )

    profile = None
    last_workspace_id = None
    if profile_row:
        last_workspace_id = profile_row.get("last_workspace_id")
        raw_draft = profile_row.get("onboarding_draft")
        profile = ProfileOut(
            id=profile_row["id"],
            full_name=profile_row.get("full_name") or "",
            phone=profile_row.get("phone"),
            locale=profile_row.get("locale") or "he",
            last_workspace_id=last_workspace_id,
            recognition_badges=list(profile_row.get("recognition_badges") or []),
            onboarding_draft=dict(raw_draft) if isinstance(raw_draft, dict) else {},
        )

    # Prefer last_workspace_id when present and still a valid active membership.
    # Invalid / inaccessible preference falls back to created_at.desc without elevating access.
    member_ids = {m.workspace_id for m in memberships}
    if last_workspace_id and str(last_workspace_id) in member_ids:
        preferred = str(last_workspace_id)
        memberships.sort(key=lambda m: 0 if m.workspace_id == preferred else 1)
    elif last_workspace_id and profile is not None:
        # Stale preference: report a valid fallback id in the session payload only.
        profile.last_workspace_id = memberships[0].workspace_id if memberships else None

    is_admin = bool(profile_row.get("is_platform_admin")) if profile_row else False
    return SessionOut(
        user_id=user_id,
        email=user.get("email"),
        profile=profile,
        memberships=memberships,
        has_workspace=len(memberships) > 0,
        is_platform_admin=is_admin,
        platform_role=platform_role_for(is_admin),
    )


@router.put("/me/active-workspace", response_model=ActiveWorkspaceOut)
def set_active_workspace(
    body: ActiveWorkspaceIn,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> ActiveWorkspaceOut:
    """Persist active workspace preference after verifying active membership."""
    workspace_id = body.workspace_id.strip()
    if not workspace_id:
        raise ApiError(400, "VALIDATION_ERROR", "נתונים לא תקינים")

    members_res = client.get(
        "workspace_memberships",
        params={
            "user_id": f"eq.{user['id']}",
            "workspace_id": f"eq.{workspace_id}",
            "status": "eq.active",
            "select": "workspace_id,workspaces(id,status)",
        },
    )
    if members_res.status_code != 200 or not members_res.json():
        raise ApiError(403, "PERMISSION_DENIED", "אין גישה לסביבת עבודה זו")
    nested = members_res.json()[0].get("workspaces")
    if isinstance(nested, list):
        nested = nested[0] if nested else None
    if not isinstance(nested, dict) or str(nested.get("status") or "") != "active":
        raise ApiError(403, "TENANT_INACTIVE", "הסביבה אינה פעילה")

    res = client.patch(
        "profiles",
        {"last_workspace_id": workspace_id},
        params={"id": f"eq.{user['id']}", "select": "id,last_workspace_id"},
    )
    if res.status_code not in {200, 204} or not res.json():
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן לעדכן את סביבת העבודה הפעילה")
    row = res.json()[0]
    return ActiveWorkspaceOut(
        workspace_id=workspace_id,
        last_workspace_id=str(row.get("last_workspace_id") or workspace_id),
    )


@router.patch("/me", response_model=ProfileOut)
def patch_me(
    body: ProfilePatch,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> ProfileOut:
    patch = body.model_dump(exclude_none=True)
    if not patch:
        raise ApiError(400, "INVALID_NAME", "אין מה לעדכן")
    res = client.patch("profiles", patch, params={"id": f"eq.{user['id']}"})
    if res.status_code not in {200, 204} or not res.json():
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן לעדכן את הפרופיל")
    row = res.json()[0]
    raw_draft = row.get("onboarding_draft")
    return ProfileOut(
        id=row["id"],
        full_name=row.get("full_name") or "",
        phone=row.get("phone"),
        locale=row.get("locale") or "he",
        last_workspace_id=row.get("last_workspace_id"),
        recognition_badges=list(row.get("recognition_badges") or []),
        onboarding_draft=dict(raw_draft) if isinstance(raw_draft, dict) else {},
    )


@router.get("/me/onboarding-draft", response_model=OnboardingDraftOut)
def get_onboarding_draft(
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> OnboardingDraftOut:
    res = client.get(
        "profiles",
        params={"id": f"eq.{user['id']}", "select": "id,onboarding_draft"},
    )
    if res.status_code != 200 or not res.json():
        return OnboardingDraftOut(onboarding_draft={})
    raw_draft = res.json()[0].get("onboarding_draft")
    return OnboardingDraftOut(
        onboarding_draft=dict(raw_draft) if isinstance(raw_draft, dict) else {},
    )


@router.patch("/me/onboarding-draft", response_model=OnboardingDraftOut)
def patch_onboarding_draft(
    body: OnboardingDraftPatch,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> OnboardingDraftOut:
    if body.clear:
        merged: dict[str, Any] = {}
    else:
        existing_res = client.get(
            "profiles",
            params={"id": f"eq.{user['id']}", "select": "id,onboarding_draft"},
        )
        existing_draft: dict[str, Any] = {}
        if existing_res.status_code == 200 and existing_res.json():
            raw_existing = existing_res.json()[0].get("onboarding_draft")
            if isinstance(raw_existing, dict):
                existing_draft = dict(raw_existing)

        patch = body.model_dump(exclude_none=True, exclude={"clear"})
        if "business_type" in patch:
            btype = str(patch["business_type"]).strip()
            if not btype:
                patch.pop("business_type", None)
            elif btype not in _ALLOWED_BUSINESS_TYPES:
                raise ApiError(400, "VALIDATION_ERROR", "סוג פעילות אינו תקין")
            else:
                patch["business_type"] = btype
        if "intended_plan_key" in patch:
            norm_plan = _normalize_intended_plan_key(str(patch["intended_plan_key"]))
            if norm_plan is None:
                patch.pop("intended_plan_key", None)
            else:
                patch["intended_plan_key"] = norm_plan
        if "intended_extra_seats" in patch:
            eff_plan = patch.get("intended_plan_key") or existing_draft.get("intended_plan_key")
            if eff_plan in {"free", "enterprise"}:
                patch["intended_extra_seats"] = 0
        if "specialties" in patch:
            patch["specialties"] = [
                str(item).strip()[:80]
                for item in patch["specialties"]
                if str(item).strip()
            ][:20]
        if "skipped_steps" in patch:
            invalid_steps = [
                s for s in patch["skipped_steps"] if str(s) not in _ALLOWED_DRAFT_STEPS
            ]
            if invalid_steps:
                raise ApiError(400, "VALIDATION_ERROR", "שלב דילוג אינו תקין")
            patch["skipped_steps"] = list(dict.fromkeys(str(s) for s in patch["skipped_steps"]))
        if "full_name" in patch:
            patch["full_name"] = str(patch["full_name"]).strip()
        if "workspace_name" in patch:
            patch["workspace_name"] = str(patch["workspace_name"]).strip()
        if "timezone" in patch:
            patch["timezone"] = str(patch["timezone"]).strip()
        if "payment_terms" in patch:
            patch["payment_terms"] = str(patch["payment_terms"]).strip()

        merged = {**existing_draft, **patch}
        if merged:
            merged["updated_at"] = datetime.now(timezone.utc).isoformat()

    res = client.patch(
        "profiles",
        {"onboarding_draft": merged},
        params={"id": f"eq.{user['id']}", "select": "id,onboarding_draft"},
    )
    if res.status_code not in {200, 204} or not res.json():
        raise ApiError(400, "BUSINESS_RULE", "לא ניתן לשמור את טיוטת ההקמה")
    saved = res.json()[0].get("onboarding_draft")
    return OnboardingDraftOut(
        onboarding_draft=dict(saved) if isinstance(saved, dict) else merged,
    )


@router.get("/authz/catalog")
def authz_catalog(_: Annotated[dict, Depends(current_user)]) -> dict:
    catalog = load_catalog()
    return {
        "roles": catalog["roles"],
        "permissions": catalog["permissions"],
        "grants": {k: sorted(v) for k, v in catalog["_grants"].items()},
        "plans": catalog["plans"],
    }
