"""Phase 0 Group E & F tests: server-persisted onboarding draft, idempotent workspace creation,
workspace onboarding metadata/completion, and legacy backfill safety."""

from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app


def _live_settings():
    get_settings.cache_clear()
    try:
        s = get_settings()
    except Exception:
        pytest.skip("SUPABASE_URL / SUPABASE_ANON_KEY not configured")
    if urlparse(s.supabase_url).hostname not in {"127.0.0.1", "localhost"}:
        pytest.skip("Live onboarding tests run against local Supabase only")
    if not s.supabase_service_role_key or str(s.supabase_service_role_key).startswith("test-"):
        pytest.skip("local service role key required")
    return s


def _svc_headers(s) -> dict[str, str]:
    key = s.supabase_service_role_key
    return {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def _signup_user(s, prefix: str) -> tuple[str, str, str]:
    email = f"ss.p0.{prefix}.{uuid.uuid4().hex[:10]}@sitesecure.test"
    password = "Test-Pass-2026!"
    with httpx.Client(timeout=30) as client:
        created = client.post(
            f"{s.supabase_url}/auth/v1/admin/users",
            headers=_svc_headers(s),
            json={"email": email, "password": password, "email_confirm": True},
        )
        assert created.status_code in {200, 201}, created.text
        tok = client.post(
            f"{s.supabase_url}/auth/v1/token?grant_type=password",
            headers={"apikey": s.supabase_anon_key, "Content-Type": "application/json"},
            json={"email": email, "password": password},
        )
        assert tok.status_code == 200, tok.text
        data = tok.json()
        return data["user"]["id"], email, data["access_token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.live
def test_onboarding_draft_persists_across_steps_and_isolates_users():
    s = _live_settings()
    _u1_id, _u1_email, u1_tok = _signup_user(s, "draft1")
    _u2_id, _u2_email, u2_tok = _signup_user(s, "draft2")
    api = TestClient(app)

    # Step 1: profile + intended Pro plan
    r1 = api.patch(
        "/api/v1/me/onboarding-draft",
        headers=_auth(u1_tok),
        json={
            "step": "workspace",
            "full_name": "ישראל ישראלי",
            "intended_plan_key": "pro",
            "intended_extra_seats": 2,
        },
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()["onboarding_draft"]
    assert d1["step"] == "workspace"
    assert d1["full_name"] == "ישראל ישראלי"
    assert d1["intended_plan_key"] == "pro"
    assert d1["intended_extra_seats"] == 2
    assert d1.get("updated_at")

    # Step 2 + Back: going back preserves earlier fields cleanly
    r2 = api.patch(
        "/api/v1/me/onboarding-draft",
        headers=_auth(u1_tok),
        json={
            "step": "profile",
            "workspace_name": "שומר סף אבטחה",
            "business_type": "security_installer",
            "specialties": ["cctv", "access_control"],
        },
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()["onboarding_draft"]
    assert d2["step"] == "profile"
    assert d2["full_name"] == "ישראל ישראלי"
    assert d2["workspace_name"] == "שומר סף אבטחה"
    assert d2["intended_plan_key"] == "pro"
    assert d2["specialties"] == ["cctv", "access_control"]

    # Session hydration returns onboarding_draft for user 1
    sess1 = api.get("/api/v1/auth/session", headers=_auth(u1_tok))
    assert sess1.status_code == 200, sess1.text
    assert sess1.json()["profile"]["onboarding_draft"]["workspace_name"] == "שומר סף אבטחה"

    # Cross-user isolation: user 2 cannot see user 1's draft
    sess2 = api.get("/api/v1/auth/session", headers=_auth(u2_tok))
    assert sess2.status_code == 200
    assert sess2.json()["profile"]["onboarding_draft"] == {}

    draft2 = api.get("/api/v1/me/onboarding-draft", headers=_auth(u2_tok))
    assert draft2.status_code == 200
    assert draft2.json()["onboarding_draft"] == {}

    # Validation rejects bogus plan or business type
    bad_plan = api.patch(
        "/api/v1/me/onboarding-draft",
        headers=_auth(u1_tok),
        json={"intended_plan_key": "vip_hack"},
    )
    assert bad_plan.status_code == 400

    bad_type = api.patch(
        "/api/v1/me/onboarding-draft",
        headers=_auth(u1_tok),
        json={"business_type": "invalid_type"},
    )
    assert bad_type.status_code == 400


@pytest.mark.live
def test_idempotent_workspace_creation_double_click_retry_and_incomplete_reuse():
    s = _live_settings()
    user_id, _email, token = _signup_user(s, "idem")
    api = TestClient(app)

    # Invalid short Idempotency-Key fails validation
    bad_idem = api.post(
        "/api/v1/workspaces",
        headers={**_auth(token), "Idempotency-Key": "short"},
        json={"name": "Bad Idem", "onboarding": True},
    )
    assert bad_idem.status_code == 400

    idem_key = f"onboard-{uuid.uuid4().hex}"
    payload = {
        "name": "מגן מערכות בע״מ",
        "business_type": "security_installer",
        "onboarding": True,
        "intended_plan_key": "pro",
        "intended_extra_seats": 1,
    }

    # Simulate simultaneous double-click with identical Idempotency-Key
    def _create():
        return api.post(
            "/api/v1/workspaces",
            headers={**_auth(token), "Idempotency-Key": idem_key},
            json=payload,
        )

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda _: _create(), range(3)))

    for res in results:
        assert res.status_code == 200, res.text
    ids = {res.json()["id"] for res in results}
    assert len(ids) == 1, f"Expected single idempotent workspace, got {ids}"
    ws_id = next(iter(ids))

    first = results[0].json()
    assert first["onboarding_completed"] is False
    assert first["onboarding_completed_at"] is None
    assert first["onboarding_metadata"].get("intended_plan_key") == "pro"

    # Server stays authority: self-serve subscription MUST remain free!
    with httpx.Client(timeout=30) as client:
        sub_res = client.get(
            f"{s.supabase_url}/rest/v1/subscriptions?workspace_id=eq.{ws_id}&select=plan_key,status",
            headers=_svc_headers(s),
        )
        assert sub_res.status_code == 200
        assert sub_res.json()[0]["plan_key"] == "free"

    # Retry / Back navigation with a NEW idempotency key while workspace is still incomplete
    # MUST resume/reuse the incomplete workspace rather than creating a duplicate!
    retry_res = api.post(
        "/api/v1/workspaces",
        headers={**_auth(token), "Idempotency-Key": f"retry-{uuid.uuid4().hex}"},
        json={
            "name": "מגן מערכות - מעודכן",
            "business_type": "integrator",
            "onboarding": True,
            "intended_plan_key": "business",
        },
    )
    assert retry_res.status_code == 200, retry_res.text
    assert retry_res.json()["id"] == ws_id
    assert retry_res.json()["name"] == "מגן מערכות - מעודכן"
    assert retry_res.json()["business_type"] == "integrator"

    # Verify DB only has 1 workspace membership for this owner
    sess = api.get("/api/v1/auth/session", headers=_auth(token))
    assert sess.status_code == 200
    assert len(sess.json()["memberships"]) == 1
    assert sess.json()["memberships"][0]["onboarding_completed"] is False


@pytest.mark.live
def test_workspace_onboarding_persistence_completion_security_and_legacy_backfill():
    s = _live_settings()
    _owner_id, _owner_email, owner_tok = _signup_user(s, "comp")
    _other_id, _other_email, other_tok = _signup_user(s, "other")
    api = TestClient(app)

    # Create incomplete workspace without business_type first to verify server validation on /complete
    ws = api.post(
        "/api/v1/workspaces",
        headers={**_auth(owner_tok), "Idempotency-Key": f"comp-{uuid.uuid4().hex}"},
        json={"name": "עסק בהקמה", "onboarding": True},
    )
    assert ws.status_code == 200, ws.text
    ws_id = ws.json()["id"]
    assert ws.json()["onboarding_completed"] is False

    # Direct PostgREST client tampering of onboarding_completed_at must be blocked by DB trigger
    with httpx.Client(timeout=30) as client:
        tamper = client.patch(
            f"{s.supabase_url}/rest/v1/workspaces?id=eq.{ws_id}",
            headers={
                "apikey": s.supabase_anon_key,
                "Authorization": f"Bearer {owner_tok}",
                "Content-Type": "application/json",
            },
            json={"onboarding_completed_at": "2026-01-01T00:00:00Z"},
        )
        assert tamper.status_code in {400, 401, 403}, tamper.text

    # Non-member cannot patch or complete onboarding (anti-enumeration 404 or 403)
    forbidden = api.patch(
        f"/api/v1/workspaces/{ws_id}/onboarding",
        headers=_auth(other_tok),
        json={"step": "payment_terms"},
    )
    assert forbidden.status_code in {403, 404}

    # Validation refuses completion without business_type
    incomplete_complete = api.post(
        f"/api/v1/workspaces/{ws_id}/onboarding/complete",
        headers=_auth(owner_tok),
    )
    assert incomplete_complete.status_code == 400
    assert incomplete_complete.json()["error"]["code"] == "VALIDATION_ERROR"

    # Save progress across steps + Back + Skip
    p1 = api.patch(
        f"/api/v1/workspaces/{ws_id}/onboarding",
        headers=_auth(owner_tok),
        json={
            "step": "payment_terms",
            "business_type": "security_company",
            "vat_percent": 18,
            "timezone": "Asia/Jerusalem",
            "specialties": ["cctv", "alarm"],
        },
    )
    assert p1.status_code == 200, p1.text
    assert p1.json()["onboarding_completed"] is False
    assert p1.json()["onboarding_metadata"]["step"] == "payment_terms"
    assert p1.json()["onboarding_metadata"]["specialties"] == ["cctv", "alarm"]

    p2 = api.patch(
        f"/api/v1/workspaces/{ws_id}/onboarding",
        headers=_auth(owner_tok),
        json={"step": "first_customer", "skipped_steps": ["catalog"]},
    )
    assert p2.status_code == 200
    assert p2.json()["onboarding_metadata"]["skipped_steps"] == ["catalog"]
    assert p2.json()["onboarding_metadata"]["specialties"] == ["cctv", "alarm"]

    # Complete onboarding cleanly
    done = api.post(
        f"/api/v1/workspaces/{ws_id}/onboarding/complete",
        headers=_auth(owner_tok),
    )
    assert done.status_code == 200, done.text
    assert done.json()["onboarding_completed"] is True
    assert done.json()["onboarding_completed_at"] is not None

    # Idempotent second /complete preserves timestamp
    done2 = api.post(
        f"/api/v1/workspaces/{ws_id}/onboarding/complete",
        headers=_auth(owner_tok),
    )
    assert done2.status_code == 200
    assert done2.json()["onboarding_completed_at"] == done.json()["onboarding_completed_at"]

    # Session reflects completed onboarding and empty profile draft
    sess = api.get("/api/v1/auth/session", headers=_auth(owner_tok))
    assert sess.status_code == 200
    assert sess.json()["memberships"][0]["onboarding_completed"] is True
    assert sess.json()["profile"]["onboarding_draft"] == {}

    # Legacy API caller (onboarding=False default) stays immediately completed
    legacy_ws = api.post(
        "/api/v1/workspaces",
        headers=_auth(owner_tok),
        json={"name": f"Legacy Caller {uuid.uuid4().hex[:6]}"},
    )
    assert legacy_ws.status_code == 200, legacy_ws.text
    assert legacy_ws.json()["onboarding_completed"] is True

    # Audit event was recorded for onboarding completion
    with httpx.Client(timeout=30) as client:
        aud = client.get(
            f"{s.supabase_url}/rest/v1/audit_logs?workspace_id=eq.{ws_id}&action=eq.workspace.onboarding_complete&select=id,action",
            headers=_svc_headers(s),
        )
        assert aud.status_code == 200
        assert len(aud.json()) >= 1
