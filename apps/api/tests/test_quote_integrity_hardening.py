"""Quote integrity hardening — write-once snapshots + frozen public overlays."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

from app.errors import ApiError
from app.quote_snapshot import public_payload, version_snapshot
from app.routers import public_quotes as pq
from app.routers import quotes as quotes_router


def test_snapshot_row_is_frozen_for_sent_and_not_draft():
    assert quotes_router._snapshot_row_is_frozen({"status": "sent", "public": {"status": "sent"}})
    assert quotes_router._snapshot_row_is_frozen({"status": "draft", "public": {"status": "viewed"}})
    assert not quotes_router._snapshot_row_is_frozen({"status": "draft", "public": {"status": "draft"}})
    assert not quotes_router._snapshot_row_is_frozen({})
    assert not quotes_router._snapshot_row_is_frozen(None)


def test_upsert_keeps_frozen_snapshot_without_rebuild():
    client = MagicMock()
    workspace_id = uuid4()
    qid = uuid4()
    quote = {
        "id": str(qid),
        "workspace_id": str(workspace_id),
        "status": "sent",
        "version": 1,
        "vat_percent": 17,
    }
    frozen = {"status": "sent", "public": {"status": "sent", "items": [{"description": "מצלמה"}], "total_gross": 100}}
    client.get.return_value = SimpleNamespace(
        status_code=200,
        json=lambda: [{"id": "ver-1", "snapshot": frozen}],
    )

    with (
        patch.object(quotes_router, "_related") as related,
        patch.object(quotes_router, "version_snapshot") as build,
    ):
        result = quotes_router._upsert_version_snapshot(
            client,
            {"id": "u1"},
            workspace_id,
            quote,
            [{"id": "i1", "description": "changed", "qty": 9, "unit_price": 1, "discount": 0}],
            snapshot_status="sent",
        )

    assert result == "kept"
    related.assert_not_called()
    build.assert_not_called()
    client.patch.assert_not_called()
    client.post.assert_not_called()


def test_upsert_upgrades_draft_snapshot_on_send():
    client = MagicMock()
    writer = MagicMock()
    workspace_id = uuid4()
    qid = uuid4()
    quote = {
        "id": str(qid),
        "workspace_id": str(workspace_id),
        "status": "sent",
        "version": 1,
        "vat_percent": 17,
        "subtotal_net": 10,
        "vat_amount": 1.7,
        "total_gross": 11.7,
    }
    draft_snap = {"status": "draft", "public": {"status": "draft", "items": []}}

    def fake_get(table, params=None, **_kwargs):
        if table == "quote_versions":
            return SimpleNamespace(status_code=200, json=lambda: [{"id": "ver-1", "snapshot": draft_snap}])
        return SimpleNamespace(status_code=200, json=lambda: [])

    client.get.side_effect = fake_get
    writer.patch.return_value = SimpleNamespace(status_code=200, json=lambda: [{"id": "ver-1"}])

    with (
        patch.object(quotes_router, "_related", return_value=({"name": "W"}, {"display_name": "C"}, None)),
        patch.object(quotes_router, "_load_quote_settings", return_value={}),
        patch.object(quotes_router, "_load_sections", return_value=[]),
        patch.object(quotes_router, "_pricing_breakdown", return_value={}),
        patch.object(quotes_router, "_load_default_pdf_template", return_value=None),
        patch.object(quotes_router, "merge_quote_pdf_template_defaults"),
        patch.object(quotes_router, "_quote_writer", return_value=writer),
        patch.object(quotes_router, "patched_or_403", side_effect=lambda res: (res.json() if hasattr(res, "json") else res)),
        patch("app.public_quote_extras.load_cctv_system_summary", return_value="מערכת מצלמות עם 2 מצלמות."),
    ):
        result = quotes_router._upsert_version_snapshot(
            client,
            {"id": "u1"},
            workspace_id,
            quote,
            [
                {
                    "id": "i1",
                    "item_type": "free",
                    "description": "מצלמה",
                    "qty": 1,
                    "unit_price": 10,
                    "discount": 0,
                    "line_net": 10,
                }
            ],
            snapshot_status="sent",
        )

    assert result == "updated"
    writer.patch.assert_called_once()
    payload = writer.patch.call_args[0][1]
    assert payload["snapshot"]["status"] == "sent"
    assert payload["snapshot"]["public"]["system_summary"] == "מערכת מצלמות עם 2 מצלמות."


def test_public_payload_includes_system_summary_when_present():
    payload = public_payload(
        {
            "id": "q1",
            "number": "Q-1",
            "version": 1,
            "status": "sent",
            "subtotal_net": 1,
            "vat_amount": 0,
            "total_gross": 1,
            "system_summary": "מערכת מצלמות עם 4 מצלמות.",
        },
        [{"id": "i1", "item_type": "free", "description": "x", "qty": 1, "unit_price": 1, "discount": 0, "line_net": 1}],
        workspace={"name": "W"},
        customer=None,
        site=None,
        status="sent",
        freeze_company=True,
    )
    assert payload["system_summary"] == "מערכת מצלמות עם 4 מצלמות."


def test_assemble_does_not_overlay_live_system_summary():
    access = {"quote_id": "q1", "workspace_id": "w1", "version": 1}
    quote = {
        "id": "q1",
        "workspace_id": "w1",
        "version": 1,
        "status": "sent",
        "viewed_at": None,
        "approved_at": None,
        "rejected_at": None,
        "approved_name": None,
        "valid_until": None,
        "deleted_at": None,
    }
    public = {
        "status": "sent",
        "items": [{"description": "מצלמה", "qty": 1}],
        "total_gross": 100,
        "system_summary": "סיכום מה־snapshot",
        "signature": {},
    }
    svc = MagicMock()

    with (
        patch.object(pq, "_load_access", return_value=access),
        patch.object(pq, "_load_quote", return_value=quote),
        patch.object(pq, "_maybe_expire", side_effect=lambda _s, q: q),
        patch.object(pq, "_load_version", return_value={"id": "v1", "version": 1, "snapshot": {"public": public}}),
        patch.object(pq, "_public_from_version", return_value=dict(public)),
        patch("app.public_quote_extras.load_cctv_system_summary") as live_summary,
        patch("app.public_quote_extras.attach_item_thumbnails"),
    ):
        out = pq._assemble(svc, "tok", mark_viewed=False)

    live_summary.assert_not_called()
    assert out["system_summary"] == "סיכום מה־snapshot"


def test_assemble_source_has_no_live_cctv_overlay():
    import inspect

    src = inspect.getsource(pq._assemble)
    assert "load_cctv_system_summary" not in src
    assert "Do not overlay live system_designs" in src


def test_version_snapshot_carries_system_summary_into_public():
    snap = version_snapshot(
        {
            "id": "q1",
            "number": "Q-1",
            "version": 1,
            "status": "draft",
            "subtotal_net": 1,
            "vat_amount": 0,
            "total_gross": 1,
            "system_summary": "מערכת מצלמות עם 8 מצלמות.",
        },
        [{"id": "i1", "item_type": "free", "description": "x", "qty": 1, "unit_price": 1, "discount": 0, "line_net": 1}],
        workspace={"name": "W"},
        customer=None,
        site=None,
        status="sent",
    )
    assert snap["public"]["system_summary"] == "מערכת מצלמות עם 8 מצלמות."
