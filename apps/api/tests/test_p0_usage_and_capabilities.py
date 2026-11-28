"""P0 Group B: Usage metering parity (monthly quotes, extra seats, field.technicians) & dynamic capability errors."""

from __future__ import annotations

from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.authz.capabilities import evaluate_capability, required_plan_for_capability
from app.authz.types import AuthzContext
from app.authz.usage import Occupancy, SeatOccupant, quotes_quota_since_iso
from app.deps import current_user, load_authz_context, user_client
from app.main import app


def _ctx(plan_key: str, *, extra_seats: int = 0) -> AuthzContext:
    return AuthzContext(
        workspace_id="11111111-1111-1111-1111-111111111111",
        user_id="u1",
        role_key="owner",
        workspace_status="active",
        subscription_status="active",
        plan_key=plan_key,
        extra_seats=extra_seats,
        features=frozenset({"core", "quotes", "team", "settings"}),
        grants=frozenset({"*"}),
    )


def test_required_plan_for_capability_is_catalog_driven():
    assert required_plan_for_capability("quotes.alternatives") == "pro"
    assert required_plan_for_capability("branding.custom_handover") == "pro"
    assert required_plan_for_capability("field.technicians") == "business"
    assert required_plan_for_capability("quotes.profitability") == "business"

    d_free = evaluate_capability(_ctx("free"), "quotes.alternatives")
    assert d_free.allowed is False
    assert d_free.details["required_plan"] == "pro"
    assert d_free.details["required_plan_hint"] == "pro"

    d_pro = evaluate_capability(_ctx("pro"), "field.technicians")
    assert d_pro.allowed is False
    assert d_pro.details["required_plan"] == "business"
    assert d_pro.details["required_plan_hint"] == "business"


def test_usage_endpoint_uses_monthly_quotes_and_extra_seats(monkeypatch):
    captured_since: list[str | None] = []

    monkeypatch.setattr(
        "app.routers.team.load_authz_context",
        lambda *_a, **_k: _ctx("free"),
    )
    monkeypatch.setattr(
        "app.routers.team.fetch_occupancy",
        lambda *_a, **_k: Occupancy(
            occupants=(SeatOccupant("member", "owner", "o@x.com", "Owner", "active"),),
            active_members=1,
            pending_invites=0,
        ),
    )
    monkeypatch.setattr("app.routers.team.fetch_storage_used_bytes", lambda *_a, **_k: 512)

    def _quotes(_client, _ws, *, since_iso=None):
        captured_since.append(since_iso)
        return 7

    monkeypatch.setattr("app.routers.team.fetch_quotes_count", _quotes)
    monkeypatch.setattr("app.routers.team.fetch_customers_count", lambda *_a, **_k: 4)
    monkeypatch.setattr("app.routers.team.fetch_quotes_detail_he", lambda *_a, **_k: None)
    monkeypatch.setattr("app.routers.team.fetch_customers_detail_he", lambda *_a, **_k: None)

    app.dependency_overrides[current_user] = lambda: {"id": "u1", "email": "o@x.com"}
    app.dependency_overrides[user_client] = lambda: MagicMock()
    api = TestClient(app)
    try:
        res = api.get(
            "/api/v1/workspaces/11111111-1111-1111-1111-111111111111/usage",
            headers={"Authorization": "Bearer t"},
        )
        assert res.status_code == 200, res.text
        assert captured_since == [quotes_quota_since_iso()]
        body = res.json()
        meters = {m["key"]: m for m in body["meters"]}
        assert meters["quota_quotes"]["current"] == 7
        assert meters["quota_quotes"]["limit"] == 10
        assert meters["quota_quotes"]["remaining"] == 3
        assert meters["seats_field"]["unlimited"] is False
        assert meters["seats_field"]["capability_unavailable"] is True
        assert meters["seats_field"]["at_limit"] is True

        # Now switch to Pro + 3 extra seats -> total 5 members allowed, 0 monthly quote filter
        monkeypatch.setattr(
            "app.routers.team.load_authz_context",
            lambda *_a, **_k: _ctx("pro", extra_seats=3),
        )
        captured_since.clear()
        res_pro = api.get(
            "/api/v1/workspaces/11111111-1111-1111-1111-111111111111/usage",
            headers={"Authorization": "Bearer t"},
        )
        assert res_pro.status_code == 200, res_pro.text
        assert captured_since == [None]
        pro_body = res_pro.json()
        assert pro_body["extra_seats"] == 3
        assert pro_body["included_members"] == 2
        assert pro_body["max_members"] == 5
        assert pro_body["remaining_seats"] == 4
        pro_meters = {m["key"]: m for m in pro_body["meters"]}
        assert pro_meters["max_members"]["limit"] == 5
        assert pro_meters["max_members"]["extra_seats"] == 3
        assert pro_meters["seats_operator"]["limit"] == 5
        assert pro_meters["seats_field"]["capability_unavailable"] is True
    finally:
        app.dependency_overrides.clear()


def test_patch_member_viewer_to_technician_blocked_on_pro(monkeypatch):
    ws_id = "11111111-1111-1111-1111-111111111111"
    member_id = "22222222-2222-2222-2222-222222222222"
    monkeypatch.setattr("app.routers.team.load_authz_context", lambda *_a, **_k: _ctx("pro"))
    monkeypatch.setattr(
        "app.routers.team.fetch_occupancy",
        lambda *_a, **_k: Occupancy(
            occupants=(
                SeatOccupant("member", "owner", "o@x.com", "Owner", "active"),
                SeatOccupant("member", "viewer", "v@x.com", "Viewer", "active"),
            ),
            active_members=2,
            pending_invites=0,
        ),
    )
    monkeypatch.setattr(
        "app.workspace_rbac.find_workspace_role",
        lambda *_a, **_k: {"key": "technician", "base_role_key": "technician"},
    )
    monkeypatch.setattr("app.routers.team.write_audit", lambda *a, **k: None)

    class _Res:
        def __init__(self, status_code: int, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = ""

        def json(self):
            return self._payload

    client = MagicMock()
    client.get.return_value = _Res(
        200,
        [
            {
                "id": member_id,
                "user_id": "u2",
                "role_key": "viewer",
                "status": "active",
                "created_at": "2026-01-01T00:00:00Z",
                "profiles": {"full_name": "Viewer", "email": "v@x.com"},
            }
        ],
    )
    app.dependency_overrides[current_user] = lambda: {"id": "u1", "email": "o@x.com"}
    app.dependency_overrides[user_client] = lambda: client
    api = TestClient(app)
    try:
        res = api.patch(
            f"/api/v1/workspaces/{ws_id}/members/{member_id}",
            headers={"Authorization": "Bearer t"},
            json={"role_key": "technician"},
        )
        assert res.status_code == 409, res.text
        err = res.json()["error"]
        assert err["code"] == "PLAN_LIMIT_REACHED"
        assert err["details"]["capability"] == "field.technicians"
    finally:
        app.dependency_overrides.clear()
