"""Canonical money / date formatters for customer documents."""

from __future__ import annotations

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

_LRI = "\u2066"
_PDI = "\u2069"
_IL_TZ = ZoneInfo("Asia/Jerusalem")


_HE_MONTHS_SHORT = (
    "",
    "ינו׳",
    "פבר׳",
    "מרץ",
    "אפר׳",
    "מאי",
    "יוני",
    "יולי",
    "אוג׳",
    "ספט׳",
    "אוק׳",
    "נוב׳",
    "דצמ׳",
)


def format_money(amount: object, currency: str = "ILS", *, locale: str = "he-IL") -> str:
    """Canonical document money presentation: ``1,250.00 ₪`` with LTR isolation."""
    del locale  # reserved for future multi-locale; ILS/he-IL is product default
    try:
        value = float(amount or 0)
    except (TypeError, ValueError):
        value = 0.0
    raw = f"{value:,.2f}"
    if currency == "ILS":
        return f"{_LRI}{raw}{_PDI} ₪"
    return f"{_LRI}{raw} {currency}{_PDI}"


def format_money_public(amount: object, currency: str = "ILS") -> str:
    """Public quote money — matches web ``formatMoney``: drop ``.00`` for whole amounts."""
    try:
        value = float(amount or 0)
    except (TypeError, ValueError):
        value = 0.0
    rounded = round(value * 100) / 100
    whole = abs(rounded - round(rounded)) < 0.001
    if whole:
        raw = f"{int(round(rounded)):,}"
    else:
        raw = f"{rounded:,.2f}"
    if currency == "ILS":
        return f"{_LRI}{raw}{_PDI} ₪"
    return f"{_LRI}{raw} {currency}{_PDI}"


def format_date_he(value: object) -> str:
    """Customer-facing date: ``05.09.2026`` (LTR-isolated)."""
    raw = str(value or "").strip()
    if len(raw) >= 10 and raw[4] == "-" and raw[7] == "-":
        y, m, d = raw[:10].split("-")
        return f"{_LRI}{d}.{m}.{y}{_PDI}"
    if raw:
        return f"{_LRI}{raw[:10]}{_PDI}"
    return ""


def format_date_he_public(value: object) -> str:
    """Public quote date — matches web ``formatDay``: ``5 בספט׳ 2026``."""
    raw = str(value or "").strip()
    if len(raw) >= 10 and raw[4] == "-" and raw[7] == "-":
        y, m, d = raw[:10].split("-")
        try:
            month = int(m)
            day = int(d)
        except ValueError:
            return format_date_he(value)
        label = _HE_MONTHS_SHORT[month] if 1 <= month <= 12 else m
        return f"{day} ב{label} {y}"
    return format_date_he(value)


def format_datetime_he_il(value: object) -> str:
    """Customer-facing datetime in Asia/Jerusalem: ``05.12.2026 | 01:57`` (LTR-isolated)."""
    raw = str(value or "").strip()
    if not raw:
        return ""
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return format_date_he(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    local = dt.astimezone(_IL_TZ)
    return f"{_LRI}{local.strftime('%d.%m.%Y')} | {local.strftime('%H:%M')}{_PDI}"
