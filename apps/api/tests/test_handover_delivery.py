from app.handover_delivery import (
    attach_physical_signed_copy,
    infer_status,
    mark_physical_printed,
    normalize_delivery_payload,
    public_delivery_projection,
)
from app.errors import ApiError
import pytest


def test_infer_status_distinguishes_outcomes():
    assert infer_status("refused_accept", has_recipient_signature=False) == "delivery_refused"
    assert infer_status("not_completed", has_recipient_signature=False) == "delivery_unsuccessful"
    assert infer_status("received_refused_sign", has_recipient_signature=False) == "received_signature_refused"
    assert (
        infer_status("personal_customer", has_recipient_signature=True, signing_mode="digital")
        == "digitally_signed"
    )
    assert (
        infer_status("personal_customer", has_recipient_signature=False, signing_mode="digital")
        == "awaiting_digital_signature"
    )
    assert (
        infer_status("personal_customer", has_recipient_signature=True, signing_mode="physical")
        == "ready_for_handover"
    )


def test_normalize_personal_delivery_and_jerusalem_display():
    out = normalize_delivery_payload(
        {
            "method": "personal_customer",
            "signing_mode": "digital",
            "recipient": {"full_name": "דנה כהן", "type": "customer"},
            "location": {"address": "קיבוץ גלויות 3, בת ים"},
            "delivered_at": "2026-12-04T23:57:49.419827+00:00",
            "recipient_signature": {"signer_name": "דנה כהן", "image_data_url": "data:image/png;base64,aaa"},
            "deliverer_signature": {"signer_name": "יוסי"},
        },
        actor_id="u1",
        actor_name="יוסי לוי",
        actor_role="technician",
        company_name="אלפא אבטחה",
    )
    assert out["status"] == "digitally_signed"
    assert out["status_label"] == "נחתם דיגיטלית"
    assert out["signing_mode"] == "digital"
    assert "05.12.2026" in (out["delivered_at_display"] or "")
    assert out["successful_delivery"] is True
    assert "משפטית" in out["legal_disclaimer_he"]


def test_physical_mode_strips_digital_ink_and_is_not_signed():
    out = normalize_delivery_payload(
        {
            "method": "personal_customer",
            "signing_mode": "physical",
            "recipient": {"full_name": "דנה", "type": "customer"},
            "location": {"address": "תל אביב"},
            "recipient_signature": {"signer_name": "דנה", "image_data_url": "data:image/png;base64,aaa"},
        },
        actor_id="u1",
        actor_name="יוסי",
        actor_role="technician",
        company_name="X",
    )
    assert out["status"] == "ready_for_handover"
    assert out["signing_mode"] == "physical"
    assert out["recipient_signature"]["image_data_url"] is None
    assert out["successful_delivery"] is False


def test_print_then_upload_with_hash():
    base = normalize_delivery_payload(
        {
            "method": "personal_customer",
            "signing_mode": "physical",
            "recipient": {"full_name": "דנה", "type": "customer"},
            "location": {"address": "תל אביב"},
        },
        actor_id="u1",
        actor_name="יוסי",
        actor_role="technician",
        company_name="X",
    )
    printed = mark_physical_printed(base, actor_id="u1")
    assert printed["status"] == "printed_for_physical"
    assert printed["successful_delivery"] is False
    assert printed["print"]["form_variant"] == "physical"

    attached = attach_physical_signed_copy(
        printed,
        document_id="doc-1",
        checksum="a" * 64,
        uploaded_by="u1",
        original_filename="signed.pdf",
        mime_type="application/pdf",
        notes="סריקה מהטלפון",
        certificate_number="HO-9",
    )
    assert attached["status"] == "physically_signed_uploaded"
    assert attached["successful_delivery"] is True
    assert len(attached["physical_copies"]) == 1
    assert attached["physical_copies"][0]["checksum"] == "a" * 64
    assert "דיגיטלית" in attached["physical_copies"][0]["authenticity_note_he"]


def test_attach_requires_checksum():
    with pytest.raises(ApiError) as exc:
        attach_physical_signed_copy(
            {"signing_mode": "physical"},
            document_id="doc-1",
            checksum="short",
            uploaded_by="u1",
        )
    assert exc.value.code == "VALIDATION_ERROR"


def test_signature_refusal_requires_received_anyway():
    with pytest.raises(ApiError) as exc:
        normalize_delivery_payload(
            {
                "method": "received_refused_sign",
                "recipient": {"full_name": "דנה", "type": "customer"},
                "location": {"address": "תל אביב"},
                "received_anyway": False,
            },
            actor_id="u1",
            actor_name="יוסי",
            actor_role="technician",
            company_name="X",
        )
    assert exc.value.code == "VALIDATION_ERROR"


def test_refused_accept_is_not_successful():
    out = normalize_delivery_payload(
        {
            "method": "refused_accept",
            "recipient": {"full_name": "דנה", "type": "customer"},
            "location": {"address": "תל אביב"},
            "circumstances": "סירב לפתוח",
        },
        actor_id="u1",
        actor_name="יוסי",
        actor_role="technician",
        company_name="X",
    )
    assert out["status"] == "delivery_refused"
    assert out["successful_delivery"] is False
    assert out["status_label"] == "סירוב לקבל את המסירה"
    assert out["refusal"]["kind"] == "acceptance"


def test_public_projection_keeps_outcome_labels():
    stored = normalize_delivery_payload(
        {
            "method": "authorized",
            "signing_mode": "digital",
            "recipient": {
                "full_name": "נציג",
                "type": "authorized_representative",
                "relationship": "מנהל אתר",
            },
            "location": {"address": "רחוב 1"},
            "recipient_signature": {"signer_name": "נציג"},
        },
        actor_id="u1",
        actor_name="יוסי",
        actor_role="technician",
        company_name="X",
    )
    pub = public_delivery_projection(stored)
    assert pub is not None
    assert pub["method_label"]
    assert pub["signing_mode"] == "digital"
    assert pub["recipient"]["full_name"] == "נציג"
    assert "user_id" not in (pub.get("deliverer") or {})


def test_finalized_blocks_edit():
    first = normalize_delivery_payload(
        {
            "method": "personal_customer",
            "recipient": {"full_name": "א", "type": "customer"},
            "location": {"address": "ב"},
            "finalized": True,
        },
        actor_id="u1",
        actor_name="יוסי",
        actor_role="technician",
        company_name="X",
    )
    with pytest.raises(ApiError) as exc:
        normalize_delivery_payload(
            {
                "method": "personal_customer",
                "recipient": {"full_name": "ב", "type": "customer"},
                "location": {"address": "ב"},
            },
            actor_id="u1",
            actor_name="יוסי",
            actor_role="technician",
            company_name="X",
            previous=first,
        )
    assert exc.value.status_code == 409
