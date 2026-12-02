"""Optional starter catalog onboarding — LOCAL Supabase only.

New workspaces seed SS-* starter products only when the owner opts in
(seed_starter_catalog / catalog_choice=with_catalog). Existing workspace
products are never deleted by this suite.
"""

from __future__ import annotations

import uuid
from urllib.parse import urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from tests.test_d1_dashboard_live import _auth, _svc
from tests.test_ssp_c5_e2e_connection import _create_local_user, _password_grant, _snippet

pytestmark = pytest.mark.live
STARTER_COUNT = 15


@pytest.fixture(scope="module")
def settings():
    get_settings.cache_clear()
    s = get_settings()
    assert urlparse(s.supabase_url).hostname in {"127.0.0.1", "localhost"}, "local Supabase only"
    return s


def _products(s, ws_id: str) -> list[dict]:
    res = httpx.get(
        f"{s.supabase_url}/rest/v1/products"
        f"?workspace_id=eq.{ws_id}&select=id,sku,metadata&order=sku",
        headers=_svc(s),
        timeout=30,
    )
    assert res.status_code == 200, res.text
    return res.json()


def _starter_rows(rows: list[dict]) -> list[dict]:
    return [r for r in rows if (r.get("metadata") or {}).get("starter_catalog") == "v1"]


def _signup(s, label: str) -> str:
    marker = uuid.uuid4().hex[:10]
    email, password = f"ss.optcat.{label}.{marker}@sitesecure.test", f"OC-{marker}-9x"
    _create_local_user(s, email, password)
    return _password_grant(s, email, password)


def test_new_workspace_without_catalog_has_no_starter_products(settings):
    s, api = settings, TestClient(app)
    token = _signup(s, "no-cat")
    res = api.post(
        "/api/v1/workspaces",
        headers=_auth(token),
        json={
            "name": f"Without Catalog {uuid.uuid4().hex[:6]}",
            "onboarding": True,
            "seed_starter_catalog": False,
            "onboarding_metadata": {"catalog_choice": "without_catalog", "step": "business_vat"},
        },
    )
    assert res.status_code == 200, _snippet(res)
    body = res.json()
    assert body["onboarding_metadata"].get("catalog_choice") == "without_catalog"
    rows = _products(s, body["id"])
    assert _starter_rows(rows) == [], [r["sku"] for r in rows]


def test_new_workspace_with_catalog_receives_starter_products(settings):
    s, api = settings, TestClient(app)
    token = _signup(s, "with-cat")
    res = api.post(
        "/api/v1/workspaces",
        headers=_auth(token),
        json={
            "name": f"With Catalog {uuid.uuid4().hex[:6]}",
            "onboarding": True,
            "seed_starter_catalog": True,
            "onboarding_metadata": {"catalog_choice": "with_catalog", "step": "business_vat"},
        },
    )
    assert res.status_code == 200, _snippet(res)
    body = res.json()
    assert body["onboarding_metadata"].get("catalog_choice") == "with_catalog"
    starter = _starter_rows(_products(s, body["id"]))
    assert len(starter) == STARTER_COUNT, [r["sku"] for r in starter]


def test_catalog_choice_persists_and_defaults_to_without(settings):
    s, api = settings, TestClient(app)
    token = _signup(s, "persist")
    res = api.post(
        "/api/v1/workspaces",
        headers=_auth(token),
        json={"name": f"Default Choice {uuid.uuid4().hex[:6]}", "onboarding": True},
    )
    assert res.status_code == 200, _snippet(res)
    meta = res.json()["onboarding_metadata"]
    assert meta.get("catalog_choice") == "without_catalog"
    assert _starter_rows(_products(s, res.json()["id"])) == []


def test_quote_creation_works_without_starter_catalog(settings):
    s, api = settings, TestClient(app)
    token = _signup(s, "quote")
    ws = api.post(
        "/api/v1/workspaces",
        headers=_auth(token),
        json={
            "name": f"Quote Empty Cat {uuid.uuid4().hex[:6]}",
            "onboarding": True,
            "seed_starter_catalog": False,
            "onboarding_metadata": {"catalog_choice": "without_catalog"},
        },
    )
    assert ws.status_code == 200, _snippet(ws)
    ws_id = ws.json()["id"]
    assert _starter_rows(_products(s, ws_id)) == []

    cust = api.post(
        f"/api/v1/workspaces/{ws_id}/customers",
        headers=_auth(token),
        json={"display_name": "לקוח בדיקה"},
    )
    assert cust.status_code in {200, 201}, _snippet(cust)
    customer_id = cust.json()["id"]

    quote = api.post(
        f"/api/v1/workspaces/{ws_id}/quotes",
        headers=_auth(token),
        json={"customer_id": customer_id, "title": "הצעה ללא קטלוג"},
    )
    assert quote.status_code in {200, 201}, _snippet(quote)
    quote_id = quote.json()["id"]

    free = api.post(
        f"/api/v1/workspaces/{ws_id}/quotes/{quote_id}/items",
        headers=_auth(token),
        json={
            "item_type": "free",
            "description": "פריט חופשי לבדיקה",
            "name": "פריט חופשי לבדיקה",
            "qty": 1,
            "unit_price": 100,
        },
    )
    assert free.status_code in {200, 201}, _snippet(free)


def test_starter_can_be_added_later_without_recreating_workspace(settings):
    s, api = settings, TestClient(app)
    token = _signup(s, "later")
    ws = api.post(
        "/api/v1/workspaces",
        headers=_auth(token),
        json={
            "name": f"Add Later {uuid.uuid4().hex[:6]}",
            "onboarding": True,
            "seed_starter_catalog": False,
            "onboarding_metadata": {"catalog_choice": "without_catalog"},
        },
    )
    assert ws.status_code == 200, _snippet(ws)
    ws_id = ws.json()["id"]
    assert _starter_rows(_products(s, ws_id)) == []

    load = api.post(f"/api/v1/workspaces/{ws_id}/catalog/starter", headers=_auth(token))
    assert load.status_code == 200, _snippet(load)
    assert load.json()["inserted"] == STARTER_COUNT
    assert len(_starter_rows(_products(s, ws_id))) == STARTER_COUNT


def test_optional_catalog_preserves_workspace_isolation(settings):
    s, api = settings, TestClient(app)
    tok_a = _signup(s, "iso-a")
    tok_b = _signup(s, "iso-b")
    ws_a = api.post(
        "/api/v1/workspaces",
        headers=_auth(tok_a),
        json={
            "name": f"Iso A {uuid.uuid4().hex[:6]}",
            "seed_starter_catalog": True,
            "onboarding_metadata": {"catalog_choice": "with_catalog"},
        },
    )
    ws_b = api.post(
        "/api/v1/workspaces",
        headers=_auth(tok_b),
        json={
            "name": f"Iso B {uuid.uuid4().hex[:6]}",
            "seed_starter_catalog": False,
            "onboarding_metadata": {"catalog_choice": "without_catalog"},
        },
    )
    assert ws_a.status_code == 200 and ws_b.status_code == 200, (_snippet(ws_a), _snippet(ws_b))
    a_id, b_id = ws_a.json()["id"], ws_b.json()["id"]
    assert len(_starter_rows(_products(s, a_id))) == STARTER_COUNT
    assert _starter_rows(_products(s, b_id)) == []
    denied = api.post(f"/api/v1/workspaces/{a_id}/catalog/starter", headers=_auth(tok_b))
    assert denied.status_code in {403, 404}, _snippet(denied)
