from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from ..http_supabase import supabase_request
from ..supabase_user import UserClient
from .limits import is_unlimited, plan_limit_value, seat_limit_key

METER_LABELS = {
    "max_members": "חברי צוות",
    "max_technicians": "טכנאים",
    "seats_operator": "משתמשים במשרד",
    "seats_field": "משתמשים בשטח",
    "storage_gb": "אחסון",
    "quota_quotes": "הצעות מחיר",
    "quota_clients": "לקוחות",
}

BYTES_PER_GB = 1024**3

OccupantKind = Literal["member", "invite"]
OccupantStatus = Literal["active", "pending"]


@dataclass(frozen=True)
class SeatOccupant:
    kind: OccupantKind
    role_key: str
    email: str | None
    label: str
    status: OccupantStatus

    def as_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "role_key": self.role_key,
            "email": self.email,
            "label": self.label,
            "status": self.status,
        }


@dataclass(frozen=True)
class Occupancy:
    occupants: tuple[SeatOccupant, ...]
    active_members: int
    pending_invites: int

    @property
    def roles(self) -> list[str]:
        return [row.role_key for row in self.occupants]


def _norm_email(value: object) -> str:
    return str(value or "").strip().lower()


def _parse_ts(value: object) -> datetime | None:
    text = str(value or "").strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = f"{text[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed


def _profile(row: dict[str, Any]) -> dict[str, Any]:
    profile = row.get("profiles") or {}
    if isinstance(profile, list):
        profile = profile[0] if profile else {}
    return profile if isinstance(profile, dict) else {}


def _invite_open(row: dict[str, Any], now: datetime) -> bool:
    if row.get("accepted_at"):
        return False
    if row.get("revoked_at"):
        return False
    expires = _parse_ts(row.get("expires_at"))
    return expires is None or expires > now


def occupancy_from_rows(
    *,
    members: Iterable[dict[str, Any]],
    invites: Iterable[dict[str, Any]],
    now: datetime | None = None,
) -> Occupancy:
    """One seat per active member, plus one reserved seat per unique open invite email.

    Duplicate pending invites to the same address do not occupy extra seats.
    Expired or accepted invitations do not occupy seats.
    An invite for an email that already has an active membership is ignored.
    """
    moment = now or datetime.now(UTC)
    occupants: list[SeatOccupant] = []
    member_emails: set[str] = set()
    active = 0
    for row in members:
        if str(row.get("status") or "active") != "active":
            continue
        role = str(row.get("role_key") or "").strip()
        if not role:
            continue
        profile = _profile(row)
        email = _norm_email(profile.get("email") or row.get("email"))
        name = str(profile.get("full_name") or "").strip()
        label = name or email or role
        occupants.append(
            SeatOccupant(
                kind="member",
                role_key=role,
                email=email or None,
                label=label,
                status="active",
            )
        )
        if email:
            member_emails.add(email)
        active += 1

    seen_invite_emails: set[str] = set()
    pending = 0
    ordered = sorted(
        invites,
        key=lambda row: str(row.get("created_at") or ""),
    )
    for row in ordered:
        if not _invite_open(row, moment):
            continue
        role = str(row.get("role_key") or "").strip()
        email = _norm_email(row.get("email"))
        if not role or not email:
            continue
        if email in member_emails or email in seen_invite_emails:
            continue
        seen_invite_emails.add(email)
        occupants.append(
            SeatOccupant(
                kind="invite",
                role_key=role,
                email=email,
                label=email,
                status="pending",
            )
        )
        pending += 1
    return Occupancy(occupants=tuple(occupants), active_members=active, pending_invites=pending)


def fetch_occupancy(client: UserClient, workspace_id: str) -> Occupancy:
    """Active memberships + unique open invitations. Counts are not a substitute for RLS."""
    members: list[dict[str, Any]] = []
    member_res = client.get(
        "workspace_memberships",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "status": "eq.active",
            "select": "role_key,status,profiles(full_name,email)",
        },
    )
    if member_res.status_code != 200:
        member_res = client.get(
            "workspace_memberships",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "status": "eq.active",
                "select": "role_key,status,profiles(full_name)",
            },
        )
    if member_res.status_code == 200:
        members = list(member_res.json() or [])

    invite_res = client.get(
        "invitations",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "accepted_at": "is.null",
            "select": "email,role_key,expires_at,accepted_at,revoked_at,created_at",
            "order": "created_at.asc",
        },
    )
    invites = list(invite_res.json() or []) if invite_res.status_code == 200 else []
    return occupancy_from_rows(members=members, invites=invites)


def fetch_occupied_roles(client: UserClient, workspace_id: str) -> tuple[list[str], int, int]:
    occupancy = fetch_occupancy(client, workspace_id)
    return occupancy.roles, occupancy.active_members, occupancy.pending_invites


def occupant_for_email(occupancy: Occupancy, email: str) -> SeatOccupant | None:
    target = _norm_email(email)
    if not target:
        return None
    return next((row for row in occupancy.occupants if row.email == target), None)


def seat_meters(
    *,
    plan_key: str,
    occupied_roles: Iterable[str] | None = None,
    occupants: Iterable[SeatOccupant] | None = None,
    extra_seats: int = 0,
) -> list[dict[str, Any]]:
    """Source of truth: catalog.json seat_buckets + max_members (+ extra_seats) + field.technicians."""
    from .capabilities import normalize_plan_key, plan_capability_enabled
    from .catalog import load_catalog
    from .pricing import effective_member_cap, plan_allows_extra_seats

    pk = normalize_plan_key(plan_key)
    occupant_rows = list(occupants or [])
    roles = [row.role_key for row in occupant_rows] if occupant_rows else list(occupied_roles or [])
    total_members = len(roles)
    buckets = load_catalog().get("seat_buckets") or {}

    extras = max(0, int(extra_seats or 0)) if plan_allows_extra_seats(pk) else 0
    max_members = plan_limit_value(pk, "max_members")
    max_technicians = plan_limit_value(pk, "max_technicians")
    member_cap = effective_member_cap(max_members, extras)
    member_unlimited = is_unlimited(max_members)
    has_field_tech = plan_capability_enabled(pk, "field.technicians")

    meters: list[dict[str, Any]] = []
    for limit_key in buckets:
        key_str = str(limit_key)
        if occupant_rows:
            bucket_occupants = [row for row in occupant_rows if seat_limit_key(row.role_key) == key_str]
            current = len(bucket_occupants)
        else:
            bucket_occupants = []
            current = sum(1 for role in roles if seat_limit_key(role) == key_str)

        if key_str == "seats_field":
            if not has_field_tech:
                meters.append(
                    {
                        "key": key_str,
                        "label_he": METER_LABELS.get(key_str, key_str),
                        "current": current,
                        "limit": 0,
                        "included_limit": 0,
                        "extra_seats": 0,
                        "unlimited": False,
                        "remaining": 0,
                        "unit": "seats",
                        "at_limit": True,
                        "capability_enabled": False,
                        "capability_unavailable": True,
                        "capability_key": "field.technicians",
                        "occupants": [row.as_dict() for row in (bucket_occupants if occupant_rows else [])],
                        "detail_he": "לא כלול בתוכנית הנוכחית",
                    }
                )
                continue

            if member_unlimited and max_technicians <= 0:
                meters.append(
                    {
                        "key": key_str,
                        "label_he": METER_LABELS.get(key_str, key_str),
                        "current": current,
                        "limit": 0,
                        "included_limit": 0,
                        "extra_seats": 0,
                        "unlimited": True,
                        "remaining": None,
                        "unit": "seats",
                        "at_limit": False,
                        "capability_enabled": True,
                        "capability_unavailable": False,
                        "capability_key": "field.technicians",
                        "occupants": [row.as_dict() for row in (bucket_occupants if occupant_rows else [])],
                    }
                )
                continue

            cap = member_cap if max_technicians <= 0 else (
                max_technicians if member_unlimited else min(max_technicians, member_cap)
            )
            included = max_members if max_technicians <= 0 else max_technicians
            remaining_bucket = max(0, cap - current)
            remaining_total = max(0, member_cap - total_members) if not member_unlimited else remaining_bucket
            remaining = min(remaining_bucket, remaining_total)
            at_limit = (not member_unlimited and total_members >= member_cap) or (
                max_technicians > 0 and current >= max_technicians
            )
            meters.append(
                {
                    "key": key_str,
                    "label_he": METER_LABELS.get(key_str, key_str),
                    "current": current,
                    "limit": cap,
                    "included_limit": included,
                    "extra_seats": extras if max_technicians <= 0 else 0,
                    "unlimited": False,
                    "remaining": remaining,
                    "unit": "seats",
                    "at_limit": at_limit,
                    "capability_enabled": True,
                    "capability_unavailable": False,
                    "capability_key": "field.technicians",
                    "occupants": [row.as_dict() for row in (bucket_occupants if occupant_rows else [])],
                    "detail_he": (
                        f"בסיס {included} + {extras} נוספים"
                        if extras > 0 and max_technicians <= 0 and not member_unlimited
                        else None
                    ),
                }
            )
            continue

        base_limit = plan_limit_value(pk, key_str)
        if is_unlimited(base_limit) and member_unlimited:
            meters.append(
                {
                    "key": key_str,
                    "label_he": METER_LABELS.get(key_str, key_str),
                    "current": current,
                    "limit": 0,
                    "included_limit": 0,
                    "extra_seats": 0,
                    "unlimited": True,
                    "remaining": None,
                    "unit": "seats",
                    "at_limit": False,
                    "capability_enabled": True,
                    "capability_unavailable": False,
                    "occupants": [row.as_dict() for row in (bucket_occupants if occupant_rows else [])],
                }
            )
            continue

        effective_limit = (
            effective_member_cap(base_limit, extras)
            if base_limit > 0
            else member_cap
        )
        included = base_limit if base_limit > 0 else max_members
        remaining_bucket = max(0, effective_limit - current)
        remaining = min(remaining_bucket, max(0, member_cap - total_members)) if not member_unlimited else remaining_bucket
        at_limit = (total_members >= member_cap) if not member_unlimited else (current >= effective_limit)
        meters.append(
            {
                "key": key_str,
                "label_he": METER_LABELS.get(key_str, key_str),
                "current": current,
                "limit": effective_limit,
                "included_limit": included,
                "extra_seats": extras,
                "unlimited": False,
                "remaining": remaining,
                "unit": "seats",
                "at_limit": at_limit,
                "capability_enabled": True,
                "capability_unavailable": False,
                "occupants": [row.as_dict() for row in (bucket_occupants if occupant_rows else [])],
                "detail_he": f"בסיס {included} + {extras} נוספים" if extras > 0 and included > 0 else None,
            }
        )

    meters.append(
        {
            "key": "max_members",
            "label_he": METER_LABELS["max_members"],
            "current": total_members,
            "limit": 0 if member_unlimited else member_cap,
            "included_limit": max_members,
            "extra_seats": extras,
            "unlimited": member_unlimited,
            "remaining": None if member_unlimited else max(0, member_cap - total_members),
            "unit": "seats",
            "at_limit": (not member_unlimited) and total_members >= member_cap,
            "capability_enabled": True,
            "capability_unavailable": False,
            "occupants": [row.as_dict() for row in occupant_rows],
            "detail_he": f"בסיס {max_members} + {extras} נוספים" if extras > 0 and not member_unlimited else None,
        }
    )
    return meters


def meter_for_invite_role(meters: list[dict[str, Any]], invite_role: str) -> dict[str, Any] | None:
    bucket = seat_limit_key(invite_role)
    if bucket:
        hit = next((row for row in meters if row["key"] == bucket), None)
        if hit and hit.get("at_limit"):
            return hit
    return next((row for row in meters if row["key"] == "seats_operator"), None)


def fetch_storage_used_bytes(client: UserClient, workspace_id: str) -> int:
    """Committed document bytes + active upload reservations (<24h, byte_size null)."""
    completed = 0
    res = client.get(
        "documents",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": "byte_size.sum()",
        },
    )
    if res.status_code == 200:
        rows = res.json() or []
        if rows and isinstance(rows[0], dict):
            try:
                completed = max(0, int(rows[0].get("sum") or 0))
            except (TypeError, ValueError):
                completed = 0

    reserved = 0
    pending = client.get(
        "documents",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "byte_size": "is.null",
            "select": "reserved_bytes,created_at",
        },
    )
    if pending.status_code == 200:
        now = datetime.now(UTC)
        for row in pending.json() or []:
            created = _parse_ts(row.get("created_at"))
            if created is None or (now - created).total_seconds() > 24 * 3600:
                continue
            try:
                reserved += max(0, int(row.get("reserved_bytes") or 0))
            except (TypeError, ValueError):
                continue
    return completed + reserved


def _count_rows(client: UserClient, table: str, workspace_id: str, *, filters: dict[str, str] | None = None) -> int:
    params: dict[str, str] = {
        "workspace_id": f"eq.{workspace_id}",
        "select": "id",
        "limit": "1",
    }
    if filters:
        params.update(filters)
    headers = {
        **client._headers,
        "Content-Type": "application/json",
        "Prefer": "count=exact",
    }
    res = supabase_request("GET", f"{client.rest}/{table.lstrip('/')}", headers=headers, params=params)
    if res.status_code not in {200, 206}:
        return 0
    content_range = res.headers.get("content-range") or ""
    if "/" in content_range:
        total = content_range.rsplit("/", 1)[-1]
        if total != "*":
            try:
                return max(0, int(total))
            except ValueError:
                pass
    rows = res.json() or []
    return len(rows)


def fetch_quotes_count(
    client: UserClient,
    workspace_id: str,
    *,
    since_iso: str | None = None,
) -> int:
    """Count non-deleted quotes. Optional ``since_iso`` for monthly Free quota."""
    filters: dict[str, str] = {"deleted_at": "is.null", "archived_at": "is.null"}
    if since_iso:
        filters["created_at"] = f"gte.{since_iso}"
    return _count_rows(client, "quotes", workspace_id, filters=filters)


def quotes_quota_since_iso() -> str:
    """Start of current UTC month — Free plan counts quotes per calendar month."""
    now = datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).isoformat().replace("+00:00", "Z")


def fetch_customers_count(client: UserClient, workspace_id: str) -> int:
    """Count non-deleted customers in the workspace."""
    return _count_rows(client, "customers", workspace_id, filters={"deleted_at": "is.null"})


def _quote_status_breakdown(client: UserClient, workspace_id: str) -> dict[str, int]:
    res = client.get(
        "quotes",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "deleted_at": "is.null",
            "select": "status",
        },
    )
    if res.status_code != 200:
        return {}
    counts: dict[str, int] = {}
    for row in res.json() or []:
        status = str(row.get("status") or "").strip()
        if not status:
            continue
        counts[status] = counts.get(status, 0) + 1
    return counts


_QUOTE_STATUS_LABELS = {
    "draft": "טיוטה",
    "sent": "נשלח",
    "viewed": "נצפה",
    "approved": "אושר",
    "rejected": "נדחה",
    "expired": "פג תוקף",
    "cancelled": "בוטל",
}


def _quote_detail_he(counts: dict[str, int]) -> str | None:
    if not counts:
        return None
    order = ("draft", "sent", "viewed", "approved", "rejected", "expired", "cancelled")
    parts = [
        f"{_QUOTE_STATUS_LABELS[key]}: {counts[key]}"
        for key in order
        if counts.get(key)
    ]
    return " · ".join(parts) if parts else None


def _customers_detail_he(client: UserClient, workspace_id: str, total: int) -> str | None:
    if total <= 0:
        return None
    headers = {
        **client._headers,
        "Content-Type": "application/json",
        "Prefer": "count=exact",
    }
    count_res = supabase_request(
        "GET",
        f"{client.rest}/customers",
        headers=headers,
        params={
            "workspace_id": f"eq.{workspace_id}",
            "deleted_at": "is.null",
            "status": "eq.active",
            "select": "id",
            "limit": "1",
        },
    )
    if count_res.status_code not in {200, 206}:
        return f"פעילים: {total}"
    active = total
    content_range = count_res.headers.get("content-range") or ""
    if "/" in content_range:
        total_text = content_range.rsplit("/", 1)[-1]
        if total_text != "*":
            try:
                active = int(total_text)
            except ValueError:
                pass
    return f"פעילים: {active}"


def fetch_quotes_detail_he(client: UserClient, workspace_id: str) -> str | None:
    return _quote_detail_he(_quote_status_breakdown(client, workspace_id))


def fetch_customers_detail_he(client: UserClient, workspace_id: str, total: int) -> str | None:
    return _customers_detail_he(client, workspace_id, total)


def quota_meter(
    *,
    plan_key: str,
    limit_key: str,
    current: int,
    unit: str,
    detail_he: str | None = None,
) -> dict[str, Any]:
    limit = plan_limit_value(plan_key, limit_key)
    unlimited = is_unlimited(limit)
    current_value = max(0, int(current or 0))
    return {
        "key": limit_key,
        "label_he": METER_LABELS[limit_key],
        "current": current_value,
        "limit": limit,
        "included_limit": limit,
        "extra_seats": 0,
        "unlimited": unlimited,
        "remaining": None if unlimited else max(0, limit - current_value),
        "unit": unit,
        "at_limit": (not unlimited) and current_value >= limit,
        "capability_enabled": True,
        "capability_unavailable": False,
        "occupants": [],
        "detail_he": detail_he,
    }


def quotes_meter(*, plan_key: str, current: int, detail_he: str | None = None) -> dict[str, Any]:
    return quota_meter(
        plan_key=plan_key,
        limit_key="quota_quotes",
        current=current,
        unit="quotes",
        detail_he=detail_he,
    )


def customers_meter(*, plan_key: str, current: int, detail_he: str | None = None) -> dict[str, Any]:
    return quota_meter(
        plan_key=plan_key,
        limit_key="quota_clients",
        current=current,
        unit="customers",
        detail_he=detail_he,
    )


def storage_meter(*, plan_key: str, used_bytes: int) -> dict[str, Any]:
    limit_gb = plan_limit_value(plan_key, "storage_gb")
    unlimited = is_unlimited(limit_gb)
    limit_bytes = 0 if unlimited else limit_gb * BYTES_PER_GB
    current = max(0, int(used_bytes or 0))
    return {
        "key": "storage_gb",
        "label_he": METER_LABELS["storage_gb"],
        "current": current,
        "limit": limit_bytes,
        "included_limit": limit_bytes,
        "extra_seats": 0,
        "unlimited": unlimited,
        "remaining": None if unlimited else max(0, limit_bytes - current),
        "unit": "bytes",
        "at_limit": (not unlimited) and current >= limit_bytes,
        "capability_enabled": True,
        "capability_unavailable": False,
        "occupants": [],
    }


def workspace_meters(
    *,
    plan_key: str,
    occupants: Iterable[SeatOccupant] | None = None,
    occupied_roles: Iterable[str] | None = None,
    extra_seats: int = 0,
    used_bytes: int = 0,
    quotes_count: int = 0,
    customers_count: int = 0,
    quotes_detail_he: str | None = None,
    customers_detail_he: str | None = None,
) -> list[dict[str, Any]]:
    meters = seat_meters(
        plan_key=plan_key,
        occupants=occupants,
        occupied_roles=occupied_roles,
        extra_seats=extra_seats,
    )
    meters.append(storage_meter(plan_key=plan_key, used_bytes=used_bytes))
    meters.append(
        quotes_meter(plan_key=plan_key, current=quotes_count, detail_he=quotes_detail_he)
    )
    meters.append(
        customers_meter(plan_key=plan_key, current=customers_count, detail_he=customers_detail_he)
    )
    return meters
