"""P0 Group A: Canonical catalog.json vs Public Pricing API vs DB entitlements parity."""

from __future__ import annotations

import json
import os
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.authz.catalog import load_catalog
from app.main import app
from app.public_pricing import build_public_pricing_payload

REPO_ROOT = Path(__file__).resolve().parents[3]
CATALOG_PATH = REPO_ROOT / "packages" / "authz" / "catalog.json"

client = TestClient(app)


def _raw_catalog() -> dict:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def test_public_pricing_api_matches_catalog_exactly():
    raw = _raw_catalog()
    res = client.get("/api/v1/public/pricing")
    assert res.status_code == 200
    payload = res.json()
    assert payload == build_public_pricing_payload()

    raw_billing = raw["billing_public"]
    assert payload["billing"]["currency"] == raw_billing["currency"]
    assert payload["billing"]["vat_note_he"] == raw_billing["vat_note_he"]
    assert payload["billing"]["pro_launch_active"] is bool(raw_billing["pro_launch_active"])
    assert payload["billing"]["extra_seat_tiers"] == raw_billing["extra_seat_tiers"]
    assert payload["billing"]["annual_bonus_months"] == 0

    plans_by_key = {p["key"]: p for p in payload["plans"]}
    assert list(plans_by_key) == ["free", "pro", "business", "enterprise"]
    for raw_plan in raw["plans"]:
        key = raw_plan["key"]
        api_plan = plans_by_key[key]
        assert api_plan["label_he"] == raw_plan["label_he"]
        assert api_plan["limits"] == raw_plan["limits"]
        assert api_plan["capabilities"] == raw_plan.get("capabilities", {})
        assert api_plan["commercial"] == raw_plan.get("commercial", {})
        assert "annual_monthly_ils_before_vat" not in api_plan

    assert plans_by_key["free"]["display_monthly_ils_before_vat"] == 0
    assert plans_by_key["free"]["regular_monthly_ils_before_vat"] == 0
    assert plans_by_key["free"]["allows_extra_seats"] is False

    assert plans_by_key["pro"]["display_monthly_ils_before_vat"] == 99
    assert plans_by_key["pro"]["regular_monthly_ils_before_vat"] == 129
    assert plans_by_key["pro"]["allows_extra_seats"] is True

    assert plans_by_key["business"]["display_monthly_ils_before_vat"] == 349
    assert plans_by_key["business"]["regular_monthly_ils_before_vat"] == 349
    assert plans_by_key["business"]["allows_extra_seats"] is True

    assert plans_by_key["enterprise"]["display_monthly_ils_before_vat"] is None
    assert plans_by_key["enterprise"]["regular_monthly_ils_before_vat"] is None
    assert plans_by_key["enterprise"]["allows_extra_seats"] is False


def test_pro_features_in_catalog_exclude_business_modules():
    catalog = load_catalog()
    pro_features = set(catalog["_plan_features"]["pro"])
    assert pro_features == {
        "core",
        "crm",
        "sales",
        "catalog",
        "quotes",
        "projects",
        "service",
        "settings",
        "team",
        "audit",
    }
    for business_only in ("fleet", "ssp", "workforce", "inventory", "finance", "reports", "automation", "api"):
        assert business_only not in pro_features


@pytest.mark.live
def test_live_db_plan_features_limits_and_capabilities_match_catalog():
    url = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not url or not key or key.startswith("test-"):
        pytest.skip("SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required")

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }
    raw = _raw_catalog()

    # 1) plan_features parity for all 4 plans
    pf_res = httpx.get(
        f"{url}/rest/v1/plan_features",
        headers=headers,
        params={"select": "plan_key,feature_key", "limit": "500"},
        timeout=30,
    )
    assert pf_res.status_code == 200, pf_res.text
    db_features: dict[str, set[str]] = {}
    for row in pf_res.json():
        db_features.setdefault(row["plan_key"], set()).add(row["feature_key"])

    for plan in raw["plans"]:
        pkey = plan["key"]
        assert db_features.get(pkey, set()) == set(plan["features"]), f"plan_features drift on {pkey}"

    # 2) plan_limits parity for all 4 plans
    pl_res = httpx.get(
        f"{url}/rest/v1/plan_limits",
        headers=headers,
        params={"select": "plan_key,limit_key,limit_value", "limit": "500"},
        timeout=30,
    )
    assert pl_res.status_code == 200, pl_res.text
    db_limits: dict[str, dict[str, int]] = {}
    for row in pl_res.json():
        db_limits.setdefault(row["plan_key"], {})[row["limit_key"]] = int(row["limit_value"])

    for plan in raw["plans"]:
        pkey = plan["key"]
        for lkey, want in plan["limits"].items():
            assert db_limits.get(pkey, {}).get(lkey) == int(want), f"plan_limits drift {pkey}.{lkey}"

    # 3) plan_capabilities parity on C1 §8 capabilities + Pro workforce off
    # Fetch per plan because PostgREST max-rows defaults to 100 (4 × 26 = 104 rows).
    db_caps: dict[str, dict[str, bool]] = {}
    for plan in raw["plans"]:
        pkey = plan["key"]
        pc_res = httpx.get(
            f"{url}/rest/v1/plan_capabilities",
            headers=headers,
            params={"select": "plan_key,capability_key,enabled", "plan_key": f"eq.{pkey}", "limit": "500"},
            timeout=30,
        )
        assert pc_res.status_code == 200, pc_res.text
        db_caps[pkey] = {row["capability_key"]: bool(row["enabled"]) for row in pc_res.json()}

    for plan in raw["plans"]:
        pkey = plan["key"]
        for ckey, want in (plan.get("capabilities") or {}).items():
            assert db_caps.get(pkey, {}).get(ckey) is bool(want), f"plan_capabilities drift {pkey}.{ckey}"

    for wf_cap in ("workforce.enabled", "workforce.max_people", "workforce.scheduling", "workforce.certifications"):
        assert db_caps["pro"][wf_cap] is False
