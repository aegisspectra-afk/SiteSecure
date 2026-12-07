"""Unit tests for quote signature artifact helpers."""

from __future__ import annotations

import base64
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.errors import ApiError
from app.quote_signature import (
    _signed_pdf_storage_path,
    find_customer_signed_quote_pdf,
    freeze_approval_on_version,
    parse_signature_data_url,
    try_persist_signed_quote_pdf,
)


# 1x1 transparent PNG
_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
_PNG_DATA_URL = f"data:image/png;base64,{_PNG_B64}"


def test_parse_signature_data_url_png():
    raw, mime = parse_signature_data_url(_PNG_DATA_URL)
    assert mime == "image/png"
    assert raw == base64.b64decode(_PNG_B64)


def test_parse_signature_data_url_rejects_non_image():
    with pytest.raises(ApiError) as exc:
        parse_signature_data_url("data:text/plain;base64,YQ==")
    assert exc.value.status_code == 400


def test_pdf_embeds_captured_signature_ink():
    from app.quote_pdf import render_quote_pdf

    doc = {
        "number": "Q-SIG-1",
        "version": 1,
        "status": "approved",
        "currency": "ILS",
        "vat_percent": 17,
        "subtotal_net": 100,
        "vat_amount": 17,
        "total_gross": 117,
        "company": {"name": "אגיס"},
        "customer": {"display_name": "לקוח"},
        "items": [
            {
                "name": "מצלמה",
                "qty": 1,
                "unit_price": 100,
                "line_total": 100,
                "item_type": "catalog",
            }
        ],
        "approved_at": "2026-08-27T12:00:00+00:00",
        "approved_name": "ישראל ישראלי",
        "signature": {
            "mode": "signature_pad_v1",
            "captured": {
                "signer_name": "ישראל ישראלי",
                "signed_at": "2026-08-27T12:00:00+00:00",
                "image_data_url": _PNG_DATA_URL,
                "document_id": "00000000-0000-0000-0000-000000000001",
            },
        },
    }
    pdf_bytes, filename = render_quote_pdf(doc)
    assert filename.startswith("SITE-SECURE-QUOTE-")
    assert len(pdf_bytes) > 2000


def test_signed_pdf_storage_path_is_deterministic():
    assert _signed_pdf_storage_path("ws1", "q1", 3) == "ws1/quote/q1/signed-v3.pdf"


def test_freeze_approval_locks_alternative_id():
    svc = MagicMock()
    snapshot = {"public": {"status": "viewed", "number": "Q-1"}}
    svc.get.return_value = SimpleNamespace(status_code=200, json=lambda: [{"id": "ver1", "snapshot": snapshot}])
    svc.patch.return_value = SimpleNamespace(status_code=200)

    freeze_approval_on_version(
        svc,
        workspace_id="ws1",
        quote_id="q1",
        version=2,
        approved_at="2026-12-04T10:00:00+00:00",
        approved_name="ישראל",
        captured={"document_id": "sig1", "image_data_url": _PNG_DATA_URL},
        approved_alternative_id="alt-9",
    )

    patched = svc.patch.call_args.args[1]
    public = patched["snapshot"]["public"]
    assert public["status"] == "approved"
    assert public["approved_alternative_id"] == "alt-9"
    assert public["signature"]["captured"]["document_id"] == "sig1"


def test_find_customer_signed_quote_pdf_filters_version():
    svc = MagicMock()
    svc.get.return_value = SimpleNamespace(
        status_code=200,
        json=lambda: [
            {
                "id": "d-old",
                "mime_type": "application/pdf",
                "storage_path": "ws/quote/q1/signed-v1.pdf",
                "original_filename": "SITE-SECURE-QUOTE-Q-v1-signed.pdf",
            },
            {
                "id": "d-new",
                "mime_type": "application/pdf",
                "storage_path": "ws/quote/q1/signed-v2.pdf",
                "original_filename": "SITE-SECURE-QUOTE-Q-v2-signed.pdf",
            },
        ],
    )
    found = find_customer_signed_quote_pdf(svc, workspace_id="ws", quote_id="q1", version=2)
    assert found is not None
    assert found["id"] == "d-new"


def test_try_persist_signed_quote_pdf_swallows_errors():
    svc = MagicMock()
    svc.get.side_effect = RuntimeError("boom")
    assert (
        try_persist_signed_quote_pdf(
            svc,
            quote={"id": "q1", "workspace_id": "ws", "number": "Q-1"},
            version=1,
            public_document={"number": "Q-1", "status": "approved"},
        )
        is None
    )
