"""Regression: completed onboarding must not create a second owner workspace."""

from __future__ import annotations

from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.deps import current_user, service_client, user_client
from app.errors import MESSAGES
from app.main import app


class _Res:
    def __init__(self, status_code: int, payload, text: str = ""):
        self.status_code = status_code
        self._payload = payload
        self.text = text

    def json(self):
        return self._payload


def test_onboarding_create_blocked_after_completed_owner_workspace(monkeypatch):
    ws_id = "ffffffff-ffff-ffff-ffff-ffffffffffff"
    completed = {
        "id": ws_id,
        "name": "עסק קיים",
        "status": "active",
        "onboarding_completed_at": "2026-12-01T10:00:00+00:00",
        "onboarding_metadata": {"catalog_choice": "without_catalog"},
    }

    monkeypatch.setattr(
        "app.routers.workspace_products.assert_solo_default_off_ready",
        lambda *_a, **_k: frozenset(),
    )
    rpc = MagicMock()

    def _get(table, params=None):
        if table == "workspace_memberships":
            return _Res(200, [{"workspace_id": ws_id, "workspaces": completed}])
        if table == "plans":
            return _Res(200, [{"key": "free"}])
        return _Res(200, [])

    svc = MagicMock()
    svc.get.side_effect = _get
    svc.rpc = rpc

    app.dependency_overrides[current_user] = lambda: {"id": "u1", "email": "a@b.com"}
    app.dependency_overrides[user_client] = lambda: MagicMock()
    app.dependency_overrides[service_client] = lambda: svc
    api = TestClient(app)
    try:
        res = api.post(
            "/api/v1/workspaces",
            headers={"Authorization": "Bearer t", "Idempotency-Key": "retry-abcdef12"},
            json={
                "name": "עסק כפול",
                "business_type": "integrator",
                "onboarding": True,
                "intended_plan_key": "free",
            },
        )
        assert res.status_code == 409, res.text
        err = res.json()["error"]
        assert err["code"] == "WORKSPACE_ONBOARDING_ALREADY_COMPLETE"
        assert err["message"] == MESSAGES["WORKSPACE_ONBOARDING_ALREADY_COMPLETE"]
        assert err["details"]["workspace_id"] == ws_id
        rpc.assert_not_called()
    finally:
        app.dependency_overrides.clear()
