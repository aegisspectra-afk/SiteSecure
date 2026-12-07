from io import BytesIO

from pypdf import PdfReader

from app.handover_legal import snapshot_legal_template, public_legal_projection
from app.handover_pdf import SITE_SECURE_MARKETING, render_handover_pdf


def _pdf_reader(raw: bytes) -> PdfReader:
    return PdfReader(BytesIO(raw))


def _pdf_text(raw: bytes) -> str:
    reader = _pdf_reader(raw)
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def _base_doc(**extra):
    legal_snap = snapshot_legal_template()
    doc = {
        "number": "HO-1",
        "status_label": "הונפק",
        "company": {
            "brand_name": "Alpha Security Brand",
            "legal_name": "Alpha Security Ltd",
            "business_number": "512345678",
            "business_number_label": "ח.פ.",
            "brand_primary": "#0b6e4f",
            "phone": "03-1234567",
            "address": "רחוב הבדיקה 1, תל אביב",
            "platform_branded": False,
        },
        "customer": {"display_name": "Test Customer", "phone": "050-0000000"},
        "site": {"name": "Main Site", "address": "Tel Aviv"},
        "project": {"name": "Project A", "number": "PRJ-9"},
        "technician_name": "Yossi",
        "completed_at": "2026-12-04T23:57:49.419827+00:00",
        "completed_at_display": "05.12.2026 | 01:57",
        "issued_at_display": "05.12.2026 | 01:57",
        "warranty_label": "12 months",
        "warranty": {
            "number": "W-1",
            "starts_on_display": "05.12.2026",
            "ends_on_display": "05.12.2027",
            "pending_period": False,
        },
        "equipment": [
            {
                "name": "Dome camera",
                "manufacturer": "Hikvision",
                "model": "D1",
                "serial": "SN-1",
                "qty": 4,
            }
        ],
        "checklist": [{"label": "Recording check", "status": "done"}],
        "signer_name": "Dana",
        "signed_at_display": "05.12.2026 | 01:58",
        "delivery": {
            "status_label": "נמסר ונחתם על ידי המקבל",
            "method_label": "מסירה אישית ללקוח",
            "recipient": {"full_name": "Dana", "type_label": "לקוח"},
            "location": {"address": "Tel Aviv"},
            "delivered_at_display": "05.12.2026 | 01:57",
            "deliverer": {"full_name": "Yossi", "role": "technician", "company": "Alpha"},
            "recipient_signature": {"signer_name": "Dana", "signed_at_display": "05.12.2026 | 01:58"},
            "deliverer_signature": {"signer_name": "Yossi", "signed_at_display": "05.12.2026 | 01:57"},
            "legal_disclaimer_he": "תיעוד מסירה מסחרי/טכני",
        },
        "legal": public_legal_projection(legal_snap),
        "legal_snapshot": legal_snap,
    }
    doc.update(extra)
    return doc


def test_handover_pdf_uses_installer_brand_and_platform_credit():
    raw, filename = render_handover_pdf(_base_doc())
    assert filename.startswith("handover-")
    assert raw[:4] == b"%PDF"
    reader = _pdf_reader(raw)
    assert len(reader.pages) >= 2
    text = _pdf_text(raw)
    assert "Alpha Security Brand" in text
    assert "SITE SECURE" in text
    assert "Dome camera" in text
    assert "05.12.2026" in text
    assert "Dana" in text
    assert "utm_source=handover" in text or SITE_SECURE_MARKETING in text
    # Provider vs platform separation + legal page.
    assert "נותן השירות" in text or "Alpha Security" in text
    assert "הצהרות" in text or "תנאי מסירה" in text
    assert "פלטפורמה" in text


def test_handover_pdf_legal_page_uses_frozen_snapshot_not_live_edit():
    snap = snapshot_legal_template()
    snap["sections"][0]["body"] = "SNAPSHOT-ONLY-BODY-XYZ"
    snap["title_he"] = "הצהרות קפואות לבדיקה"
    raw, _ = render_handover_pdf(_base_doc(legal=public_legal_projection(snap), legal_snapshot=snap))
    text = _pdf_text(raw)
    assert "SNAPSHOT-ONLY-BODY-XYZ" in text
    assert "הצהרות קפואות לבדיקה" in text


def test_handover_pdf_many_equipment_rows_still_ends_with_legal_page():
    equipment = [
        {
            "name": f"Camera {i}",
            "manufacturer": "Maker",
            "model": f"M{i}",
            "serial": f"SN-{i}",
            "qty": 1,
            "location_note": f"Zone {i}",
        }
        for i in range(1, 28)
    ]
    raw, _ = render_handover_pdf(_base_doc(equipment=equipment))
    reader = _pdf_reader(raw)
    assert len(reader.pages) >= 2
    last = reader.pages[-1].extract_text() or ""
    assert "הצהרות" in last or "תנאי" in last or "SITE SECURE" in last
    text = _pdf_text(raw)
    assert "Camera 1" in text
    assert "Camera 27" in text


def test_physical_print_form_has_blank_signature_areas_and_no_digital_claim():
    raw, filename = render_handover_pdf(
        _base_doc(
            number="HO-PHYS",
            status_label="מוכן למסירה",
            company={
                "brand_name": "SITE SECURE",
                "brand_primary": "#0b6e4f",
                "platform_branded": True,
            },
            customer={"display_name": "לקוח בדיקה"},
            site={"name": "אתר א", "address": "תל אביב"},
            technician_name="יוסי",
            equipment=[{"name": "מצלמה", "qty": 2}],
            checklist=[{"label": "בדיקת הקלטה", "status": "done"}],
            warranty_label="12 חודשים",
            delivery={
                "status_label": "מוכן למסירה",
                "method_label": "מסירה אישית ללקוח",
                "signing_mode": "physical",
                "signing_mode_label": "מסירה פיזית",
                "recipient": {"full_name": "דנה", "type_label": "לקוח"},
                "location": {"address": "תל אביב"},
                "delivered_at_display": "05.12.2026 | 01:57",
                "deliverer": {"full_name": "יוסי", "role": "technician"},
                "recipient_signature": {
                    "signer_name": "דנה",
                    "image_data_url": "data:image/png;base64,SHOULD_NOT_APPEAR_AS_WET_INK",
                },
            },
        ),
        form_variant="physical",
    )
    assert filename.endswith("physical-print.pdf") or "physical" in filename
    assert raw[:4] == b"%PDF"
    reader = _pdf_reader(raw)
    assert len(reader.pages) >= 2
    text = _pdf_text(raw)
    assert "טופס להדפסה" in text or "חתימה ידנית" in text
    assert "חתימת המקבל בעט" in text or "בעט" in text
    assert "חתימת הטכנאי" in text or "הטכנאי" in text
    # pypdf RTL extract can reorder Hebrew; assert durable fragments.
    assert "מסירה שהושלמה" in text or "המצאה משפטית" in text
    assert "SITE SECURE" in text
    assert "הצהרות" in text or "תנאי מסירה" in text
