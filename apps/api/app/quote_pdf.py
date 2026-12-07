"""Production quote PDF — A4 RTL commercial export of the Quote Document model.

Not the primary customer UX (that is /q/{token}). This file is the official
export of the same public payload: hierarchy, lines, totals, terms, approval.
"""

from __future__ import annotations

import base64
import re
from io import BytesIO
from pathlib import Path

from fpdf import FPDF
from fpdf.enums import TableCellFillMode, XPos, YPos
from fpdf.fonts import FontFace

from .documents.formatters import format_date_he, format_date_he_public, format_money, format_money_public

FONTS_DIR = Path(__file__).resolve().parent / "assets" / "fonts"
FONT_REGULAR = FONTS_DIR / "DejaVuSans.ttf"
FONT_BOLD = FONTS_DIR / "DejaVuSans-Bold.ttf"

_LRI = "\u2066"
_PDI = "\u2069"
_NBH = "\u2011"  # non-breaking hyphen — keep SKUs intact

# Calm enterprise palette — workspace brandPrimary overrides ACCENT when set
INK = (22, 32, 42)
MUTED = (100, 112, 125)
LINE = (220, 226, 234)
ACCENT = (28, 78, 128)
ACCENT_SOFT = (236, 243, 250)
SURFACE = (248, 250, 252)
WHITE = (255, 255, 255)
TOTAL_BG = (28, 78, 128)
SUCCESS = (15, 118, 78)
SUCCESS_SOFT = (232, 246, 239)

_SOURCE_META_RE = re.compile(
    r"חיצונית|מקור\s*:|external\s*quote|imported",
    re.IGNORECASE,
)
_SOURCE_NUM_RE = re.compile(r"מס[׳'`]?\s*\d+")


OPTIONAL_LINE_PREFIX = "(אופציונלי – לא כלול בסה״כ)"

def _txt(value: object) -> str:
    return str(value or "").strip()


_SIG_DATA_URL_RE = re.compile(
    r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE | re.DOTALL,
)


def _signature_image_bytes(signature: dict) -> bytes | None:
    captured = signature.get("captured") if isinstance(signature.get("captured"), dict) else {}
    data_url = _txt(captured.get("image_data_url"))
    match = _SIG_DATA_URL_RE.match(data_url)
    if not match:
        return None
    try:
        return base64.b64decode(re.sub(r"\s+", "", match.group(2)), validate=False)
    except Exception:
        return None


def _ltr(value: object) -> str:
    text = _txt(value)
    if not text:
        return ""
    return f"{_LRI}{text}{_PDI}"


def _sku_ltr(value: object) -> str:
    """LTR isolate + non-breaking hyphens so SKUs do not wrap mid-token."""
    text = _txt(value)
    if not text:
        return ""
    return _ltr(text.replace("-", _NBH))


def _money(value: object, currency: str = "ILS") -> str:
    return format_money(value, currency)


def _money_cell(value: object, currency: str = "ILS") -> str:
    """Zero prices read as included — ₪0.00 looks unfinished to customers."""
    try:
        amount = float(value or 0)
    except (TypeError, ValueError):
        amount = 0.0
    if abs(amount) < 0.005:
        return "כלול"
    return _money(amount, currency)


def _qty_plain(value: object) -> str:
    try:
        amount = float(value or 0)
    except (TypeError, ValueError):
        return _txt(value)
    if amount == int(amount):
        return str(int(amount))
    return f"{amount:g}"


def _qty(value: object) -> str:
    text = _qty_plain(value)
    return _ltr(text) if text else ""


def _pct(value: object) -> str:
    """Percent label with sign inside LTR isolate so RTL cells do not render as `%5`."""
    plain = _qty_plain(value)
    if not plain:
        return ""
    return _ltr(f"{plain}%")


def _date_he(value: object) -> str:
    return format_date_he(value)


def _filename(number: object) -> str:
    raw = _txt(number) or "QUOTE"
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in raw)
    return f"SITE-SECURE-QUOTE-{safe}.pdf"


def _resolve_fonts() -> tuple[Path, Path]:
    if FONT_REGULAR.exists() and FONT_BOLD.exists():
        return FONT_REGULAR, FONT_BOLD
    raise FileNotFoundError("PDF fonts missing: app/assets/fonts/DejaVuSans*.ttf")


def _is_source_meta(text: str) -> bool:
    t = _txt(text)
    if not t:
        return False
    return bool(_SOURCE_META_RE.search(t) or _SOURCE_NUM_RE.search(t))


def _split_intro(document: dict) -> tuple[str, str]:
    """Primary title + customer lead. Import provenance is dropped, not shown."""
    title = _txt(document.get("title"))
    summary = _txt(document.get("summary"))
    key_points = _txt(document.get("key_points"))

    def take(raw: str) -> str | None:
        if not raw or _is_source_meta(raw):
            return None
        return raw

    summary_kept = take(summary)
    kp_kept = take(key_points)
    lead = summary_kept or ""
    if kp_kept and kp_kept != lead:
        lead = f"{lead}\n{kp_kept}".strip() if lead else kp_kept
    if lead and title and lead == title:
        lead = ""
    return title, lead


def _scrub_internal(document: dict) -> dict:
    banned = {
        "cost_total",
        "margin_amount",
        "margin_percent",
        "internal_notes",
        "cost",
        "gross_profit",
        "gp",
        "validation",
        "gaps",
        "audit",
    }
    out = {k: v for k, v in document.items() if k not in banned}
    items = []
    for item in out.get("items") or []:
        if not isinstance(item, dict):
            continue
        items.append({k: v for k, v in item.items() if k not in banned})
    out["items"] = items
    alts = []
    for alt in out.get("alternatives") or []:
        if not isinstance(alt, dict):
            continue
        alts.append({k: v for k, v in alt.items() if k not in banned})
    if "alternatives" in out:
        out["alternatives"] = alts
    return out


def _status_he(status: object) -> str:
    mapping = {
        "draft": "טיוטה",
        "sent": "נשלחה",
        "viewed": "נצפתה",
        "approved": "אושרה",
        "rejected": "נדחתה",
        "expired": "פג תוקף",
        "cancelled": "בוטלה",
        "superseded": "הוחלפה",
    }
    return mapping.get(_txt(status), "")


class QuotePdf(FPDF):
    def __init__(
        self,
        *,
        brand: str,
        number: str,
        footer_bits: str = "",
        accent: tuple[int, int, int] = ACCENT,
        show_page_numbers: bool = True,
    ) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self._brand = brand
        self._number = number
        self._footer_bits = footer_bits
        self._accent = accent
        self._show_page_numbers = show_page_numbers
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(16, 16, 16)
        regular, bold = _resolve_fonts()
        self.add_font("Doc", style="", fname=str(regular))
        self.add_font("Doc", style="B", fname=str(bold))
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")
        self.alias_nb_pages()

    def header(self) -> None:
        # Thin brand accent rule — restrained, not a banner
        self.set_fill_color(*self._accent)
        self.rect(0, 0, self.w, 1.6, style="F")
        if self.page_no() <= 1:
            self.set_y(12)
            return
        self.set_y(8)
        self.set_draw_color(*LINE)
        self.set_line_width(0.35)
        self.line(self.l_margin, 12, self.l_margin + self.epw, 12)
        self.set_font("Doc", size=8)
        self.set_text_color(*MUTED)
        self.set_y(13)
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")
        self.cell(self.epw * 0.55, 5, text=self._brand, align="R")
        self.set_text_shaping(False)
        self.cell(
            self.epw * 0.45,
            5,
            text=_ltr(self._number),
            align="L",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")
        self.ln(3)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_draw_color(*LINE)
        self.set_line_width(0.3)
        self.line(self.l_margin, self.get_y(), self.l_margin + self.epw, self.get_y())
        self.ln(1.5)
        self.set_font("Doc", size=7.5)
        self.set_text_color(*MUTED)
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")
        left = self._footer_bits or (self._brand if self._footer_bits != "" else "")
        width_left = self.epw * 0.72 if self._show_page_numbers else self.epw
        if left:
            self.cell(width_left, 5, text=left, align="R")
        elif self._show_page_numbers:
            self.cell(width_left, 5, text="", align="R")
        if self._show_page_numbers:
            # Keep RTL shaping on — disabling it letter-reverses Hebrew ("דומע"/"ךותמ").
            # Digits + {nb} alias stay LTR via unicode isolates; {nb} must remain literal for FPDF.
            pages = f"עמוד {_ltr(self.page_no())} מתוך {_ltr('{nb}')}"
            self.cell(self.epw * 0.28, 5, text=pages, align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        else:
            self.ln(5)
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")


def _logo_image_bytes(company: dict) -> bytes | None:
    raw_b64 = _txt(company.get("logo_bytes_b64"))
    if not raw_b64:
        return None
    try:
        return base64.b64decode(raw_b64)
    except Exception:
        return None


def _hex_rgb(value: object, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    primary = _txt(value)
    if primary.startswith("#") and len(primary) == 7:
        try:
            return tuple(int(primary[i : i + 2], 16) for i in (1, 3, 5))  # type: ignore[return-value]
        except ValueError:
            return fallback
    return fallback


def _draw_logo(pdf: QuotePdf, company: dict, *, max_w_mm: float = 38.0, max_h_mm: float = 14.0) -> float:
    """Draw logo preserving aspect ratio. Returns height used (mm)."""
    data = _logo_image_bytes(company)
    if not data:
        return 0.0
    try:
        x = pdf.l_margin + pdf.epw - max_w_mm
        y = pdf.get_y()
        pdf.image(BytesIO(data), x=x, y=y, w=max_w_mm, h=max_h_mm, keep_aspect_ratio=True)
        return max_h_mm
    except TypeError:
        # Older fpdf without keep_aspect_ratio
        try:
            pdf.image(BytesIO(data), x=x, y=y, h=max_h_mm)
            return max_h_mm
        except Exception:
            return 0.0
    except Exception:
        return 0.0


def _font(pdf: QuotePdf, *, size: float = 10, bold: bool = False) -> None:
    pdf.set_font("Doc", style="B" if bold else "", size=size)


def _right_text(pdf: QuotePdf, text: str, *, size: float = 10, bold: bool = False, h: float = 5.5) -> None:
    text = _txt(text)
    if not text:
        return
    _font(pdf, size=size, bold=bold)
    pdf.set_x(pdf.l_margin)
    pdf.multi_cell(pdf.epw, h, text=text, align="R")


def _section_label(pdf: QuotePdf, title: str) -> None:
    pdf.ln(1.5)
    pdf.set_fill_color(*ACCENT_SOFT)
    pdf.set_text_color(*ACCENT)
    _font(pdf, size=9.5, bold=True)
    pdf.set_x(pdf.l_margin)
    pdf.cell(pdf.epw, 6.5, text=title, align="R", fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_text_color(*INK)
    pdf.ln(1)


def _card(pdf: QuotePdf, title: str, body: str) -> None:
    text = _txt(body)
    if not text:
        return
    lines = [ln.strip() for ln in text.replace("\r", "").split("\n") if ln.strip()]
    line_h = 4.6
    needed = 9 + max(1, len(lines)) * line_h + 2
    _ensure_space(pdf, needed)
    pdf.set_fill_color(*SURFACE)
    pdf.set_draw_color(*LINE)
    pdf.set_line_width(0.3)
    pdf.set_x(pdf.l_margin)
    pdf.set_text_color(*ACCENT)
    _font(pdf, size=9, bold=True)
    pdf.cell(pdf.epw, 6, text=title, align="R", fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_text_color(*INK)
    _font(pdf, size=9)
    for ln in lines:
        bullet = f"• {ln}" if len(lines) > 1 else ln
        pdf.set_x(pdf.l_margin + 1)
        pdf.multi_cell(pdf.epw - 2, line_h, text=bullet, align="R")
    pdf.ln(1.5)
    pdf.set_draw_color(*LINE)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + pdf.epw, pdf.get_y())
    pdf.ln(2)


def _ensure_space(pdf: QuotePdf, needed: float) -> None:
    if pdf.get_y() + needed > pdf.page_break_trigger:
        pdf.add_page()


def _line_description(item: dict) -> str:
    """Human title only — SKU lives in its own column."""
    name = _txt(item.get("name"))
    desc = _txt(item.get("description"))
    sku = _txt(item.get("sku"))
    if sku and sku in desc:
        desc = desc.replace(sku, "").replace("  ", " ").strip(" -–—|/")
    if desc and name and desc != name and name not in desc:
        primary = desc
        secondary = name
    else:
        primary = desc or name or "—"
        secondary = ""
    parts = [primary]
    if secondary and secondary not in primary:
        parts.append(secondary)
    return "\n".join(p for p in parts if p)


def render_quote_pdf(document: dict, *, presentation: str | None = None) -> tuple[bytes, str]:
    """Render A4 quote PDF.

    ``presentation``:
      - ``public`` — match customer web QuoteDocument (מאת/עבור, no SKU, summary strip)
      - ``staff`` — internal/export letterhead (default)
    """
    document = _scrub_internal(document)
    company = document.get("company") or {}
    customer = document.get("customer") or {}
    site = document.get("site") or {}
    tpl = document.get("pdf_template") if isinstance(document.get("pdf_template"), dict) else {}

    raw_presentation = (
        presentation
        or document.get("_document_presentation")
        or document.get("document_presentation")
        or "staff"
    )
    is_public = str(raw_presentation).strip().lower() == "public"

    def _flag(key: str, default: bool = True) -> bool:
        if key not in tpl:
            return default
        return bool(tpl.get(key))

    brand = _txt(company.get("brand_name") or company.get("display_name") or company.get("name")) or "—"
    legal = _txt(company.get("legal_name") or company.get("name"))
    number = _txt(document.get("number")) or "—"
    version = document.get("version") or 1
    currency = _txt(document.get("currency")) or "ILS"
    status = _txt(document.get("status"))
    status_label = _status_he(status)
    title, lead = _split_intro(document)

    money_fmt = format_money_public if is_public else format_money
    date_fmt = format_date_he_public if is_public else format_date_he

    def money(value: object, cur: str | None = None) -> str:
        return money_fmt(value, cur or currency)

    def money_cell(value: object, cur: str | None = None) -> str:
        try:
            amount = float(value or 0)
        except (TypeError, ValueError):
            amount = 0.0
        if abs(amount) < 0.005:
            return "כלול"
        return money(amount, cur)

    def date_he(value: object) -> str:
        return date_fmt(value)

    use_company_colors = _flag("useCompanyColors", True) and not _flag("overrideColors", False)
    if use_company_colors:
        accent = _hex_rgb(company.get("brand_primary"), ACCENT)
    else:
        accent = _hex_rgb(tpl.get("primaryColor") or company.get("brand_primary"), ACCENT)
    accent_soft = (
        min(255, accent[0] + 208),
        min(255, accent[1] + 165),
        min(255, accent[2] + 122),
    )
    total_bg = accent

    customer_name = _txt(customer.get("display_name"))
    site_name = _txt(site.get("name") or document.get("project_name"))
    raw_addr = site.get("address")
    if isinstance(raw_addr, dict):
        addr_from_site = raw_addr.get("line") or raw_addr.get("formatted")
    else:
        addr_from_site = raw_addr
    site_addr = _txt(document.get("project_address") or addr_from_site)
    if site_name and title and site_name == title:
        site_name = ""
    system_summary = _txt(document.get("system_summary"))
    company_phone = _txt(company.get("phone"))
    company_email = _txt(company.get("email"))
    customer_phone = _txt(customer.get("phone"))
    bn_label = _txt(company.get("business_number_label")) or "ח.פ."
    bn_value = _txt(company.get("business_number"))

    show_footer_id = _flag("footerCompanyIdentity", True)
    footer_bits = (
        " · ".join(
            p
            for p in (
                legal or brand,
                (
                    f"{bn_label} {_ltr(bn_value)}"
                    if bn_value and _flag("showBusinessNumber", True)
                    else ""
                ),
                company_phone if _flag("headerContact", True) else "",
                company_email if _flag("headerContact", True) else "",
            )
            if p
        )
        if show_footer_id
        else ""
    )

    pdf = QuotePdf(
        brand=brand,
        number=number,
        footer_bits=footer_bits,
        accent=accent,
        show_page_numbers=_flag("footerPageNumber", True),
    )
    pdf.add_page()
    pdf.set_text_color(*INK)

    issued = (
        date_he(document.get("issued_at") or document.get("sent_at") or document.get("created_at"))
        if _flag("showIssuedDate", True)
        else ""
    )
    until = date_he(document.get("valid_until")) if _flag("showQuoteValidity", True) else ""

    if is_public:
        # ── Public document header (parity with QuoteDocument presentation=public) ──
        header_top = pdf.get_y()
        logo_h = 0.0
        if _flag("headerLogo", True) and _flag("showLogo", True):
            logo_h = _draw_logo(pdf, company)
        brand_x = pdf.l_margin + (42 if logo_h else 0)
        pdf.set_xy(brand_x, header_top)
        pdf.set_text_color(*INK)
        _font(pdf, size=13, bold=True)
        pdf.cell(pdf.epw - (42 if logo_h else 0), 6, text=brand, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_x(brand_x)
        pdf.set_text_color(*accent)
        _font(pdf, size=14, bold=True)
        pdf.cell(
            pdf.epw - (42 if logo_h else 0),
            7,
            text=f"הצעת מחיר #{number}",
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        pdf.set_y(max(pdf.get_y(), header_top + max(logo_h, 14)) + 2)

        # Summary strip — total hierarchy
        summary_bits = [f"סה״כ לתשלום {money(document.get('total_gross'))} כולל מע״מ"]
        if until:
            summary_bits.append(f"בתוקף עד {until}")
        pdf.set_fill_color(*accent_soft)
        pdf.set_draw_color(*accent)
        pdf.set_line_width(0.3)
        y0 = pdf.get_y()
        pdf.rect(pdf.l_margin, y0, pdf.epw, 8, style="FD")
        pdf.set_xy(pdf.l_margin + 2, y0 + 1.5)
        pdf.set_text_color(*accent)
        _font(pdf, size=9, bold=True)
        pdf.cell(pdf.epw - 4, 5, text=" · ".join(summary_bits), align="R")
        pdf.set_y(y0 + 10)

        if title:
            pdf.set_text_color(*INK)
            _right_text(pdf, title, size=12, bold=True, h=6)
        if lead:
            pdf.set_text_color(*MUTED)
            _right_text(pdf, lead, size=9, h=4.5)
        if system_summary:
            pdf.set_text_color(*MUTED)
            _right_text(pdf, f"סיכום מערכת: {system_summary}", size=8.5, h=4.2)

        # מאת / עבור parties
        _ensure_space(pdf, 28)
        pdf.ln(1)
        col_w = (pdf.epw - 4) / 2
        y_parties = pdf.get_y()
        # Right column = מאת (RTL first)
        pdf.set_xy(pdf.l_margin + col_w + 4, y_parties)
        pdf.set_text_color(*accent)
        _font(pdf, size=9, bold=True)
        pdf.cell(col_w, 5, text="מאת", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_x(pdf.l_margin + col_w + 4)
        pdf.set_text_color(*INK)
        _font(pdf, size=11, bold=True)
        pdf.cell(col_w, 5.5, text=brand, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        y_from = pdf.get_y()
        for label, val in (
            ("טלפון", company_phone),
            (bn_label, bn_value),
            ("דוא״ל", company_email),
        ):
            if not val:
                continue
            pdf.set_x(pdf.l_margin + col_w + 4)
            pdf.set_text_color(*MUTED)
            _font(pdf, size=8)
            shown = _ltr(val) if label != bn_label else f"{label} {_ltr(val)}"
            if label == bn_label:
                pdf.cell(col_w, 4, text=shown, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            else:
                pdf.cell(col_w, 4, text=f"{label}: {_ltr(val)}", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        y_from_end = pdf.get_y()

        # Left column = עבור
        pdf.set_xy(pdf.l_margin, y_parties)
        pdf.set_text_color(*accent)
        _font(pdf, size=9, bold=True)
        pdf.cell(col_w, 5, text="עבור", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_x(pdf.l_margin)
        pdf.set_text_color(*INK)
        _font(pdf, size=11, bold=True)
        pdf.cell(col_w, 5.5, text=customer_name or "—", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        who_site = " · ".join(p for p in (site_name, site_addr) if p and p != customer_name)
        if who_site:
            pdf.set_x(pdf.l_margin)
            pdf.set_text_color(*MUTED)
            _font(pdf, size=8.5)
            pdf.cell(col_w, 4.5, text=who_site, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        for label, val in (("טלפון", customer_phone), ("כתובת", site_addr if site_addr != who_site else "")):
            if not val:
                continue
            pdf.set_x(pdf.l_margin)
            pdf.set_text_color(*MUTED)
            _font(pdf, size=8)
            pdf.cell(col_w, 4, text=f"{label}: {_ltr(val) if label == 'טלפון' else val}", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        y_to_end = pdf.get_y()
        pdf.set_y(max(y_from_end, y_to_end, y_from) + 2)

        pdf.set_draw_color(*accent)
        pdf.set_line_width(0.45)
        y = pdf.get_y()
        pdf.line(pdf.l_margin, y, pdf.l_margin + pdf.epw, y)
        pdf.ln(4)
    else:
        # ── Staff / export letterhead (legacy layout) ──
        header_top = pdf.get_y()
        logo_h = 0.0
        if _flag("headerLogo", True) and _flag("showLogo", True):
            logo_h = _draw_logo(pdf, company)

        pdf.set_xy(pdf.l_margin, header_top)
        pdf.set_text_color(*accent)
        _font(pdf, size=16, bold=True)
        pdf.cell(pdf.epw * 0.42, 7, text="הצעת מחיר", align="L")
        pdf.set_xy(pdf.l_margin, header_top + 7)
        pdf.set_text_color(*INK)
        _font(pdf, size=13, bold=True)
        pdf.set_text_shaping(False)
        pdf.cell(pdf.epw * 0.42, 6, text=_ltr(number), align="L")
        pdf.set_text_shaping(use_shaping_engine=True, direction="rtl")
        pdf.set_xy(pdf.l_margin, header_top + 13)
        pdf.set_text_color(*MUTED)
        _font(pdf, size=8.5)
        meta_l = " · ".join(m for m in (issued, f"בתוקף עד {until}" if until else "") if m)
        if meta_l:
            pdf.cell(pdf.epw * 0.42, 4.5, text=meta_l, align="L")

        company_x = pdf.l_margin + pdf.epw * 0.45
        if logo_h:
            pdf.set_y(header_top + logo_h + 1)
        else:
            pdf.set_y(header_top)
        pdf.set_x(company_x)
        pdf.set_text_color(*INK)
        _font(pdf, size=12, bold=True)
        pdf.cell(pdf.epw * 0.55, 6, text=brand, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        if _flag("headerCompany", True):
            if legal and legal != brand:
                pdf.set_x(company_x)
                pdf.set_text_color(*MUTED)
                _font(pdf, size=8)
                pdf.cell(pdf.epw * 0.55, 4, text=legal, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            if bn_value and _flag("showBusinessNumber", True):
                pdf.set_x(company_x)
                pdf.set_text_color(*MUTED)
                _font(pdf, size=8)
                pdf.cell(
                    pdf.epw * 0.55,
                    4,
                    text=f"{bn_label} {_ltr(bn_value)}",
                    align="R",
                    new_x=XPos.LMARGIN,
                    new_y=YPos.NEXT,
                )
            if _flag("showCompanyAddress", True):
                addr = _txt(company.get("address") or company.get("address_line"))
                if addr:
                    pdf.set_x(company_x)
                    pdf.set_text_color(*MUTED)
                    _font(pdf, size=8)
                    pdf.cell(pdf.epw * 0.55, 4, text=addr, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        if _flag("headerContact", True):
            contact_bits = [company_phone, company_email, _txt(company.get("website"))]
            contact = " · ".join(b for b in contact_bits if b)
            if contact:
                pdf.set_x(company_x)
                pdf.set_text_color(*MUTED)
                _font(pdf, size=8)
                pdf.cell(pdf.epw * 0.55, 4, text=contact, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

        pdf.set_y(max(pdf.get_y(), header_top + 22) + 2)
        if status_label:
            pdf.set_fill_color(*accent_soft)
            pdf.set_text_color(*accent)
            _font(pdf, size=8, bold=True)
            pdf.cell(28, 5.5, text=status_label, align="C", fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.ln(1)

        if title:
            pdf.set_text_color(*INK)
            _right_text(pdf, title, size=12, bold=True, h=6)

        show_customer_block = _flag("bodyCustomerSite", True) and _flag("showCustomer", True)
        if show_customer_block and (customer_name or customer_phone or _txt(customer.get("email"))):
            _ensure_space(pdf, 22)
            pdf.set_text_color(*accent)
            _font(pdf, size=9, bold=True)
            pdf.cell(pdf.epw, 5, text="לכבוד", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.set_text_color(*INK)
            if customer_name:
                _right_text(pdf, customer_name, size=11, bold=True, h=5.5)
            cust_bn = _txt(customer.get("tax_id") or customer.get("business_number"))
            if cust_bn and _flag("showCustomerBusinessNumber", True):
                _right_text(pdf, f"ח.פ. {_ltr(cust_bn)}", size=8.5, h=4.5)
            if _flag("showCustomerContact", True):
                for label, val in (
                    ("איש קשר", customer.get("contact_name")),
                    ("טלפון", customer.get("phone")),
                    ("דוא״ל", customer.get("email")),
                ):
                    v = _txt(val)
                    if not v:
                        continue
                    if label == "איש קשר":
                        _right_text(pdf, f"{label}: {v}", size=8.5, h=4.5)
                    else:
                        _right_text(pdf, f"{label}: {_ltr(v)}", size=8.5, h=4.5)
            caddr = _txt(customer.get("address_line"))
            if caddr:
                _right_text(pdf, caddr, size=8.5, h=4.5)

        show_site_block = _flag("bodyCustomerSite", True) and _flag("showSite", True)
        if show_site_block and (site_name or (site_addr and _flag("showSiteAddress", True))):
            pdf.ln(1)
            pdf.set_text_color(*accent)
            _font(pdf, size=9, bold=True)
            pdf.cell(pdf.epw, 5, text="אתר / מיקום עבודה", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.set_text_color(*INK)
            if site_name:
                _right_text(pdf, site_name, size=10, bold=True, h=5)
            if site_addr and site_addr != site_name and _flag("showSiteAddress", True):
                _right_text(pdf, site_addr, size=8.5, h=4.5)

        if lead:
            pdf.ln(0.5)
            pdf.set_text_color(*MUTED)
            _right_text(pdf, lead, size=9, h=4.5)

        meta_bits = [f"גרסה {_ltr(version)}"]
        if _txt(document.get("payment_terms")):
            meta_bits.append(f"תנאי תשלום: {_txt(document.get('payment_terms'))}")
        if meta_bits:
            pdf.set_text_color(*MUTED)
            _right_text(pdf, " · ".join(meta_bits), size=8, h=4.2)

        pdf.ln(1)
        pdf.set_draw_color(*accent)
        pdf.set_line_width(0.45)
        y = pdf.get_y()
        pdf.line(pdf.l_margin, y, pdf.l_margin + pdf.epw, y)
        pdf.ln(4)

    # B3: comparison table for ועד-בית alternatives (customer-safe totals only).
    alternatives = [
        a for a in (document.get("alternatives") or []) if isinstance(a, dict) and a.get("id")
    ]
    if alternatives and (document.get("presentation_mode") == "alternatives" or len(alternatives) > 1):
        _section_label(pdf, "השוואת חלופות")
        alt_headers = ["סה״כ כולל מע״מ", "חלופה", "#"]
        alt_widths = [pdf.epw * 0.34, pdf.epw * 0.54, pdf.epw * 0.12]
        _ensure_space(pdf, 18)
        heading = FontFace(emphasis="BOLD", size_pt=8, color=WHITE, fill_color=accent)
        with pdf.table(
            width=pdf.epw,
            col_widths=alt_widths,
            text_align=["R", "R", "C"],
            line_height=5.2,
            borders_layout="HORIZONTAL_LINES",
            cell_fill_mode=TableCellFillMode.ROWS,
            cell_fill_color=SURFACE,
            first_row_as_headings=True,
            headings_style=heading,
        ) as table:
            head = table.row()
            for label in alt_headers:
                head.cell(label)
            pdf.set_text_color(*INK)
            for idx, alt in enumerate(
                sorted(alternatives, key=lambda r: int(r.get("sort_order") or 0)),
                start=1,
            ):
                row = table.row()
                row.cell(money(alt.get("total_gross"), currency))
                label = _txt(alt.get("label")) or f"חלופה {idx}"
                if alt.get("is_recommended"):
                    label = f"{label} · מומלץ"
                summary = _txt(alt.get("customer_summary"))
                row.cell(f"{label}\n{summary}".strip() if summary else label)
                row.cell(str(idx))
        pdf.ln(3)

    _section_label(pdf, "פירוט ההצעה")

    if not _flag("bodyLineItems", True):
        pdf.set_text_color(*MUTED)
        _right_text(pdf, "שורות הפריטים מוסתרות בתבנית זו.", size=9, h=5)
    else:
        sections = {s["id"]: s for s in (document.get("sections") or []) if isinstance(s, dict) and s.get("id")}
        by_section: dict[str, list] = {sid: [] for sid in sections}
        loose: list = []
        for item in document.get("items") or []:
            if not isinstance(item, dict):
                continue
            sid = item.get("section_id")
            if sid and sid in by_section:
                by_section[sid].append(item)
            else:
                loose.append(item)

        show_discount = _flag("showDiscountCol", True) and any(
            float(i.get("discount") or 0) for i in (document.get("items") or []) if isinstance(i, dict)
        )
        # Public web hides SKU; staff PDF keeps template default (usually shown).
        show_sku = _flag("showSku", False if is_public else True)
        show_qty = _flag("showQty", True)
        show_unit = _flag("showUnitPrice", True)
        show_line_total = _flag("showLineTotal", True)

        def emit_table(rows: list[dict], *, start_index: int) -> int:
            if not rows:
                return start_index
            headers: list[str] = []
            widths: list[float] = []
            aligns: list[str] = []
            # Build physical LTR columns → visual RTL
            if show_line_total:
                headers.append("סה״כ")
                widths.append(pdf.epw * (0.13 if show_discount else 0.14))
                aligns.append("R")
            if show_discount:
                headers.append("הנחה")
                widths.append(pdf.epw * 0.08)
                aligns.append("C")
            if show_unit:
                headers.append("מחיר")
                widths.append(pdf.epw * (0.12 if show_discount else 0.14))
                aligns.append("R")
            if show_qty:
                headers.append("כמות")
                widths.append(pdf.epw * 0.09)
                aligns.append("C")
            headers.append("תיאור")
            desc_w = pdf.epw - sum(widths) - (pdf.epw * 0.17 if show_sku else 0) - pdf.epw * 0.08
            widths.append(max(pdf.epw * 0.28, desc_w))
            aligns.append("R")
            if show_sku:
                headers.append("מק״ט")
                widths.append(pdf.epw * 0.17)
                aligns.append("L")
            headers.append("#")
            widths.append(pdf.epw * 0.08)
            aligns.append("C")
            # Normalize widths to epw
            total_w = sum(widths)
            if abs(total_w - pdf.epw) > 0.01:
                widths = [w * pdf.epw / total_w for w in widths]

            _ensure_space(pdf, 22)
            heading = FontFace(emphasis="BOLD", size_pt=8, color=WHITE, fill_color=accent)
            with pdf.table(
                width=pdf.epw,
                col_widths=widths,
                text_align=aligns,
                line_height=5.2,
                borders_layout="HORIZONTAL_LINES",
                cell_fill_mode=TableCellFillMode.ROWS,
                cell_fill_color=SURFACE,
                first_row_as_headings=True,
                headings_style=heading,
            ) as table:
                head = table.row()
                for label in headers:
                    head.cell(label)
                pdf.set_text_color(*INK)
                idx = start_index
                for item in rows:
                    itype = _txt(item.get("item_type")).lower()
                    if itype in {"note", "free_text", "freetext"}:
                        note = table.row()
                        body = _txt(item.get("description") or item.get("name")) or "—"
                        prefix = "הערה: " if itype == "note" else ""
                        note.cell(f"{prefix}{body}", colspan=len(headers))
                        continue
                    idx += 1
                    cell_desc = _line_description(item)
                    if item.get("is_optional"):
                        cell_desc = f"{OPTIONAL_LINE_PREFIX} {cell_desc}"
                    sku_cell = _sku_ltr(item.get("sku")) if _txt(item.get("sku")) else "—"
                    _font(pdf, size=8.5)
                    row = table.row()
                    if show_line_total:
                        row.cell(money_cell(item.get("line_net"), currency))
                    if show_discount:
                        disc = item.get("discount")
                        dtype = str(item.get("discount_type") or "amount").lower()
                        if float(disc or 0):
                            disc_s = _pct(disc) if dtype in {"percent", "%"} else money_cell(disc, currency)
                        else:
                            disc_s = "—"
                        row.cell(disc_s)
                    if show_unit:
                        row.cell(money_cell(item.get("unit_price"), currency))
                    if show_qty:
                        row.cell(_qty(item.get("qty")))
                    row.cell(cell_desc)
                    if show_sku:
                        row.cell(sku_cell)
                    row.cell(_ltr(idx))
                return idx

        line_no = 0
        ordered_sections = sorted(
            sections.values(),
            key=lambda s: (s.get("sort_order") is None, s.get("sort_order") or 0),
        )
        if _flag("showSections", True):
            for section in ordered_sections:
                items = by_section.get(section["id"]) or []
                if not items and not section.get("name"):
                    continue
                _ensure_space(pdf, 14)
                pdf.set_text_color(*accent)
                _right_text(pdf, _txt(section.get("name")) or "סעיף", size=9.5, bold=True, h=5)
                pdf.set_text_color(*INK)
                line_no = emit_table(items, start_index=line_no)
                pdf.ln(0.5)
            if loose:
                line_no = emit_table(loose, start_index=line_no)
        else:
            all_items = []
            for section in ordered_sections:
                all_items.extend(by_section.get(section["id"]) or [])
            all_items.extend(loose)
            emit_table(all_items, start_index=0)

    # ── Totals (server-authoritative amounts) ───────────────────
    if _flag("bodyTotals", True):
        _ensure_space(pdf, 38)
        pdf.ln(2)
        box_w = min(86.0, pdf.epw * 0.52)
        box_x = pdf.l_margin + pdf.epw - box_w
        y = pdf.get_y()
        rows_data: list[tuple[str, str, bool]] = []
        # Order matches pricing.recalculate: lines -> section discounts -> quote discount -> VAT.
        section_disc = float(document.get("section_discount_amount") or 0)
        quote_disc = float(document.get("quote_discount_amount") or 0)
        has_breakdown = document.get("items_subtotal") is not None
        if _flag("showSubtotal", True) and has_breakdown and (section_disc or quote_disc):
            rows_data.append(("סכום השורות", money(document.get("items_subtotal"), currency), False))
        if _flag("showDiscountTotal", True):
            if section_disc:
                rows_data.append(("הנחות סעיפים", f"-{money(section_disc, currency)}", False))
            disc = document.get("discount_value")
            if quote_disc or (disc and not has_breakdown):
                dtype = document.get("discount_type")
                dlabel = f"הנחת הצעה ({_pct(disc)})" if dtype == "percent" else "הנחת הצעה"
                amount = money(quote_disc, currency) if has_breakdown else money(disc, currency)
                rows_data.append((dlabel, f"-{amount}", False))
        if _flag("showSubtotal", True):
            rows_data.append(("לפני מע״מ", money(document.get("subtotal_net"), currency), False))
        vat_pct = document.get("vat_percent")
        vat_amount = document.get("vat_amount")
        tax_status = _txt(company.get("tax_status"))
        show_vat = _flag("showVat", True) and tax_status not in {"exempt", "zero_rated"} and (
            vat_amount is None or abs(float(vat_amount or 0)) > 0.004 or bool(vat_pct)
        )
        if show_vat:
            vat_label = f"מע״מ {_pct(vat_pct)}" if vat_pct is not None else "מע״מ"
            rows_data.append((vat_label, money(vat_amount, currency), False))
        if _flag("showGrandTotal", True):
            # Match web QuoteDocument grand total label
            grand_label = "סה״כ לתשלום" if is_public else ("סה״כ כולל מע״מ" if show_vat else "סה״כ לתשלום")
            rows_data.append(
                (grand_label, money(document.get("total_gross"), currency), True)
            )
        if float(document.get("optional_subtotal") or 0) > 0:
            rows_data.append(
                ("פריטים אופציונליים (לא כלולים)", money(document.get("optional_total_gross"), currency), False)
            )
            rows_data.append(
                ("סה״כ כולל אופציונליים", money(document.get("total_with_options_gross"), currency), False)
            )

        box_h = 7 + len(rows_data) * 6.8 + 3
        pdf.set_fill_color(*SURFACE)
        pdf.set_draw_color(*accent)
        pdf.set_line_width(0.45)
        pdf.rect(box_x, y, box_w, box_h, style="FD")

        cy = y + 3.5
        for label, value, emphasize in rows_data:
            if emphasize:
                pdf.set_fill_color(*total_bg)
                pdf.rect(box_x, cy - 1, box_w, 8.5, style="F")
                pdf.set_text_color(*WHITE)
                _font(pdf, size=11, bold=True)
            else:
                pdf.set_text_color(*INK)
                _font(pdf, size=9, bold=False)
            pdf.set_xy(box_x + 2, cy)
            pdf.cell(box_w * 0.48, 5.5, text=label, align="R")
            pdf.set_xy(box_x + box_w * 0.48, cy)
            pdf.cell(box_w * 0.48, 5.5, text=value, align="L")
            cy += 6.5 if not emphasize else 7.5
        pdf.set_y(y + box_h + 3)
        pdf.set_text_color(*INK)

    # Payment block (company profile bank + template showBankDetails)
    payment = company.get("payment") if isinstance(company.get("payment"), dict) else None
    show_bank = _flag("showBankDetails", False) and (company.get("show_bank") or payment)
    if payment and show_bank:
        bits = []
        if payment.get("bank_name"):
            bits.append(f"בנק: {payment['bank_name']}")
        if payment.get("bank_branch"):
            bits.append(f"סניף: {_ltr(payment['bank_branch'])}")
        if payment.get("bank_account"):
            bits.append(f"חשבון: {_ltr(payment['bank_account'])}")
        if payment.get("account_holder"):
            bits.append(f"בעל החשבון: {payment['account_holder']}")
        if payment.get("instructions"):
            bits.append(str(payment["instructions"]))
        if bits:
            _card(pdf, "פרטי תשלום", "\n".join(bits))

    terms_blocks: list[tuple[str, object]] = []
    if _flag("footerPayment", True) and _flag("showPaymentTerms", True):
        # Quote override wins over template default (Workspace→Template→Quote).
        terms_blocks.append(("תנאי תשלום", document.get("payment_terms") or tpl.get("paymentTerms")))
    terms_blocks.append(("אחריות", document.get("warranty")))
    terms_blocks.append(("תנאים כלליים", document.get("general_terms")))
    if _flag("footerNotes", True) and _flag("showTechnicalNotes", True):
        terms_blocks.append(("הערות", document.get("customer_notes") or tpl.get("notes")))
    terms_blocks = [(t, b) for t, b in terms_blocks if _txt(b)]

    approved_at = document.get("approved_at")
    approved_name = _txt(document.get("approved_name"))
    is_approved = bool(approved_at and approved_name)
    show_signature = _flag("footerSignature", True) and _flag("showCustomerSignature", True)

    remaining = pdf.page_break_trigger - pdf.get_y()
    approx_terms = sum(12 + max(1, _txt(b).count("\n") + 1) * 5 for _, b in terms_blocks)
    approx_approval = 36 if is_approved else 28
    if terms_blocks and remaining < approx_terms + approx_approval - 8:
        pdf.add_page()
        pdf.set_text_color(*accent)
        _font(pdf, size=14, bold=True)
        pdf.multi_cell(pdf.epw, 7, text="תנאים ואישור", align="R")
        pdf.set_text_color(*MUTED)
        _font(pdf, size=9)
        pdf.multi_cell(pdf.epw, 5, text=f"הצעת מחיר {_ltr(f'#{number}')}", align="R")
        pdf.ln(2)

    for title_t, body in terms_blocks:
        _card(pdf, title_t, _txt(body))

    if show_signature or is_approved:
        _ensure_space(pdf, 32)
        signature = document.get("signature") if isinstance(document.get("signature"), dict) else {}
        if is_approved:
            ink = _signature_image_bytes(signature)
            box_h_sig = 52 if ink else 28
            y0 = pdf.get_y()
            pdf.set_fill_color(*SUCCESS_SOFT)
            pdf.set_draw_color(*SUCCESS)
            pdf.set_line_width(0.45)
            pdf.rect(pdf.l_margin, y0, pdf.epw, box_h_sig, style="FD")
            pdf.set_xy(pdf.l_margin + 3, y0 + 3)
            pdf.set_text_color(*SUCCESS)
            _font(pdf, size=11, bold=True)
            pdf.cell(pdf.epw - 6, 6, text="הצעה מאושרת דיגיטלית ✓", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.set_text_color(*INK)
            _font(pdf, size=9.5)
            pdf.set_x(pdf.l_margin + 3)
            pdf.cell(pdf.epw - 6, 5, text=f"אושרה על ידי: {approved_name}", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.set_x(pdf.l_margin + 3)
            pdf.set_text_color(*MUTED)
            pdf.cell(
                pdf.epw - 6,
                5,
                text=f"תאריך אישור: {date_he(approved_at)}  ·  חתימה דיגיטלית: ✓",
                align="R",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            if ink:
                try:
                    pdf.image(BytesIO(ink), x=pdf.l_margin + 4, y=y0 + 20, w=42.0)
                except Exception:
                    pass
            pdf.set_y(y0 + box_h_sig + 2)
        else:
            # Unsigned: never imply the quote is already signed.
            _section_label(pdf, _txt(signature.get("title")) or "אישור ההצעה")
            pdf.set_text_color(*MUTED)
            if is_public:
                _right_text(
                    pdf,
                    "מסמך זה טרם נחתם. האישור והחתימה הדיגיטלית מתבצעים בקישור המאובטח ללקוח.",
                    size=8.5,
                    h=4.5,
                )
            else:
                _right_text(
                    pdf,
                    "האישור הרשמי מתבצע בקישור המאובטח ללקוח (חתימה דיגיטלית).",
                    size=8.5,
                    h=4.5,
                )
            consent = _txt(signature.get("consent_he") or signature.get("consent_text"))
            if consent:
                _right_text(pdf, consent, size=8, h=4.2)
            if not is_public:
                pdf.ln(3)
                pdf.set_text_color(*INK)
                _font(pdf, size=8.5)
                field_w = pdf.epw / 3
                y = pdf.get_y()
                for i, label in enumerate(
                    ("תאריך: ______________", "חתימה: ______________", "שם מלא: ______________")
                ):
                    pdf.set_xy(pdf.l_margin + i * field_w, y)
                    pdf.cell(field_w - 2, 5, text=label, align="R")
                pdf.set_y(y + 8)
            else:
                pdf.ln(2)

    buf = BytesIO()
    pdf.output(buf)
    return buf.getvalue(), _filename(number)
