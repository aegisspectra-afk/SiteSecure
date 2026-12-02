"""LOCAL-only probe: smart onboarding create → branding → complete → session route.

Does not delete users/workspaces. Prints PASS/FAIL lines for the audit report.
"""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "apps" / "api" / ".env")
load_dotenv(ROOT / ".env.c5.local")

from app.config import get_settings  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def main() -> int:
    get_settings.cache_clear()
    s = get_settings()
    host = urlparse(s.supabase_url).hostname
    if host not in {"127.0.0.1", "localhost"}:
        print("FAIL: not local supabase", s.supabase_url)
        return 2

    svc = {
        "apikey": s.supabase_service_role_key,
        "Authorization": f"Bearer {s.supabase_service_role_key}",
        "Content-Type": "application/json",
    }
    email = f"ss.onboard.audit.{uuid.uuid4().hex[:10]}@sitesecure.test"
    password = "Test-Pass-2026!"
    results: list[tuple[str, bool, str]] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        results.append((name, ok, detail))
        print(("PASS" if ok else "FAIL"), name, detail)

    with httpx.Client(timeout=45) as client:
        created = client.post(
            f"{s.supabase_url}/auth/v1/admin/users",
            headers=svc,
            json={"email": email, "password": password, "email_confirm": True},
        )
        check("signup_admin_user", created.status_code in {200, 201}, str(created.status_code))
        tok = client.post(
            f"{s.supabase_url}/auth/v1/token?grant_type=password",
            headers={"apikey": s.supabase_anon_key, "Content-Type": "application/json"},
            json={"email": email, "password": password},
        )
        check("password_grant", tok.status_code == 200, str(tok.status_code))
        if tok.status_code != 200:
            return 1
        access = tok.json()["access_token"]
        user_id = tok.json()["user"]["id"]

    api = TestClient(app)
    auth = {"Authorization": f"Bearer {access}"}

    draft = api.patch(
        "/api/v1/me/onboarding-draft",
        headers=auth,
        json={
            "step": "workspace",
            "full_name": "בדיקת הרשמה",
            "workspace_name": "עסק ביקורת הרשמה",
            "business_type": "security_installer",
            "specialties": ["cctv"],
            "team_size": "1",
            "catalog_choice": "without_catalog",
            "intended_plan_key": "free",
        },
    )
    check("draft_step1_2", draft.status_code == 200, draft.text[:200])

    sess0 = api.get("/api/v1/auth/session", headers=auth)
    check("session_before_ws", sess0.status_code == 200 and not sess0.json().get("has_workspace"), "")

    idem = f"onboard-audit-{uuid.uuid4().hex}"
    create = api.post(
        "/api/v1/workspaces",
        headers={**auth, "Idempotency-Key": idem},
        json={
            "name": "עסק ביקורת הרשמה",
            "business_type": "security_installer",
            "onboarding": True,
            "intended_plan_key": "free",
            "seed_starter_catalog": False,
            "onboarding_metadata": {
                "step": "first_quote",
                "catalog_choice": "without_catalog",
                "team_size": "1",
                "specialties": ["cctv"],
                "preferences": {
                    "accent_color": "#0b6bcb",
                    "show_vat": True,
                    "work_focus": "both",
                    "ui_step": "completed",
                },
            },
        },
    )
    check("create_workspace", create.status_code == 200, create.text[:240])
    if create.status_code != 200:
        return 1
    ws = create.json()
    ws_id = ws["id"]
    check("create_incomplete", ws.get("onboarding_completed") is False, json.dumps({"id": ws_id}))

    # Formerly-bad branding types that caused PATCH 400
    for reg_type, expected in [
        ("exempt_dealer", True),
        ("authorized_dealer", True),
        ("company_number", True),
        ("other", True),
        ("id_or_dealer", False),  # legacy bad mapping — must still 400
        ("partnership", False),
    ]:
        branding = {
            "companyName": "עסק ביקורת הרשמה",
            "businessNumber": "123456789",
            "businessNumberType": reg_type,
            "brandAccent": "#0b6bcb",
            "website": "https://example.co.il",
        }
        patch = api.patch(
            f"/api/v1/workspaces/{ws_id}/settings",
            headers=auth,
            json={"branding": branding, "quotes": {"show_vat": True}},
        )
        ok = (patch.status_code == 200) if expected else (patch.status_code == 400)
        check(f"branding_type_{reg_type}", ok, f"status={patch.status_code}")

    # Valid branding with website normalization path
    good_brand = api.patch(
        f"/api/v1/workspaces/{ws_id}/settings",
        headers=auth,
        json={
            "branding": {
                "companyName": "עסק ביקורת הרשמה",
                "businessNumber": "514123456",
                "businessNumberType": "exempt_dealer",
                "brandAccent": "#047857",
                "website": "https://audit.example.co.il",
                "email": "office@audit.example.co.il",
            },
            "quotes": {"show_vat": True},
        },
    )
    check("branding_valid_exempt", good_brand.status_code == 200, good_brand.text[:200])

    patch_ws = api.patch(
        f"/api/v1/workspaces/{ws_id}",
        headers=auth,
        json={"timezone": "Asia/Jerusalem", "vat_percent": 18, "business_type": "security_installer"},
    )
    check("patch_vat_tz", patch_ws.status_code == 200, patch_ws.text[:160])

    complete = api.post(
        f"/api/v1/workspaces/{ws_id}/onboarding/complete",
        headers=auth,
        json={
            "name": "עסק ביקורת הרשמה",
            "business_type": "security_installer",
            "vat_percent": 18,
            "timezone": "Asia/Jerusalem",
            "specialties": ["cctv"],
            "team_size": "1",
            "skipped_steps": ["first_customer", "first_quote"],
            "preferences": {
                "accent_color": "#047857",
                "show_vat": True,
                "work_focus": "both",
                "ui_step": "completed",
                "catalog_choice": "without_catalog",
            },
        },
    )
    check("complete_onboarding", complete.status_code == 200, complete.text[:240])
    if complete.status_code == 200:
        body = complete.json()
        check(
            "complete_flags",
            body.get("onboarding_completed") is True and bool(body.get("onboarding_completed_at")),
            json.dumps(
                {
                    "onboarding_completed": body.get("onboarding_completed"),
                    "at": body.get("onboarding_completed_at"),
                }
            ),
        )

    sess1 = api.get("/api/v1/auth/session", headers=auth)
    check("session_after_complete", sess1.status_code == 200, "")
    if sess1.status_code == 200:
        sj = sess1.json()
        m = (sj.get("memberships") or [None])[0] or {}
        check("has_workspace", sj.get("has_workspace") is True, "")
        check(
            "membership_completed_false_guard",
            m.get("onboarding_completed") is not False,
            json.dumps({"onboarding_completed": m.get("onboarding_completed"), "role": m.get("role_key")}),
        )
        draft_after = (sj.get("profile") or {}).get("onboarding_draft") or {}
        check("draft_cleared", draft_after == {} or not draft_after.get("step"), json.dumps(draft_after)[:200])

    # Idempotent incomplete reuse should not create a second workspace after completion —
    # post-complete create with onboarding:true should fail or return existing completed ws.
    retry = api.post(
        "/api/v1/workspaces",
        headers={**auth, "Idempotency-Key": f"retry-{uuid.uuid4().hex}"},
        json={
            "name": "עסק כפול",
            "business_type": "integrator",
            "onboarding": True,
            "intended_plan_key": "free",
        },
    )
    # Accept: same workspace id, or explicit conflict/business rule — never a second incomplete WS for this owner.
    if retry.status_code == 200:
        check("no_duplicate_workspace", retry.json().get("id") == ws_id, retry.json().get("id", ""))
    else:
        check(
            "no_duplicate_workspace",
            retry.status_code in {400, 409, 422},
            f"status={retry.status_code} {retry.text[:160]}",
        )

    # Catalog path smoke: second user with starter catalog
    email2 = f"ss.onboard.cat.{uuid.uuid4().hex[:10]}@sitesecure.test"
    with httpx.Client(timeout=45) as client:
        client.post(
            f"{s.supabase_url}/auth/v1/admin/users",
            headers=svc,
            json={"email": email2, "password": password, "email_confirm": True},
        )
        tok2 = client.post(
            f"{s.supabase_url}/auth/v1/token?grant_type=password",
            headers={"apikey": s.supabase_anon_key, "Content-Type": "application/json"},
            json={"email": email2, "password": password},
        )
        access2 = tok2.json()["access_token"]
    auth2 = {"Authorization": f"Bearer {access2}"}
    create2 = api.post(
        "/api/v1/workspaces",
        headers={**auth2, "Idempotency-Key": f"cat-{uuid.uuid4().hex}"},
        json={
            "name": "עסק עם קטלוג",
            "business_type": "security_installer",
            "onboarding": True,
            "seed_starter_catalog": True,
        },
    )
    check("create_with_catalog", create2.status_code == 200, create2.text[:200])
    if create2.status_code == 200:
        ws2 = create2.json()["id"]
        api.patch(
            f"/api/v1/workspaces/{ws2}",
            headers=auth2,
            json={"timezone": "Asia/Jerusalem", "vat_percent": 18},
        )
        c2 = api.post(
            f"/api/v1/workspaces/{ws2}/onboarding/complete",
            headers=auth2,
            json={
                "name": "עסק עם קטלוג",
                "business_type": "security_installer",
                "vat_percent": 18,
                "timezone": "Asia/Jerusalem",
                "skipped_steps": ["first_customer", "first_quote"],
            },
        )
        check("complete_with_catalog", c2.status_code == 200, c2.text[:200])

    failed = [r for r in results if not r[1]]
    print("---")
    print(f"user={email} user_id={user_id} workspace={ws_id}")
    print(f"summary {len(results) - len(failed)}/{len(results)} passed")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
