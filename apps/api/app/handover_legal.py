"""Handover legal declarations — central template catalog + immutable snapshots.

Platform-level built-in versions live in code (no cloud migration required).
Workspaces may override via workspace_settings.handover.legal (local jsonb).

Only an ``approved`` version may be marked active for commercial use.
Until legal counsel approves, certificates use the pending draft and must not
claim legal approval. Snapshots freeze the exact text into each certificate.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Any

TEMPLATE_ID = "handover_declarations"

STATUS_DRAFT = "draft"
STATUS_PENDING = "pending_legal_review"
STATUS_APPROVED = "approved"
STATUS_ARCHIVED = "archived"

STATUSES = frozenset({STATUS_DRAFT, STATUS_PENDING, STATUS_APPROVED, STATUS_ARCHIVED})

# Preliminary counsel-pending text for product development only.
_SECTIONS_V1: list[dict[str, str]] = [
    {
        "id": "provider_identity",
        "heading": "סעיף 1 – זהות נותן השירות",
        "body": (
            "העבודה, ההתקנה, אספקת הציוד והשירותים המתוארים בתעודת מסירה זו בוצעו על ידי "
            "העסק או בעל המקצוע שפרטיו מופיעים בעמוד הראשון (להלן: \"נותן השירות\").\n\n"
            "נותן השירות הוא הגורם המבצע את העבודה והמתקשר עם הלקוח בנוגע לאספקת הציוד, "
            "התקנתו ומתן השירותים, בהתאם להסכמות בין הצדדים ולהוראות הדין."
        ),
    },
    {
        "id": "receipt_confirmation",
        "heading": "סעיף 2 – אישור קבלת העבודה והציוד",
        "body": (
            "חתימת הלקוח או המקבל המורשה על תעודה זו מעידה על קבלת העבודה, הציוד והמסמכים "
            "המפורטים בה, בכפוף להערות, להסתייגויות ולליקויים שתועדו במסמך.\n\n"
            "האישור מתייחס לקבלת העבודה והציוד בפועל, ואינו מהווה ויתור על זכויות הלקוח על פי דין "
            "או על טענות הנוגעות לליקויים נסתרים, פגמים או התחייבויות שלא קוימו."
        ),
    },
    {
        "id": "warranty_service",
        "heading": "סעיף 3 – אחריות ושירות",
        "body": (
            "האחריות לציוד ולעבודה היא בהתאם לתנאים, לתקופות ולהתחייבויות שנמסרו ללקוח על ידי "
            "נותן השירות או היצרן, כפי שמפורט בעמוד הראשון או במסמכי האחריות המצורפים.\n\n"
            "לצורך שירות, תיקונים, בירורים או מימוש אחריות, יש לפנות לנותן השירות שפרטיו מופיעים "
            "בתעודה.\n\n"
            "אין בתעודה זו כדי לגרוע מזכויות הלקוח על פי דין."
        ),
    },
    {
        "id": "site_secure_role",
        "heading": "סעיף 4 – תפקידה של SITE SECURE",
        "body": (
            "SITE SECURE היא פלטפורמה טכנולוגית לניהול תהליכי עבודה, התקנות, ציוד, מסמכים "
            "ותיעוד מסירות.\n\n"
            "כאשר נותן השירות משתמש בפלטפורמה לצורך הפקת תעודת מסירה, המסמך מתעד את הפרטים "
            "שהוזנו למערכת ואת פעולת המסירה כפי שתועדה על ידי נותן השירות.\n\n"
            "SITE SECURE אינה הגורם המבצע את ההתקנה או מוסר את הציוד ללקוח, ואינה מחליפה את "
            "נותן השירות בהתחייבויותיו כלפי הלקוח.\n\n"
            "התחייבויות נותן השירות כלפי הלקוח נשארות באחריותו, בהתאם להסכמות ולדין.\n\n"
            "אין באמור כדי לגרוע מאחריות שעשויה לחול על מפעילת SITE SECURE מכוח הדין או בגין "
            "שירותיה שלה."
        ),
    },
    {
        "id": "documentation_signatures",
        "heading": "סעיף 5 – תיעוד וחתימות",
        "body": (
            "תעודה זו עשויה להיחתם באופן ידני או אלקטרוני.\n\n"
            "המערכת שומרת תיעוד של פרטי המסמך, מועד הפקתו, גרסתו ואופן אישורו, בהתאם למנגנון "
            "התיעוד המופעל בה.\n\n"
            "חתימה או אישור במסמך מתייחסים לתוכן ולפעולה שאושרו בפועל."
        ),
    },
    {
        "id": "remarks",
        "heading": "סעיף 6 – הערות והסתייגויות",
        "body": (
            "כל הערה, הסתייגות או ליקוי שנרשמו בעמוד הראשון של תעודה זו מהווים חלק מתיעוד המסירה.\n\n"
            "המסמך כולל שני עמודים ויש לקרוא אותם יחד."
        ),
    },
]

BUILTIN_VERSIONS: list[dict[str, Any]] = [
    {
        "template_id": TEMPLATE_ID,
        "version": "1.0.0-draft",
        "status": STATUS_PENDING,
        "effective_from": "2026-12-05",
        "title_he": "הצהרות, תנאי מסירה והבהרות",
        "sections": deepcopy(_SECTIONS_V1),
        "disclaimer_he": (
            "נוסח ראשוני לפיתוח בלבד — ממתין לאישור עורך דין לפני שימוש מסחרי. "
            "אין לראות בנוסח זה נוסח משפטי מאושר."
        ),
        "changed_by": "system",
        "changed_at": "2026-12-05T00:00:00+00:00",
        "change_note": "Initial dual-page handover declarations draft",
    }
]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _normalize_version(raw: dict[str, Any]) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    version = str(raw.get("version") or "").strip()
    status = str(raw.get("status") or STATUS_DRAFT).strip()
    if not version or status not in STATUSES:
        return None
    sections_in = raw.get("sections") if isinstance(raw.get("sections"), list) else []
    sections: list[dict[str, str]] = []
    for item in sections_in:
        if not isinstance(item, dict):
            continue
        heading = str(item.get("heading") or "").strip()
        body = str(item.get("body") or "").strip()
        if not heading or not body:
            continue
        sections.append(
            {
                "id": str(item.get("id") or f"sec_{len(sections)+1}")[:80],
                "heading": heading[:300],
                "body": body[:12000],
            }
        )
    if not sections:
        return None
    return {
        "template_id": str(raw.get("template_id") or TEMPLATE_ID),
        "version": version[:40],
        "status": status,
        "effective_from": str(raw.get("effective_from") or "")[:40] or None,
        "title_he": str(raw.get("title_he") or "הצהרות, תנאי מסירה והבהרות")[:200],
        "sections": sections,
        "disclaimer_he": str(raw.get("disclaimer_he") or "").strip()[:2000] or None,
        "changed_by": str(raw.get("changed_by") or "")[:80] or None,
        "changed_at": str(raw.get("changed_at") or "")[:80] or None,
        "change_note": str(raw.get("change_note") or "")[:500] or None,
    }


def list_builtin_versions() -> list[dict[str, Any]]:
    return [deepcopy(v) for v in BUILTIN_VERSIONS]


def workspace_legal_config(settings_row: dict[str, Any] | None) -> dict[str, Any]:
    """Read workspace_settings.handover.legal overlay (optional)."""
    if not isinstance(settings_row, dict):
        return {}
    handover = settings_row.get("handover")
    if not isinstance(handover, dict):
        # allow branding-adjacent local key
        branding = settings_row.get("branding") if isinstance(settings_row.get("branding"), dict) else {}
        handover = branding.get("handover") if isinstance(branding.get("handover"), dict) else {}
    legal = handover.get("legal") if isinstance(handover, dict) else None
    return legal if isinstance(legal, dict) else {}


def catalog_versions(settings_row: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Merged catalog: workspace versions (if any) + builtins (archived duplicates skipped)."""
    cfg = workspace_legal_config(settings_row)
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    raw_list = cfg.get("versions") if isinstance(cfg.get("versions"), list) else []
    for item in raw_list:
        norm = _normalize_version(item)
        if not norm or norm["version"] in seen:
            continue
        seen.add(norm["version"])
        out.append(norm)
    for item in BUILTIN_VERSIONS:
        if item["version"] in seen:
            continue
        seen.add(item["version"])
        out.append(deepcopy(item))
    return out


def resolve_active_version(settings_row: dict[str, Any] | None = None) -> dict[str, Any]:
    """Pick active legal version.

    Preference: workspace active_version if approved → latest approved → pending draft builtin.
    """
    cfg = workspace_legal_config(settings_row)
    versions = catalog_versions(settings_row)
    by_ver = {v["version"]: v for v in versions}
    active_id = str(cfg.get("active_version") or "").strip()
    if active_id and active_id in by_ver and by_ver[active_id]["status"] == STATUS_APPROVED:
        return deepcopy(by_ver[active_id])
    approved = [v for v in versions if v["status"] == STATUS_APPROVED]
    if approved:
        # Prefer explicit effective_from then version string.
        approved.sort(key=lambda v: (str(v.get("effective_from") or ""), v["version"]), reverse=True)
        return deepcopy(approved[0])
    # Development fallback — never mark as approved.
    pending = [v for v in versions if v["status"] == STATUS_PENDING]
    if pending:
        return deepcopy(pending[0])
    return deepcopy(BUILTIN_VERSIONS[0])


def snapshot_legal_template(
    version: dict[str, Any] | None = None,
    *,
    settings_row: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Freeze a legal template for embedding into a certificate (immutable thereafter)."""
    src = version or resolve_active_version(settings_row)
    approved = src.get("status") == STATUS_APPROVED
    return {
        "template_id": src.get("template_id") or TEMPLATE_ID,
        "version": src.get("version"),
        "status": src.get("status"),
        "approved": approved,
        "title_he": src.get("title_he"),
        "sections": deepcopy(src.get("sections") or []),
        "disclaimer_he": src.get("disclaimer_he"),
        "effective_from": src.get("effective_from"),
        "snapshotted_at": _now_iso(),
        "page_label_he": "עמוד 2 — הצהרות ותנאים",
        "requires_legal_review": not approved,
    }


def public_legal_projection(snapshot: dict[str, Any] | None) -> dict[str, Any] | None:
    if not isinstance(snapshot, dict) or not snapshot:
        return None
    return {
        "template_id": snapshot.get("template_id"),
        "version": snapshot.get("version"),
        "status": snapshot.get("status"),
        "approved": bool(snapshot.get("approved")),
        "requires_legal_review": bool(snapshot.get("requires_legal_review") or not snapshot.get("approved")),
        "title_he": snapshot.get("title_he"),
        "sections": [
            {
                "id": s.get("id"),
                "heading": s.get("heading"),
                "body": s.get("body"),
            }
            for s in (snapshot.get("sections") or [])
            if isinstance(s, dict)
        ],
        "disclaimer_he": snapshot.get("disclaimer_he"),
        "page_label_he": snapshot.get("page_label_he") or "עמוד 2 — הצהרות ותנאים",
    }
