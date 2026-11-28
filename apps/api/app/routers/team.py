from __future__ import annotations

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..audit import write_audit
from ..authz.catalog import load_catalog
from ..authz.engine import authorize
from ..authz.limits import evaluate_seat_limit, plan_limit_value, raise_plan_limit, seat_limit_key
from ..authz.usage import (
    fetch_customers_count,
    fetch_customers_detail_he,
    fetch_occupancy,
    fetch_quotes_count,
    fetch_quotes_detail_he,
    fetch_storage_used_bytes,
    quotes_quota_since_iso,
    workspace_meters,
)
from ..deps import UserClient, current_user, load_authz_context, user_client
from ..errors import MESSAGES, ApiError

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}", tags=["team"])

ASSIGNABLE_ROLES = frozenset(
    {"administrator", "manager", "sales", "technician", "viewer", "owner"}
)


class MemberPatch(BaseModel):
    role_key: str | None = None
    workspace_role_key: str | None = None
    status: Literal["active", "disabled"] | None = None


class MemberOut(BaseModel):
    id: str
    user_id: str
    full_name: str = ""
    email: str | None = None
    role_key: str
    workspace_role_key: str | None = None
    status: str
    created_at: str | None = None


class AuditItemOut(BaseModel):
    id: str
    actor_user_id: str | None = None
    action: str
    entity_type: str | None = None
    entity_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class SecuritySignalOut(BaseModel):
    key: str
    label_he: str
    status: Literal["healthy", "not_in_plan", "not_built"]
    detail_he: str


class SecurityCenterOut(BaseModel):
    workspace_id: str
    role_key: str
    plan_key: str
    signals: list[SecuritySignalOut]


class UsageOccupantOut(BaseModel):
    kind: Literal["member", "invite"]
    role_key: str
    email: str | None = None
    label: str
    status: Literal["active", "pending"]


class UsageMeterOut(BaseModel):
    key: str
    label_he: str
    current: int
    limit: int
    included_limit: int | None = None
    extra_seats: int = 0
    unlimited: bool
    remaining: int | None = None
    unit: str
    at_limit: bool
    capability_enabled: bool = True
    capability_unavailable: bool = False
    capability_key: str | None = None
    occupants: list[UsageOccupantOut] = Field(default_factory=list)
    detail_he: str | None = None


class WorkspaceUsageOut(BaseModel):
    workspace_id: str
    plan_key: str
    active_members: int
    pending_invites: int
    extra_seats: int = 0
    included_members: int | None = None
    max_members: int | None = None
    remaining_seats: int | None = None
    meters: list[UsageMeterOut]


def _raise_decision(decision, *, client: UserClient, workspace_id: str, action: str) -> None:
    if decision.allowed:
        return
    write_audit(
        client,
        workspace_id,
        action,
        metadata={"result": "denied", "code": decision.code},
    )
    status = 401 if decision.code == "UNAUTHENTICATED" else 403
    raise ApiError(status, decision.code or "PERMISSION_DENIED", decision.message_he, decision.details)


def _enforce_seat_on_change(
    client: UserClient,
    ctx,
    workspace_id: str,
    member_id: str,
    row: dict,
    patch: dict[str, str],
) -> None:
    """A role change or reactivation that takes a seat in a bucket must fit the plan,
    exactly like an invitation does. Moving within the same bucket, or out of it, is free."""
    old_role = str(row.get("role_key") or "")
    old_active = str(row.get("status") or "active") == "active"
    new_role = patch.get("role_key", old_role)
    new_active = patch.get("status", row.get("status") or "active") == "active"
    if not new_active:
        return
    if (
        old_active
        and seat_limit_key(old_role) == seat_limit_key(new_role)
        and new_role not in {"technician", "founding_technician"}
    ):
        return
    roles = list(fetch_occupancy(client, workspace_id).roles)
    if old_active and old_role in roles:
        roles.remove(old_role)  # the member being changed does not compete with itself
    decision = evaluate_seat_limit(
        plan_key=ctx.plan_key,
        invite_role=new_role,
        occupied_roles=roles,
        extra_seats=getattr(ctx, "extra_seats", 0) or 0,
    )
    if decision.allowed:
        return
    write_audit(
        client,
        workspace_id,
        "users.manage",
        entity_type="membership",
        entity_id=member_id,
        metadata={"result": "denied", "code": decision.code, "role_key": new_role},
    )
    raise_plan_limit(decision)


def _profile(row: dict) -> dict:
    profile = row.get("profiles") or {}
    if isinstance(profile, list):
        profile = profile[0] if profile else {}
    return profile if isinstance(profile, dict) else {}


@router.get("/members", response_model=list[MemberOut])
def list_members_directory(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> list[MemberOut]:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="users.view"), client=client, workspace_id=str(workspace_id), action="users.view")
    res = client.get(
        "workspace_memberships",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,user_id,role_key,workspace_role_key,status,created_at,profiles(full_name,email)",
            "order": "created_at.asc",
        },
    )
    if res.status_code != 200:
        res = client.get(
            "workspace_memberships",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "select": "id,user_id,role_key,status,created_at,profiles(full_name)",
                "order": "created_at.asc",
            },
        )
    if res.status_code != 200:
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    out: list[MemberOut] = []
    for row in res.json():
        profile = _profile(row)
        out.append(
            MemberOut(
                id=row["id"],
                user_id=row["user_id"],
                full_name=profile.get("full_name") or "",
                email=profile.get("email"),
                role_key=row["role_key"],
                workspace_role_key=row.get("workspace_role_key") or row["role_key"],
                status=row["status"],
                created_at=row.get("created_at"),
            )
        )
    return out


@router.get("/usage", response_model=WorkspaceUsageOut)
def workspace_usage(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> WorkspaceUsageOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    # Seat/billing meters are team/admin surfaces — not field settings.view.
    view = authorize(ctx=ctx, action="users.view")
    billing = authorize(ctx=ctx, action="workspace.billing")
    if not view.allowed and not billing.allowed:
        _raise_decision(view, client=client, workspace_id=str(workspace_id), action="users.view")
    workspace_key = str(workspace_id)

    quotes_since = quotes_quota_since_iso() if plan_limit_value(ctx.plan_key, "quota_quotes") > 0 else None
    extra_seats = max(0, int(getattr(ctx, "extra_seats", 0) or 0))

    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=4) as pool:
        fut_occ = pool.submit(fetch_occupancy, client, workspace_key)
        fut_bytes = pool.submit(fetch_storage_used_bytes, client, workspace_key)
        fut_quotes = pool.submit(fetch_quotes_count, client, workspace_key, since_iso=quotes_since)
        fut_customers = pool.submit(fetch_customers_count, client, workspace_key)
        occupancy = fut_occ.result()
        used_bytes = fut_bytes.result()
        quotes_count = fut_quotes.result()
        customers_count = fut_customers.result()

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_qd = pool.submit(fetch_quotes_detail_he, client, workspace_key)
        fut_cd = pool.submit(fetch_customers_detail_he, client, workspace_key, customers_count)
        quotes_detail_he = fut_qd.result()
        customers_detail_he = fut_cd.result()

    raw_meters = workspace_meters(
        plan_key=ctx.plan_key,
        occupants=occupancy.occupants,
        extra_seats=extra_seats,
        used_bytes=used_bytes,
        quotes_count=quotes_count,
        customers_count=customers_count,
        quotes_detail_he=quotes_detail_he,
        customers_detail_he=customers_detail_he,
    )
    meters = [UsageMeterOut(**row) for row in raw_meters]
    members_meter = next((row for row in raw_meters if row["key"] == "max_members"), None)
    return WorkspaceUsageOut(
        workspace_id=str(workspace_id),
        plan_key=ctx.plan_key,
        active_members=occupancy.active_members,
        pending_invites=occupancy.pending_invites,
        extra_seats=int((members_meter or {}).get("extra_seats") or 0),
        included_members=(members_meter or {}).get("included_limit"),
        max_members=(members_meter or {}).get("limit"),
        remaining_seats=(members_meter or {}).get("remaining"),
        meters=meters,
    )


@router.patch("/members/{member_id}", response_model=MemberOut)
def patch_member(
    workspace_id: UUID,
    member_id: UUID,
    body: MemberPatch,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> MemberOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(
        authorize(ctx=ctx, action="users.manage"),
        client=client,
        workspace_id=str(workspace_id),
        action="users.manage",
    )
    current = client.get(
        "workspace_memberships",
        params={
            "id": f"eq.{member_id}",
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,user_id,role_key,status,created_at,profiles(full_name,email)",
        },
    )
    if current.status_code != 200 or not current.json():
        raise ApiError(404, "NOT_FOUND", MESSAGES["NOT_FOUND"])
    row = current.json()[0]
    if row["user_id"] == ctx.user_id:
        write_audit(
            client,
            str(workspace_id),
            "users.manage",
            entity_type="membership",
            entity_id=str(member_id),
            metadata={"result": "denied", "code": "SELF_ROLE_CHANGE"},
        )
        raise ApiError(403, "BUSINESS_RULE", "לא ניתן לשנות את התפקיד של עצמכם")
    patch: dict[str, str] = {}
    if body.workspace_role_key is not None or body.role_key is not None:
        from ..workspace_rbac import find_workspace_role

        requested = (body.workspace_role_key or body.role_key or "").strip()
        ws_role = find_workspace_role(client, str(workspace_id), requested)
        if ws_role is None and body.role_key is not None and body.role_key in ASSIGNABLE_ROLES:
            # System role by catalog key before workspace seed match
            base_key = body.role_key
            effective_key = body.role_key
        elif ws_role is None:
            raise ApiError(400, "VALIDATION_ERROR", "תפקיד לא קיים בסביבה")
        else:
            base_key = str(ws_role.get("base_role_key") or ws_role["key"])
            effective_key = str(ws_role["key"])
        if base_key not in ASSIGNABLE_ROLES and base_key != "owner":
            raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
        if base_key == "owner" and ctx.role_key != "owner":
            write_audit(
                client,
                str(workspace_id),
                "users.manage",
                entity_type="membership",
                entity_id=str(member_id),
                metadata={"result": "denied", "code": "OWNER_ASSIGN_RESTRICTED"},
            )
            raise ApiError(403, "BUSINESS_RULE", "רק בעלים יכול למנות בעלים")
        patch["role_key"] = base_key
        patch["workspace_role_key"] = effective_key
    if body.status is not None:
        patch["status"] = body.status
    if not patch:
        raise ApiError(400, "VALIDATION_ERROR", MESSAGES["VALIDATION_ERROR"])
    _enforce_seat_on_change(client, ctx, str(workspace_id), str(member_id), row, patch)
    res = client.patch(
        "workspace_memberships",
        patch,
        params={"id": f"eq.{member_id}", "workspace_id": f"eq.{workspace_id}"},
    )
    if res.status_code not in {200, 204} or not res.json():
        text = res.text
        if "LAST_OWNER" in text:
            raise ApiError(403, "BUSINESS_RULE", "לא ניתן להסיר את הבעלים האחרון")
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    updated = res.json()[0]
    write_audit(
        client,
        str(workspace_id),
        "users.manage",
        entity_type="membership",
        entity_id=str(member_id),
        metadata={
            "result": "success",
            "from_role": row["role_key"],
            "to_role": updated.get("role_key", row["role_key"]),
            "workspace_role_key": updated.get("workspace_role_key"),
            "status": updated.get("status", row["status"]),
        },
    )
    profile = _profile(updated) if "profiles" in updated else _profile(row)
    return MemberOut(
        id=updated["id"],
        user_id=updated["user_id"],
        full_name=profile.get("full_name") or "",
        email=profile.get("email"),
        role_key=updated["role_key"],
        workspace_role_key=updated.get("workspace_role_key") or updated["role_key"],
        status=updated["status"],
        created_at=updated.get("created_at"),
    )


@router.get("/audit", response_model=list[AuditItemOut])
def list_audit(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> list[AuditItemOut]:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(authorize(ctx=ctx, action="audit.view"), client=client, workspace_id=str(workspace_id), action="audit.view")
    res = client.get(
        "audit_logs",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": "id,actor_user_id,action,entity_type,entity_id,metadata,created_at",
            "order": "created_at.desc",
            "limit": "100",
        },
    )
    if res.status_code != 200:
        raise ApiError(403, "PERMISSION_DENIED", MESSAGES["PERMISSION_DENIED"])
    return [
        AuditItemOut(
            id=row["id"],
            actor_user_id=row.get("actor_user_id"),
            action=row["action"],
            entity_type=row.get("entity_type"),
            entity_id=row.get("entity_id"),
            metadata=row.get("metadata") or {},
            created_at=row["created_at"],
        )
        for row in res.json()
    ]


@router.get("/security", response_model=SecurityCenterOut)
def security_center(
    workspace_id: UUID,
    client: Annotated[UserClient, Depends(user_client)],
    user: Annotated[dict, Depends(current_user)],
) -> SecurityCenterOut:
    ctx = load_authz_context(client, user["id"], str(workspace_id))
    _raise_decision(
        authorize(ctx=ctx, action="settings.general"),
        client=client,
        workspace_id=str(workspace_id),
        action="settings.general",
    )
    catalog = load_catalog()
    audit_feature = catalog.get("permission_feature", {}).get("audit.view")
    audit_in_plan = not audit_feature or audit_feature in ctx.features
    signals = [
        SecuritySignalOut(
            key="authentication",
            label_he="אימות כניסה",
            status="healthy",
            detail_he="הכניסה לחשבון מנוהלת באמצעות ספק האימות המאובטח של SITE SECURE.",
        ),
        SecuritySignalOut(
            key="rbac",
            label_he="הרשאות וגישה",
            status="healthy",
            detail_he=f"הגישה נקבעת לפי התפקיד שלך בסביבת העבודה ({ctx.role_key}).",
        ),
        SecuritySignalOut(
            key="tenant_isolation",
            label_he="בידוד סביבת עבודה",
            status="healthy",
            detail_he="המידע שלך מופרד מסביבות עבודה אחרות.",
        ),
        SecuritySignalOut(
            key="audit_logging",
            label_he="יומן ביקורת",
            status="healthy" if audit_in_plan else "not_in_plan",
            detail_he=(
                "ניתן לצפות בפעולות מערכת ואירועי גישה רלוונטיים."
                if audit_in_plan
                else "צפייה ביומן אינה כלולה בתוכנית הנוכחית."
            ),
        ),
        SecuritySignalOut(
            key="api_security",
            label_he="הגנת API",
            status="healthy",
            detail_he="גישה ל־API מוגנת בשרת לפי הרשאות ובידוד סביבה.",
        ),
        SecuritySignalOut(
            key="sessions",
            label_he="סשנים ומכשירים",
            status="not_built",
            detail_he="ניהול סשנים ומכשירים אינו זמין כרגע בתוך האפליקציה.",
        ),
        SecuritySignalOut(
            key="mfa",
            label_he="אימות דו-שלבי",
            status="not_built",
            detail_he="אימות דו-שלבי אינו זמין כרגע בתוך SITE SECURE.",
        ),
    ]
    return SecurityCenterOut(
        workspace_id=str(workspace_id),
        role_key=ctx.role_key,
        plan_key=ctx.plan_key,
        signals=signals,
    )
