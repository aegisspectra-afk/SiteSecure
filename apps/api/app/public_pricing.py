"""Public pricing payload — mirrors packages/authz catalog & public-pricing.ts (C1/P0)."""

from __future__ import annotations

from typing import Any

from .authz.catalog import load_catalog
from .authz.pricing import (
    billing_public,
    plan_allows_extra_seats,
    plan_display_base_ils,
    plan_regular_base_ils,
)

ORDERED_KEYS = ("free", "pro", "business", "enterprise")

CAPABILITY_ROWS: list[dict[str, str]] = [
    {"key": "quota_display", "label_he": "הצעות בחודש"},
    {"key": "storage_gb", "label_he": "אחסון"},
    {"key": "max_members", "label_he": "משתמשי משרד"},
    {"key": "quotes.alternatives", "label_he": "חלופות לוועד בית"},
    {"key": "branding.custom_handover", "label_he": "תעודת מסירה במותג שלך"},
    {"key": "comms.whatsapp", "label_he": "שיתוף בוואטסאפ"},
    {"key": "quotes.sales_tracking", "label_he": "מעקב מכירה"},
    {"key": "field.technicians", "label_he": "טכנאים בשטח"},
    {"key": "jobs.checklist", "label_he": "צ׳קליסט וחתימה"},
    {"key": "sites.dossier", "label_he": "תיק אתר"},
    {"key": "service.reminders", "label_he": "תזכורות שירות"},
    {"key": "quotes.profitability", "label_he": "רווחיות להצעות"},
]


def _billing_from_data(data: dict[str, Any]) -> dict[str, Any]:
    raw = data.get("billing_public") or {}
    base = billing_public()
    tiers = raw.get("extra_seat_tiers")
    if not isinstance(tiers, list) or not tiers:
        tiers = base["extra_seat_tiers"]
    pro_launch = bool(raw["pro_launch_active"]) if "pro_launch_active" in raw else bool(base["pro_launch_active"])
    return {
        "currency": raw.get("currency") or base["currency"],
        "vat_note_he": raw.get("vat_note_he") or base["vat_note_he"],
        "pro_launch_active": pro_launch,
        "extra_seat_tiers": tiers,
        # Deprecated: kept at 0 for backward-compatible older readers (matches public-pricing.ts).
        "annual_bonus_months": 0,
    }


def _display_base_from_plan(plan: dict[str, Any], *, pro_launch_active: bool) -> int | None:
    commercial = plan.get("commercial") or {}
    if commercial.get("custom_pricing"):
        return None
    monthly = commercial.get("monthly_ils_before_vat")
    if monthly is None:
        return None
    if pro_launch_active and commercial.get("launch_monthly_ils_before_vat") is not None:
        return int(commercial["launch_monthly_ils_before_vat"])
    return int(monthly)


def _regular_base_from_plan(plan: dict[str, Any]) -> int | None:
    commercial = plan.get("commercial") or {}
    if commercial.get("custom_pricing"):
        return None
    monthly = commercial.get("monthly_ils_before_vat")
    return None if monthly is None else int(monthly)


def _allows_extra_seats_from_plan(plan: dict[str, Any]) -> bool:
    key = (plan.get("key") or "").strip()
    if key in {"free", "solo", "enterprise"}:
        return False
    commercial = plan.get("commercial") or {}
    if "allows_extra_seats" in commercial and commercial.get("allows_extra_seats") is not None:
        return bool(commercial.get("allows_extra_seats"))
    return key in {"pro", "business"}


def build_public_pricing_payload(catalog: dict[str, Any] | None = None) -> dict[str, Any]:
    if catalog is None:
        data = load_catalog()
        billing = {**billing_public(), "annual_bonus_months": 0}
        use_helpers = True
    else:
        data = catalog
        billing = _billing_from_data(data)
        use_helpers = False

    plans_by_key = {p["key"]: p for p in data.get("plans") or []}
    out_plans = []
    for key in ORDERED_KEYS:
        plan = plans_by_key.get(key)
        if not plan:
            continue
        commercial = plan.get("commercial") or {}
        if use_helpers:
            display_base = plan_display_base_ils(key)
            regular_base = plan_regular_base_ils(key)
            allows_extras = plan_allows_extra_seats(key)
        else:
            display_base = _display_base_from_plan(
                plan, pro_launch_active=bool(billing["pro_launch_active"])
            )
            regular_base = _regular_base_from_plan(plan)
            allows_extras = _allows_extra_seats_from_plan(plan)

        out_plans.append(
            {
                "key": plan["key"],
                "label_he": plan.get("label_he") or plan["key"],
                "limits": plan.get("limits") or {},
                "capabilities": plan.get("capabilities") or {},
                "commercial": commercial,
                "display_monthly_ils_before_vat": display_base,
                "regular_monthly_ils_before_vat": regular_base,
                "allows_extra_seats": allows_extras,
            }
        )
    return {
        "billing": billing,
        "plans": out_plans,
        "comparison_rows": CAPABILITY_ROWS,
    }
