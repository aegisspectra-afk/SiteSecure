"""Seat / quota limit helpers — Free (§8) + legacy solo alias."""

from app.authz.catalog import load_catalog
from app.authz.limits import evaluate_seat_limit, raise_plan_limit
from app.authz.usage import seat_meters, storage_meter, workspace_meters
from app.errors import ApiError

load_catalog.cache_clear()


def test_free_blocks_technician_capability():
    d = evaluate_seat_limit(plan_key="free", invite_role="technician", occupied_roles=["owner"])
    assert d.allowed is False
    assert d.code == "PLAN_LIMIT_REACHED"
    assert d.details.get("upgrade_required") is True


def test_solo_alias_matches_free_member_cap():
    d = evaluate_seat_limit(plan_key="solo", invite_role="sales", occupied_roles=["owner"])
    assert d.allowed is False
    assert d.code == "PLAN_LIMIT_REACHED"
    assert d.details["limit_key"] == "max_members"
    assert d.details["limit"] == 1


def test_free_member_cap_is_one():
    d = evaluate_seat_limit(plan_key="free", invite_role="viewer", occupied_roles=["owner"])
    assert d.allowed is False
    assert d.details["limit_key"] == "max_members"
    assert "צוות" in d.message_he or "חבר" in d.message_he


def test_raise_plan_limit_keeps_upgrade_flag():
    d = evaluate_seat_limit(plan_key="free", invite_role="technician", occupied_roles=["owner"])
    try:
        raise_plan_limit(d)
    except ApiError as exc:
        assert exc.status_code == 409
        assert exc.code == "PLAN_LIMIT_REACHED"
        assert exc.details.get("upgrade_required") is True
        return
    raise AssertionError("expected PLAN_LIMIT_REACHED")


def test_enterprise_zero_means_unlimited():
    d = evaluate_seat_limit(
        plan_key="enterprise",
        invite_role="technician",
        occupied_roles=["owner"] + ["technician"] * 50,
    )
    assert d.allowed is True


def test_business_member_cap_five():
    occupied = ["owner", "sales", "technician", "manager", "administrator"]
    denied = evaluate_seat_limit(plan_key="business", invite_role="viewer", occupied_roles=occupied)
    assert denied.allowed is False
    assert denied.details["limit_key"] == "max_members"
    assert denied.details["limit"] == 5
    try:
        raise_plan_limit(denied)
    except ApiError as exc:
        assert exc.status_code == 409
        return
    raise AssertionError("expected PLAN_LIMIT_REACHED on invite over cap")


def test_business_extra_seats_raise_cap():
    occupied = ["owner", "sales", "technician", "manager", "administrator"]
    # 5 included + 2 extras → cap 7; adding 6th member OK
    ok = evaluate_seat_limit(
        plan_key="business",
        invite_role="viewer",
        occupied_roles=occupied,
        extra_seats=2,
    )
    assert ok.allowed is True
    full = evaluate_seat_limit(
        plan_key="business",
        invite_role="viewer",
        occupied_roles=occupied + ["viewer", "sales"],
        extra_seats=2,
    )
    assert full.allowed is False
    assert full.details["limit"] == 7
    assert full.details["extra_seats"] == 2
    try:
        raise_plan_limit(full)
    except ApiError as exc:
        assert exc.status_code == 409
        return
    raise AssertionError("expected 409 when over included+extras")


def test_pro_extra_seats_and_free_ignores_extras():
    occupied_pro = ["owner", "sales"]
    denied = evaluate_seat_limit(plan_key="pro", invite_role="viewer", occupied_roles=occupied_pro)
    assert denied.allowed is False
    assert denied.details["limit"] == 2
    ok = evaluate_seat_limit(
        plan_key="pro", invite_role="viewer", occupied_roles=occupied_pro, extra_seats=1
    )
    assert ok.allowed is True
    # Free hard-cap stays 1 even if extra_seats is set on row
    free = evaluate_seat_limit(
        plan_key="free", invite_role="viewer", occupied_roles=["owner"], extra_seats=99
    )
    assert free.allowed is False
    assert free.details["limit"] == 1


def test_seat_meters_read_catalog_not_hardcoded():
    load_catalog.cache_clear()
    meters = {row["key"]: row for row in seat_meters(plan_key="free", occupied_roles=["owner"])}
    assert meters["seats_operator"]["current"] == 1
    assert meters["seats_operator"]["limit"] == 1
    assert meters["seats_operator"]["at_limit"] is True
    # Free: field.technicians capability unavailable -> NOT unlimited
    assert meters["seats_field"]["limit"] == 0
    assert meters["seats_field"]["unlimited"] is False
    assert meters["seats_field"]["capability_unavailable"] is True
    assert meters["seats_field"]["at_limit"] is True
    assert meters["seats_field"]["remaining"] == 0
    assert meters["max_members"]["current"] == 1
    assert meters["max_members"]["limit"] == 1
    assert meters["max_members"]["remaining"] == 0
    assert meters["max_members"]["at_limit"] is True

    storage = storage_meter(plan_key="free", used_bytes=0)
    assert storage["key"] == "storage_gb"
    assert storage["unlimited"] is False
    assert storage["limit"] == 1 * (1024**3)

    combined = {
        row["key"]: row
        for row in workspace_meters(plan_key="free", occupied_roles=["owner"], used_bytes=1024)
    }
    assert combined["quota_quotes"]["current"] == 0
    assert combined["quota_quotes"]["limit"] == 10


def test_seat_meters_respect_extra_seats_and_capabilities():
    # Pro with 3 extra seats: included=2, total=5, field technicians still unavailable
    pro = {
        row["key"]: row
        for row in seat_meters(plan_key="pro", occupied_roles=["owner", "sales"], extra_seats=3)
    }
    assert pro["max_members"]["included_limit"] == 2
    assert pro["max_members"]["extra_seats"] == 3
    assert pro["max_members"]["limit"] == 5
    assert pro["max_members"]["remaining"] == 3
    assert pro["max_members"]["at_limit"] is False
    assert pro["seats_operator"]["limit"] == 5
    assert pro["seats_field"]["unlimited"] is False
    assert pro["seats_field"]["capability_unavailable"] is True

    # Business with 2 extra seats: cap=7 shared across office and field
    biz = {
        row["key"]: row
        for row in seat_meters(
            plan_key="business",
            occupied_roles=["owner", "technician", "sales"],
            extra_seats=2,
        )
    }
    assert biz["max_members"]["limit"] == 7
    assert biz["max_members"]["remaining"] == 4
    assert biz["seats_field"]["capability_enabled"] is True
    assert biz["seats_field"]["unlimited"] is False
    assert biz["seats_field"]["limit"] == 7
    assert biz["seats_field"]["remaining"] == 4

    # Free ignores extra seats even if set
    free = {
        row["key"]: row
        for row in seat_meters(plan_key="free", occupied_roles=["owner"], extra_seats=10)
    }
    assert free["max_members"]["limit"] == 1
    assert free["max_members"]["extra_seats"] == 0

    # Enterprise is truly unlimited
    ent = {
        row["key"]: row
        for row in seat_meters(plan_key="enterprise", occupied_roles=["owner", "technician"])
    }
    assert ent["max_members"]["unlimited"] is True
    assert ent["seats_operator"]["unlimited"] is True
    assert ent["seats_field"]["unlimited"] is True
    assert ent["seats_field"]["capability_enabled"] is True


def test_pro_storage_and_unlimited_quotes():
    meters = {
        row["key"]: row
        for row in workspace_meters(plan_key="pro", occupied_roles=["owner"], used_bytes=0, quotes_count=200)
    }
    assert meters["quota_quotes"]["unlimited"] is True
    assert meters["quota_quotes"]["at_limit"] is False
    assert meters["storage_gb"]["limit"] == 10 * (1024**3)


def test_free_quotes_at_monthly_cap():
    meters = {
        row["key"]: row
        for row in workspace_meters(
            plan_key="solo", occupied_roles=["owner"], used_bytes=0, quotes_count=10, customers_count=30
        )
    }
    assert meters["quota_quotes"]["at_limit"] is True
    assert meters["quota_clients"]["at_limit"] is True
