"""Handover delivery evidence — structured commercial/technical handover record.

Not a judicial service-of-process certificate. Stored in jobs.completion_result.delivery
(no parallel document system / no cloud migration required).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from .documents.formatters import format_datetime_he_il
from .errors import ApiError

RECIPIENT_TYPES = frozenset(
    {
        "customer",
        "authorized_representative",
        "employee",
        "family_member",
        "other",
    }
)

DELIVERY_METHODS = frozenset(
    {
        "personal_customer",
        "authorized",
        "family",
        "employee_onsite",
        "received_refused_sign",
        "refused_accept",
        "not_completed",
        "other",
    }
)

SIGNING_MODES = frozenset({"digital", "physical"})

# Outcome statuses (dual digital/physical). Distinct labels — never one generic success.
DELIVERY_STATUSES = frozenset(
    {
        "draft",
        "awaiting_completion",
        "ready_for_handover",
        "awaiting_digital_signature",
        "digitally_signed",
        "printed_for_physical",
        "awaiting_physical_signed_copy",
        "physically_signed_uploaded",
        # Legacy aliases kept for certificates already issued:
        "delivered_awaiting_signature",
        "delivered_signed",
        "delivered_signature_refused",
        "received_signature_refused",
        "delivery_refused",
        "delivery_unsuccessful",
        "completed",
        "cancelled",
    }
)

STATUS_LABEL_HE = {
    "draft": "טיוטה",
    "awaiting_completion": "ממתין להשלמה",
    "ready_for_handover": "מוכן למסירה",
    "awaiting_digital_signature": "ממתין לחתימה דיגיטלית",
    "digitally_signed": "נחתם דיגיטלית",
    "printed_for_physical": "הודפס למסירה פיזית",
    "awaiting_physical_signed_copy": "ממתין להעלאת עותק חתום",
    "physically_signed_uploaded": "נחתם פיזית — עותק הועלה",
    "delivered_awaiting_signature": "נמסר — ממתין לחתימת מקבל",
    "delivered_signed": "נמסר ונחתם על ידי המקבל",
    "delivered_signature_refused": "התקבל — סירוב לחתום",
    "received_signature_refused": "התקבל — סירוב לחתום",
    "delivery_refused": "סירוב לקבל את המסירה",
    "delivery_unsuccessful": "מסירה שלא הושלמה",
    "completed": "הושלם",
    "cancelled": "בוטל",
}

METHOD_LABEL_HE = {
    "personal_customer": "מסירה אישית ללקוח",
    "authorized": "מסירה לנציג מורשה",
    "family": "מסירה לבן משפחה",
    "employee_onsite": "מסירה לעובד או לאיש קשר באתר",
    "received_refused_sign": "המקבל קיבל את המסירה אך סירב לחתום",
    "refused_accept": "סירוב לקבל את המסירה",
    "not_completed": "מסירה שלא הושלמה",
    "other": "מסירה בדרך אחרת",
}

RECIPIENT_TYPE_LABEL_HE = {
    "customer": "לקוח",
    "authorized_representative": "נציג מורשה",
    "employee": "עובד",
    "family_member": "בן משפחה",
    "other": "אחר",
}

CONFIRMATION_TEXT_HE = (
    "אני מאשר/ת כי קיבלתי את העבודה, המערכת, הציוד והמסמכים המפורטים "
    "בתעודת מסירה זו, בהתאם לפרטים המופיעים במסמך."
)

SUCCESSFUL_DELIVERY = frozenset(
    {
        "delivered_awaiting_signature",
        "delivered_signed",
        "delivered_signature_refused",
        "received_signature_refused",
        "digitally_signed",
        "physically_signed_uploaded",
        "completed",
    }
)

# Print alone is never a completed handover.
PHYSICAL_IN_PROGRESS = frozenset(
    {
        "printed_for_physical",
        "awaiting_physical_signed_copy",
    }
)


def _trim(value: object, *, max_len: int = 500) -> str | None:
    text = str(value or "").strip()
    if not text:
        return None
    return text[:max_len]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def infer_status(
    method: str,
    *,
    has_recipient_signature: bool,
    signing_mode: str = "digital",
) -> str:
    if method == "refused_accept":
        return "delivery_refused"
    if method == "not_completed":
        return "delivery_unsuccessful"
    if method == "received_refused_sign":
        return "received_signature_refused"
    if signing_mode == "physical":
        return "ready_for_handover"
    if has_recipient_signature:
        return "digitally_signed"
    return "awaiting_digital_signature"


def normalize_delivery_payload(
    raw: dict[str, Any] | None,
    *,
    actor_id: str,
    actor_name: str | None,
    actor_role: str | None,
    company_name: str | None,
    site_address_fallback: str | None = None,
    previous: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Validate and normalize a delivery block for completion_result."""
    if not isinstance(raw, dict):
        raise ApiError(400, "VALIDATION_ERROR", "חסרים פרטי מסירה", {"field": "delivery"})

    prev = previous if isinstance(previous, dict) else {}
    if prev.get("finalized") is True:
        raise ApiError(409, "RESOURCE_STATE", "תעודת המסירה סופית — לא ניתן לערוך; יש ליצור גרסה חדשה")

    method = str(raw.get("method") or "").strip()
    if method not in DELIVERY_METHODS:
        raise ApiError(400, "VALIDATION_ERROR", "אופן מסירה לא תקין", {"field": "method"})

    signing_mode = str(raw.get("signing_mode") or prev.get("signing_mode") or "digital").strip()
    if signing_mode not in SIGNING_MODES:
        raise ApiError(400, "VALIDATION_ERROR", "מסלול חתימה לא תקין", {"field": "signing_mode"})

    recipient_in = raw.get("recipient") if isinstance(raw.get("recipient"), dict) else {}
    recipient_name = _trim(recipient_in.get("full_name"), max_len=200)
    recipient_type = str(recipient_in.get("type") or "").strip() or "other"
    if recipient_type not in RECIPIENT_TYPES:
        raise ApiError(400, "VALIDATION_ERROR", "סוג מקבל לא תקין", {"field": "recipient.type"})

    # Successful delivery paths require a named recipient and location/time.
    needs_recipient = method not in {"refused_accept", "not_completed"} or bool(recipient_name)
    if method in {"personal_customer", "authorized", "family", "employee_onsite", "received_refused_sign", "other"}:
        if not recipient_name:
            raise ApiError(400, "VALIDATION_ERROR", "חסר שם המקבל בפועל", {"field": "recipient.full_name"})

    location_in = raw.get("location") if isinstance(raw.get("location"), dict) else {}
    address = _trim(location_in.get("address"), max_len=400) or _trim(site_address_fallback, max_len=400)
    if method not in {"refused_accept", "not_completed"} and not address:
        raise ApiError(400, "VALIDATION_ERROR", "חסרה כתובת מסירה", {"field": "location.address"})

    delivered_raw = _trim(raw.get("delivered_at"), max_len=80) or _now_iso()
    try:
        datetime.fromisoformat(delivered_raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ApiError(400, "VALIDATION_ERROR", "תאריך מסירה לא תקין", {"field": "delivered_at"}) from exc

    sig_in = raw.get("recipient_signature") if isinstance(raw.get("recipient_signature"), dict) else {}
    refused_sign = bool(sig_in.get("refused")) or method == "received_refused_sign"
    has_sig_image = bool(_trim(sig_in.get("image_data_url"), max_len=2_000_000))
    has_sig_name = bool(_trim(sig_in.get("signer_name"), max_len=200) or recipient_name)
    has_recipient_signature = bool(has_sig_image or (has_sig_name and not refused_sign and method != "received_refused_sign"))

    status_in = str(raw.get("status") or "").strip()
    status = (
        status_in
        if status_in in DELIVERY_STATUSES
        else infer_status(
            method,
            has_recipient_signature=has_recipient_signature,
            signing_mode=signing_mode,
        )
    )

    # Business rules: refusal outcomes never look like signed success.
    if method == "refused_accept":
        status = "delivery_refused"
        has_recipient_signature = False
    elif method == "not_completed":
        status = "delivery_unsuccessful"
        has_recipient_signature = False
    elif method == "received_refused_sign":
        status = "received_signature_refused"
        refused_sign = True
        received_anyway = bool((raw.get("refusal") or {}).get("received_anyway")) if isinstance(raw.get("refusal"), dict) else bool(raw.get("received_anyway"))
        if not received_anyway:
            raise ApiError(
                400,
                "VALIDATION_ERROR",
                "יש לאשר שהציוד/העבודה התקבלו למרות הסירוב לחתום",
                {"field": "refusal.received_anyway"},
            )

    if status in {"delivered_signed", "digitally_signed"} and refused_sign:
        status = "received_signature_refused"

    # Physical path: digital ink is not proof of physical signature.
    if signing_mode == "physical" and status in {
        "digitally_signed",
        "delivered_signed",
        "awaiting_digital_signature",
        "delivered_awaiting_signature",
    }:
        status = "ready_for_handover"
        has_recipient_signature = False

    deliverer_in = raw.get("deliverer") if isinstance(raw.get("deliverer"), dict) else {}
    deliverer_name = _trim(deliverer_in.get("full_name"), max_len=200) or _trim(actor_name, max_len=200)
    deliverer_user_id = _trim(deliverer_in.get("user_id"), max_len=80) or actor_id

    refusal_in = raw.get("refusal") if isinstance(raw.get("refusal"), dict) else {}
    refusal = None
    if method in {"received_refused_sign", "refused_accept", "not_completed"} or refused_sign:
        refusal = {
            "kind": "signature" if (refused_sign or method == "received_refused_sign") else (
                "acceptance" if method == "refused_accept" else "unsuccessful"
            ),
            "circumstances": _trim(refusal_in.get("circumstances") or raw.get("circumstances"), max_len=2000),
            "received_anyway": bool(refusal_in.get("received_anyway") or raw.get("received_anyway"))
            if method == "received_refused_sign"
            else False,
            "who_refused": _trim(refusal_in.get("who_refused"), max_len=200) or recipient_name,
        }

    # Append-only attempts (never overwrite prior history).
    prev_attempts = prev.get("attempts") if isinstance(prev.get("attempts"), list) else []
    attempts: list[dict[str, Any]] = [a for a in prev_attempts if isinstance(a, dict)]
    new_attempts = raw.get("attempts") if isinstance(raw.get("attempts"), list) else []
    for item in new_attempts:
        if not isinstance(item, dict):
            continue
        attempts.append(
            {
                "id": _trim(item.get("id"), max_len=80) or str(uuid.uuid4()),
                "at": _trim(item.get("at"), max_len=80) or _now_iso(),
                "at_display": format_datetime_he_il(item.get("at") or _now_iso()) or None,
                "address": _trim(item.get("address"), max_len=400),
                "result": _trim(item.get("result"), max_len=80) or "unsuccessful",
                "reason": _trim(item.get("reason"), max_len=1000),
                "deliverer_name": _trim(item.get("deliverer_name"), max_len=200) or deliverer_name,
                "notes": _trim(item.get("notes"), max_len=1000),
            }
        )

    # Current event as an attempt row when unsuccessful / refused.
    if status in {"delivery_refused", "delivery_unsuccessful"}:
        attempts.append(
            {
                "id": str(uuid.uuid4()),
                "at": delivered_raw,
                "at_display": format_datetime_he_il(delivered_raw) or None,
                "address": address,
                "result": status,
                "reason": (refusal or {}).get("circumstances"),
                "deliverer_name": deliverer_name,
                "notes": _trim(raw.get("customer_remarks"), max_len=1000),
            }
        )

    # Physical print forms must not embed digital ink as if it were a wet signature.
    store_digital_ink = signing_mode == "digital" and has_recipient_signature and not refused_sign

    recipient_signature = {
        "signer_name": _trim(sig_in.get("signer_name"), max_len=200) or (recipient_name if store_digital_ink else None),
        "signed_at": _trim(sig_in.get("signed_at"), max_len=80) or (delivered_raw if store_digital_ink else None),
        "signed_at_display": format_datetime_he_il(
            sig_in.get("signed_at") or (delivered_raw if store_digital_ink else None)
        )
        or None,
        "image_data_url": _trim(sig_in.get("image_data_url"), max_len=2_000_000) if store_digital_ink else None,
        "refused": refused_sign,
        "confirmation_text": CONFIRMATION_TEXT_HE if store_digital_ink else None,
    }

    deliverer_sig_in = raw.get("deliverer_signature") if isinstance(raw.get("deliverer_signature"), dict) else {}
    deliverer_signature = {
        "signer_name": _trim(deliverer_sig_in.get("signer_name"), max_len=200) or deliverer_name,
        "signed_at": _trim(deliverer_sig_in.get("signed_at"), max_len=80) or delivered_raw,
        "signed_at_display": format_datetime_he_il(deliverer_sig_in.get("signed_at") or delivered_raw) or None,
        "image_data_url": _trim(deliverer_sig_in.get("image_data_url"), max_len=2_000_000)
        if signing_mode == "digital"
        else None,
    }

    prev_copies = prev.get("physical_copies") if isinstance(prev.get("physical_copies"), list) else []
    physical_copies = [c for c in prev_copies if isinstance(c, dict)]
    new_copies = raw.get("physical_copies") if isinstance(raw.get("physical_copies"), list) else []
    for item in new_copies:
        if isinstance(item, dict) and item.get("document_id"):
            physical_copies.append(item)

    print_meta = prev.get("print") if isinstance(prev.get("print"), dict) else {}
    if isinstance(raw.get("print"), dict):
        print_meta = {**print_meta, **raw["print"]}

    finalized = bool(raw.get("finalized"))
    out = {
        "status": status,
        "status_label": STATUS_LABEL_HE.get(status, status),
        "signing_mode": signing_mode,
        "signing_mode_label": "מסירה דיגיטלית" if signing_mode == "digital" else "מסירה פיזית",
        "method": method,
        "method_label": METHOD_LABEL_HE.get(method, method),
        "recipient": {
            "full_name": recipient_name,
            "type": recipient_type,
            "type_label": RECIPIENT_TYPE_LABEL_HE.get(recipient_type, recipient_type),
            "relationship": _trim(recipient_in.get("relationship"), max_len=200),
            "phone": _trim(recipient_in.get("phone"), max_len=40),
            "id_verification": _trim(recipient_in.get("id_verification"), max_len=40) or "not_applicable",
            "age_confirmed": recipient_in.get("age_confirmed")
            if isinstance(recipient_in.get("age_confirmed"), bool)
            else None,
            # Public-safe notes only (never internal tech notes).
            "notes": _trim(recipient_in.get("notes"), max_len=1000),
        },
        "location": {
            "address": address,
            "building": _trim(location_in.get("building"), max_len=80),
            "unit": _trim(location_in.get("unit"), max_len=80),
            "description": _trim(location_in.get("description"), max_len=400),
        },
        "delivered_at": delivered_raw,
        "delivered_at_display": format_datetime_he_il(delivered_raw) or None,
        "deliverer": {
            "user_id": deliverer_user_id,
            "full_name": deliverer_name,
            "role": _trim(deliverer_in.get("role"), max_len=80) or _trim(actor_role, max_len=80),
            "company": _trim(deliverer_in.get("company"), max_len=200) or _trim(company_name, max_len=200),
            "recorded_by_user_id": actor_id,
        },
        "recipient_signature": recipient_signature,
        "deliverer_signature": deliverer_signature,
        "refusal": refusal,
        "customer_remarks": _trim(raw.get("customer_remarks"), max_len=2000),
        "attempts": attempts,
        "physical_copies": physical_copies,
        "print": print_meta or None,
        "successful_delivery": status in SUCCESSFUL_DELIVERY,
        "legal_disclaimer_he": (
            "מסמך זה הוא תיעוד מסירה מסחרי/טכני של עבודה וציוד. "
            "אין לראות בו תעודת מסירה משפטית, תצהיר מסירה או הוכחת המצאה לפי דין. "
            "סריקה או צילום של טופס חתום אינם מהווים חתימה דיגיטלית מאומתת."
        ),
        "finalized": finalized,
        "finalized_at": _trim(raw.get("finalized_at"), max_len=80) or (_now_iso() if finalized else None),
        "updated_at": _now_iso(),
    }
    if needs_recipient and not recipient_name and status in SUCCESSFUL_DELIVERY:
        raise ApiError(400, "VALIDATION_ERROR", "מסירה מוצלחת דורשת שם מקבל", {"field": "recipient.full_name"})
    return out


def mark_physical_printed(delivery: dict[str, Any], *, actor_id: str) -> dict[str, Any]:
    """Print event: form issued for wet-ink signing — not a completed handover."""
    if delivery.get("finalized") is True:
        raise ApiError(409, "RESOURCE_STATE", "תעודת המסירה סופית — לא ניתן לערוך")
    mode = str(delivery.get("signing_mode") or "physical")
    if mode != "physical":
        delivery = {**delivery, "signing_mode": "physical", "signing_mode_label": "מסירה פיזית"}
    # Print alone is never completed — status is printed, then awaiting upload.
    status = "printed_for_physical"
    print_meta = {
        "printed_at": _now_iso(),
        "printed_at_display": format_datetime_he_il(_now_iso()),
        "printed_by": actor_id,
        "form_variant": "physical",
        "version": int((delivery.get("print") or {}).get("version") or 0) + 1
        if isinstance(delivery.get("print"), dict)
        else 1,
    }
    return {
        **delivery,
        "status": status,
        "status_label": STATUS_LABEL_HE[status],
        "signing_mode": "physical",
        "signing_mode_label": "מסירה פיזית",
        "print": print_meta,
        "successful_delivery": False,
        "updated_at": _now_iso(),
    }


def attach_physical_signed_copy(
    delivery: dict[str, Any],
    *,
    document_id: str,
    checksum: str,
    uploaded_by: str,
    original_filename: str | None = None,
    mime_type: str | None = None,
    notes: str | None = None,
    certificate_number: str | None = None,
) -> dict[str, Any]:
    """Require an uploaded original scan/photo before marking physically signed."""
    if delivery.get("finalized") is True:
        raise ApiError(409, "RESOURCE_STATE", "תעודת המסירה סופית — לא ניתן לערוך")
    doc_id = _trim(document_id, max_len=80)
    digest = _trim(checksum, max_len=128)
    if not doc_id:
        raise ApiError(400, "VALIDATION_ERROR", "חסר מזהה מסמך", {"field": "document_id"})
    if not digest or len(digest) < 32:
        raise ApiError(400, "VALIDATION_ERROR", "חסר hash של הקובץ", {"field": "checksum"})

    copies = delivery.get("physical_copies") if isinstance(delivery.get("physical_copies"), list) else []
    copies = [c for c in copies if isinstance(c, dict)]
    copies.append(
        {
            "id": str(uuid.uuid4()),
            "document_id": doc_id,
            "checksum": digest,
            "checksum_alg": "sha256",
            "uploaded_at": _now_iso(),
            "uploaded_at_display": format_datetime_he_il(_now_iso()),
            "uploaded_by": uploaded_by,
            "original_filename": _trim(original_filename, max_len=200),
            "mime_type": _trim(mime_type, max_len=120),
            "notes": _trim(notes, max_len=2000),
            "certificate_number": _trim(certificate_number, max_len=80),
            "document_kind": "physical_signed_handover",
            "authenticity_note_he": "עותק שהועלה — אינו חתימה דיגיטלית מאומתת",
        }
    )
    status = "physically_signed_uploaded"
    return {
        **delivery,
        "signing_mode": "physical",
        "signing_mode_label": "מסירה פיזית",
        "status": status,
        "status_label": STATUS_LABEL_HE[status],
        "physical_copies": copies,
        "successful_delivery": True,
        "updated_at": _now_iso(),
    }


def public_delivery_projection(delivery: dict[str, Any] | None) -> dict[str, Any] | None:
    """Strip internal-only fields for public certificate / PDF."""
    if not isinstance(delivery, dict) or not delivery:
        return None
    recipient = delivery.get("recipient") if isinstance(delivery.get("recipient"), dict) else {}
    location = delivery.get("location") if isinstance(delivery.get("location"), dict) else {}
    deliverer = delivery.get("deliverer") if isinstance(delivery.get("deliverer"), dict) else {}
    rsig = delivery.get("recipient_signature") if isinstance(delivery.get("recipient_signature"), dict) else {}
    dsig = delivery.get("deliverer_signature") if isinstance(delivery.get("deliverer_signature"), dict) else {}
    refusal = delivery.get("refusal") if isinstance(delivery.get("refusal"), dict) else None
    attempts = delivery.get("attempts") if isinstance(delivery.get("attempts"), list) else []

    return {
        "status": delivery.get("status"),
        "status_label": delivery.get("status_label") or STATUS_LABEL_HE.get(str(delivery.get("status") or ""), None),
        "method": delivery.get("method"),
        "method_label": delivery.get("method_label") or METHOD_LABEL_HE.get(str(delivery.get("method") or ""), None),
        "recipient": {
            "full_name": recipient.get("full_name"),
            "type": recipient.get("type"),
            "type_label": recipient.get("type_label"),
            "relationship": recipient.get("relationship"),
            "phone": recipient.get("phone"),
            "notes": recipient.get("notes"),
        },
        "location": {
            "address": location.get("address"),
            "building": location.get("building"),
            "unit": location.get("unit"),
            "description": location.get("description"),
        },
        "delivered_at": delivery.get("delivered_at"),
        "delivered_at_display": delivery.get("delivered_at_display")
        or format_datetime_he_il(delivery.get("delivered_at"))
        or None,
        "deliverer": {
            "full_name": deliverer.get("full_name"),
            "role": deliverer.get("role"),
            "company": deliverer.get("company"),
        },
        "recipient_signature": {
            "signer_name": rsig.get("signer_name"),
            "signed_at_display": rsig.get("signed_at_display")
            or format_datetime_he_il(rsig.get("signed_at"))
            or None,
            "image_data_url": rsig.get("image_data_url"),
            "refused": bool(rsig.get("refused")),
            "confirmation_text": rsig.get("confirmation_text"),
        },
        "deliverer_signature": {
            "signer_name": dsig.get("signer_name"),
            "signed_at_display": dsig.get("signed_at_display")
            or format_datetime_he_il(dsig.get("signed_at"))
            or None,
            "image_data_url": dsig.get("image_data_url"),
        },
        "refusal": refusal,
        "customer_remarks": delivery.get("customer_remarks"),
        "attempts": [
            {
                "at_display": a.get("at_display") or format_datetime_he_il(a.get("at")),
                "address": a.get("address"),
                "result": a.get("result"),
                "reason": a.get("reason"),
                "deliverer_name": a.get("deliverer_name"),
            }
            for a in attempts
            if isinstance(a, dict)
        ],
        "successful_delivery": bool(delivery.get("successful_delivery")),
        "legal_disclaimer_he": delivery.get("legal_disclaimer_he"),
        "signing_mode": delivery.get("signing_mode"),
        "signing_mode_label": delivery.get("signing_mode_label"),
        "print": {
            "printed_at_display": (delivery.get("print") or {}).get("printed_at_display")
            if isinstance(delivery.get("print"), dict)
            else None,
            "form_variant": (delivery.get("print") or {}).get("form_variant")
            if isinstance(delivery.get("print"), dict)
            else None,
        }
        if isinstance(delivery.get("print"), dict)
        else None,
        "physical_copies": [
            {
                "uploaded_at_display": c.get("uploaded_at_display"),
                "original_filename": c.get("original_filename"),
                "checksum": c.get("checksum"),
                "authenticity_note_he": c.get("authenticity_note_he"),
                "document_id": c.get("document_id"),
            }
            for c in (delivery.get("physical_copies") or [])
            if isinstance(c, dict)
        ],
    }
