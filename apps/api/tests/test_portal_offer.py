from __future__ import annotations

from app.portal_access import project_quote, project_system
from app.portal_offer import _mask_phone, _synthetic_portal_email


def test_project_system_strips_secrets_and_planned():
    planned = project_system(
        {
            "id": "s1",
            "site_id": "site-1",
            "type": "cctv",
            "name": "מצלמות",
            "status": "planned",
            "panel_id": "SECRET",
            "metadata": {"password": "x"},
        }
    )
    assert planned == {}

    active = project_system(
        {
            "id": "s2",
            "site_id": "site-1",
            "type": "cctv",
            "name": "מצלמות חצר",
            "status": "active",
            "manufacturer": "Hik",
            "model": "NVR",
            "panel_id": "SECRET",
            "metadata": {"ip": "10.0.0.1"},
        }
    )
    assert active["name"] == "מצלמות חצר"
    assert active["type"] == "cctv"
    assert "panel_id" not in active
    assert "metadata" not in active


def test_project_quote_marks_signed_approved():
    item = project_quote(
        {
            "id": "q1",
            "number": "Q-1",
            "title": "הצעה",
            "status": "approved",
            "total_gross": 100,
            "approved_at": "2026-01-01T00:00:00Z",
            "approved_name": "לקוח",
        }
    )
    assert item["is_signed"] is True
    assert item["can_open"] is False


def test_portal_offer_helpers():
    assert _mask_phone("0532757750") == "***7750"
    email = _synthetic_portal_email("1606ce8b-2d21-4232-8b26-8ed8bc861c00")
    assert email.startswith("portal+")
    assert email.endswith("@customers.sitesecure.local")
