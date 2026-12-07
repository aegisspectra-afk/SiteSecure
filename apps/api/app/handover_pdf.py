"""Public installation handover certificate PDF — installer brand + SITE SECURE credit."""

from __future__ import annotations

from fpdf.enums import XPos, YPos

from app.documents.formatters import format_date_he, format_datetime_he_il
from app.quote_pdf import ACCENT, INK, LINE, MUTED, QuotePdf, _hex_rgb, _txt, _ltr


SITE_SECURE_MARKETING = "https://site-secure.com/?utm_source=handover"
SITE_SECURE_CREDIT = "נוצר ב-SITE SECURE"

_KIND_HE = {
    "installation": "התקנה",
    "service": "שירות",
    "maintenance": "תחזוקה",
    "survey": "סקר",
    "other": "אחר",
}

_CHECK_STATUS_HE = {
    "done": "עבר בהצלחה",
    "na": "לא רלוונטי",
    "pending": "לא בוצע",
}


class HandoverPdf(QuotePdf):
    def footer(self) -> None:
        self.set_y(-18)
        self.set_draw_color(*LINE)
        self.set_line_width(0.3)
        self.line(self.l_margin, self.get_y(), self.l_margin + self.epw, self.get_y())
        self.ln(1.5)
        self.set_font("Doc", size=7)
        self.set_text_color(*MUTED)
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")
        left = self._footer_bits or ""
        cert = getattr(self, "_cert_number", "") or ""
        page = f"עמוד {_ltr(self.page_no())} מתוך {_ltr('{nb}')}"
        if cert:
            page = f"{cert} · {page}"
        if left:
            self.cell(self.epw * 0.38, 4, text=left, align="R")
            self.cell(self.epw * 0.34, 4, text=page, align="C")
            self.set_font("Doc", size=6.5)
            self.cell(
                self.epw * 0.28,
                4,
                text=SITE_SECURE_CREDIT,
                align="L",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
        else:
            self.cell(self.epw * 0.55, 4, text=page, align="R")
            self.set_font("Doc", size=6.5)
            self.cell(
                self.epw * 0.45,
                4,
                text=SITE_SECURE_CREDIT,
                align="L",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
        self.set_text_shaping(use_shaping_engine=True, direction="rtl")


def _render_legal_page(pdf: HandoverPdf, document: dict) -> None:
    """Always append a separate declarations page (never merge into page 1)."""
    legal = document.get("legal") if isinstance(document.get("legal"), dict) else None
    if not legal:
        snap = document.get("legal_snapshot") if isinstance(document.get("legal_snapshot"), dict) else None
        if snap:
            from app.handover_legal import public_legal_projection

            legal = public_legal_projection(snap)
    if not legal:
        from app.handover_legal import public_legal_projection, snapshot_legal_template

        legal = public_legal_projection(snapshot_legal_template())

    pdf.add_page()
    pdf.set_text_color(*INK)
    title = _txt(legal.get("title_he")) or "הצהרות, תנאי מסירה והבהרות"
    pdf.set_font("Doc", size=14)
    pdf.set_text_color(*ACCENT)
    pdf.multi_cell(pdf.epw, 8, text=title, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Doc", size=9)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(
        pdf.epw,
        5,
        text=_txt(legal.get("page_label_he")) or "עמוד 2 — הצהרות ותנאים",
        align="R",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    if legal.get("requires_legal_review") or not legal.get("approved"):
        pdf.ln(2)
        pdf.set_font("Doc", size=8)
        pdf.set_text_color(*INK)
        banner = _txt(legal.get("disclaimer_he")) or (
            "נוסח ראשוני לפיתוח בלבד — ממתין לאישור עורך דין לפני שימוש מסחרי. "
            "אין לראות בנוסח זה נוסח משפטי מאושר."
        )
        pdf.multi_cell(pdf.epw, 5, text=banner, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        ver = _txt(legal.get("version"))
        if ver:
            pdf.set_font("Doc", size=7.5)
            pdf.set_text_color(*MUTED)
            pdf.multi_cell(
                pdf.epw,
                4.5,
                text=f"גרסת נוסח: {ver} · סטטוס: {_txt(legal.get('status')) or 'pending_legal_review'}",
                align="R",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

    sections = legal.get("sections") if isinstance(legal.get("sections"), list) else []
    for section in sections:
        if not isinstance(section, dict):
            continue
        heading = _txt(section.get("heading"))
        body = _txt(section.get("body"))
        if not heading or not body:
            continue
        _section(pdf, heading)
        pdf.set_font("Doc", size=9)
        pdf.set_text_color(*INK)
        for para in body.split("\n\n"):
            para = para.strip()
            if not para:
                continue
            pdf.multi_cell(pdf.epw, 5.2, text=para, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.ln(1)

    pdf.ln(6)
    pdf.set_font("Doc", size=7.5)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(
        pdf.epw,
        4.5,
        text=(
            "עמוד זה חלק בלתי נפרד מתעודת המסירה. יש לקרוא את שני חלקי המסמך יחד. "
            f"{SITE_SECURE_CREDIT} — פלטפורמה טכנולוגית בלבד."
        ),
        align="R",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )


def _section(pdf: HandoverPdf, title: str) -> None:
    pdf.ln(3)
    pdf.set_draw_color(*LINE)
    pdf.set_line_width(0.25)
    y = pdf.get_y()
    pdf.line(pdf.l_margin, y, pdf.l_margin + pdf.epw, y)
    pdf.ln(2)
    pdf.set_font("Doc", size=11)
    pdf.set_text_color(*INK)
    pdf.multi_cell(pdf.epw, 7, text=title, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _kv(pdf: HandoverPdf, label: str, value: str | None) -> None:
    if not value:
        return
    pdf.set_font("Doc", size=9)
    pdf.set_text_color(*MUTED)
    pdf.cell(pdf.epw * 0.28, 5.5, text=label, align="R")
    pdf.set_text_color(*INK)
    pdf.multi_cell(pdf.epw * 0.72, 5.5, text=value, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _display_dt(document: dict, raw_key: str, display_key: str) -> str:
    return _txt(document.get(display_key)) or format_datetime_he_il(document.get(raw_key)) or ""


def _blank_sign_box(pdf: HandoverPdf, title: str, *, height: float = 28) -> None:
    """A4 wet-ink signature area — enough white space for pen signing."""
    pdf.set_font("Doc", size=9)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(pdf.epw, 5, text=title, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    y = pdf.get_y()
    pdf.set_draw_color(*LINE)
    pdf.set_line_width(0.35)
    pdf.rect(pdf.l_margin, y, pdf.epw, height)
    pdf.set_xy(pdf.l_margin + 2, y + height - 7)
    pdf.set_font("Doc", size=7.5)
    pdf.set_text_color(*MUTED)
    pdf.cell(pdf.epw * 0.45, 5, text="תאריך: _______________", align="R")
    pdf.cell(pdf.epw * 0.5, 5, text="שם מלא: _______________", align="R")
    pdf.set_y(y + height + 2)


def _blank_fill_line(pdf: HandoverPdf, label: str) -> None:
    pdf.set_font("Doc", size=9)
    pdf.set_text_color(*MUTED)
    pdf.cell(pdf.epw * 0.28, 7, text=label, align="R")
    pdf.set_text_color(*INK)
    pdf.set_draw_color(*LINE)
    x = pdf.get_x()
    y = pdf.get_y() + 5.5
    pdf.line(x, y, pdf.l_margin + pdf.epw, y)
    pdf.ln(8)


def render_handover_pdf(document: dict, *, form_variant: str = "digital") -> tuple[bytes, str]:
    """Render a Hebrew RTL handover certificate from a public snapshot dict.

    form_variant:
      - digital: includes digital ink signatures when present
      - physical: A4 print form with blank pen-sign areas (no digital ink images)
    """
    physical = form_variant == "physical"
    company = document.get("company") if isinstance(document.get("company"), dict) else {}
    accent = _hex_rgb(company.get("brand_primary"), ACCENT)
    brand = _txt(company.get("brand_name") or company.get("display_name") or company.get("name")) or "—"
    legal = _txt(company.get("legal_name") or company.get("name"))
    phone = _txt(company.get("phone"))
    footer_bits = " · ".join(p for p in (legal or brand, phone) if p)
    number = _txt(document.get("number")) or "HANDOVER"

    pdf = HandoverPdf(
        brand=brand,
        number=number,
        footer_bits=footer_bits,
        accent=accent,
        show_page_numbers=True,
    )
    pdf._cert_number = number  # type: ignore[attr-defined]
    pdf.add_page()
    pdf.set_text_color(*INK)

    pdf.set_font("Doc", size=16)
    pdf.set_text_color(*accent)
    pdf.multi_cell(pdf.epw, 8, text=brand, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_text_color(*INK)
    pdf.set_font("Doc", size=13)
    title = "תעודת מסירה — טופס להדפסה וחתימה ידנית" if physical else "תעודת מסירה"
    pdf.multi_cell(pdf.epw, 7, text=title, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    if physical:
        pdf.set_font("Doc", size=8)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(
            pdf.epw,
            5,
            text="גרסת הדפסה לחתימה בעט · אין להציג כחתימה דיגיטלית מאומתת",
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
    pdf.set_font("Doc", size=9)
    pdf.set_text_color(*MUTED)
    meta_bits = [
        f"מס׳ {number}" if number else "",
        "מסירה פיזית" if physical else _txt(document.get("status_label")),
        _display_dt(document, "completed_at", "issued_at_display"),
    ]
    pdf.multi_cell(
        pdf.epw,
        5,
        text=" · ".join(p for p in meta_bits if p),
        align="R",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(2)

    customer = document.get("customer") if isinstance(document.get("customer"), dict) else {}
    site = document.get("site") if isinstance(document.get("site"), dict) else {}
    site_name = _txt(site.get("name"))
    site_addr = _txt(
        site.get("address")
        if not isinstance(site.get("address"), dict)
        else (site.get("address") or {}).get("line")
    )
    project = document.get("project") if isinstance(document.get("project"), dict) else {}
    kind = _txt(document.get("kind"))
    kind_he = _KIND_HE.get(kind, kind)
    tech = _txt(document.get("technician_name"))
    team = document.get("team") if isinstance(document.get("team"), list) else []
    team_extra = [_txt(n) for n in team[1:] if _txt(n)]

    _section(pdf, "פרטי נותן השירות")
    _kv(pdf, "שם העסק", brand)
    if legal and legal != brand:
        _kv(pdf, "שם משפטי", legal)
    bn_label = _txt(company.get("business_number_label")) or "מס׳ עוסק / ח.פ."
    _kv(pdf, bn_label, _ltr(company.get("business_number")) if company.get("business_number") else None)
    _kv(pdf, "טלפון", _ltr(phone) if phone else None)
    _kv(pdf, "כתובת", _txt(company.get("address")))
    _kv(pdf, "דוא״ל", _txt(company.get("email")))
    _kv(pdf, "אתר אינטרנט", _txt(company.get("website")))
    if company.get("platform_branded"):
        pdf.set_font("Doc", size=7.5)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(
            pdf.epw,
            4.5,
            text="מסמך זה הופק בפלטפורמת SITE SECURE. זהות נותן השירות המבצע מפורטת גם בעמוד ההצהרות.",
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    _section(pdf, "פרטי לקוח ואתר")
    _kv(pdf, "לקוח", _txt(customer.get("display_name")))
    _kv(pdf, "טלפון", _ltr(customer.get("phone")) if customer.get("phone") else None)
    _kv(pdf, "דוא״ל", _txt(customer.get("email")))
    _kv(pdf, "אתר", " · ".join(p for p in (site_name, site_addr) if p))
    project_bits = [_txt(project.get("number")), _txt(project.get("name"))]
    _kv(pdf, "פרויקט", " · ".join(p for p in project_bits if p) or None)

    _section(pdf, "ביצוע העבודה")
    _kv(pdf, "סוג עבודה", kind_he or None)
    _kv(pdf, "תיאור", _txt(document.get("title")))
    _kv(pdf, "התחלה", _display_dt(document, "started_at", "started_at_display"))
    _kv(pdf, "סיום ומסירה", _display_dt(document, "completed_at", "completed_at_display"))
    _kv(pdf, "טכנאי אחראי", tech)
    if team_extra:
        _kv(pdf, "צוות נוסף", " · ".join(team_extra))

    equipment = document.get("equipment") if isinstance(document.get("equipment"), list) else []
    _section(pdf, "ציוד ומערכות שהותקנו")
    if equipment:
        pdf.set_font("Doc", size=8.5)
        for row in equipment:
            if not isinstance(row, dict):
                continue
            name = _txt(row.get("name"))
            if not name:
                continue
            bits = [name]
            if _txt(row.get("manufacturer")) or _txt(row.get("model")):
                bits.append(" / ".join(p for p in (_txt(row.get("manufacturer")), _txt(row.get("model"))) if p))
            if _txt(row.get("serial")):
                bits.append(f"מ״ס {_ltr(row.get('serial'))}")
            if _txt(row.get("asset_code")):
                bits.append(f"קוד {_ltr(row.get('asset_code'))}")
            if _txt(row.get("location_note")):
                bits.append(_txt(row.get("location_note")))
            qty = row.get("qty")
            line = " · ".join(bits)
            if qty not in (None, 1, "1"):
                line = f"{line} × {_ltr(qty)}"
            pdf.set_text_color(*INK)
            pdf.multi_cell(pdf.epw, 5, text=f"• {line}", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        pdf.set_font("Doc", size=9)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(pdf.epw, 5.5, text="לא שויכו פריטי ציוד להתקנה זו", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    checklist = document.get("checklist") if isinstance(document.get("checklist"), list) else []
    if checklist:
        _section(pdf, "בדיקות תקינות ומסירה")
        pdf.set_font("Doc", size=8.5)
        for item in checklist:
            if not isinstance(item, dict):
                continue
            label = _txt(item.get("label"))
            if not label:
                continue
            status = _CHECK_STATUS_HE.get(str(item.get("status") or ""), "")
            if not status:
                if item.get("done"):
                    status = _CHECK_STATUS_HE["done"]
                elif item.get("not_applicable"):
                    status = _CHECK_STATUS_HE["na"]
                else:
                    status = _CHECK_STATUS_HE["pending"]
            pdf.set_text_color(*INK)
            pdf.multi_cell(
                pdf.epw,
                5,
                text=f"• {label} — {status}",
                align="R",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

    warranty = document.get("warranty") if isinstance(document.get("warranty"), dict) else None
    _section(pdf, "אחריות")
    if warranty and not warranty.get("pending_period"):
        _kv(pdf, "מספר", _txt(warranty.get("number")))
        _kv(
            pdf,
            "תחילה",
            _txt(warranty.get("starts_on_display")) or format_date_he(warranty.get("starts_on")) or None,
        )
        _kv(
            pdf,
            "סיום",
            _txt(warranty.get("ends_on_display")) or format_date_he(warranty.get("ends_on")) or None,
        )
        _kv(pdf, "כותרת", _txt(warranty.get("title")))
    else:
        pdf.set_font("Doc", size=9)
        pdf.set_text_color(*MUTED)
        label = _txt(document.get("warranty_label")) or "לא הוגדרה תקופת אחריות במסמך זה"
        pdf.multi_cell(pdf.epw, 5.5, text=label, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    notes = _txt(document.get("customer_notes"))
    if notes:
        _section(pdf, "הערות ללקוח")
        pdf.set_font("Doc", size=9)
        pdf.set_text_color(*INK)
        pdf.multi_cell(pdf.epw, 5.5, text=notes, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    delivery = document.get("delivery") if isinstance(document.get("delivery"), dict) else None
    if delivery or physical:
        _section(pdf, "פרטי ביצוע המסירה ואישור קבלה")
        if physical:
            _kv(pdf, "אופן המסירה", "מסירה פיזית — חתימה ידנית על טופס מודפס")
            _kv(pdf, "מסלול חתימה", "פיזית")
        else:
            _kv(pdf, "תוצאת מסירה", _txt((delivery or {}).get("status_label")))
            _kv(pdf, "אופן המסירה", _txt((delivery or {}).get("method_label")))
            _kv(pdf, "מסלול חתימה", _txt((delivery or {}).get("signing_mode_label")))
        recipient = (delivery or {}).get("recipient") if isinstance((delivery or {}).get("recipient"), dict) else {}
        _kv(pdf, "מקבל בפועל", _txt(recipient.get("full_name")))
        _kv(pdf, "סוג מקבל", _txt(recipient.get("type_label")))
        _kv(pdf, "קשר ללקוח", _txt(recipient.get("relationship")))
        _kv(pdf, "טלפון מקבל", _ltr(recipient.get("phone")) if recipient.get("phone") else None)
        location = (delivery or {}).get("location") if isinstance((delivery or {}).get("location"), dict) else {}
        loc_bits = [
            _txt(location.get("address")),
            _txt(location.get("building")),
            _txt(location.get("unit")),
            _txt(location.get("description")),
        ]
        _kv(pdf, "מקום המסירה", " · ".join(p for p in loc_bits if p) or None)
        _kv(pdf, "מועד המסירה", _txt((delivery or {}).get("delivered_at_display")))
        deliverer = (delivery or {}).get("deliverer") if isinstance((delivery or {}).get("deliverer"), dict) else {}
        _kv(pdf, "מוסר / טכנאי", _txt(deliverer.get("full_name")) or tech)
        _kv(pdf, "תפקיד מוסר", _txt(deliverer.get("role")))
        _kv(pdf, "חברה", _txt(deliverer.get("company")) or brand)

        if physical:
            _section(pdf, "פרטי מקבל למילוי ידני")
            if not _txt(recipient.get("full_name")):
                _blank_fill_line(pdf, "שם המקבל")
            if not _txt(recipient.get("phone")):
                _blank_fill_line(pdf, "טלפון")
            _blank_fill_line(pdf, "תעודת זהות (אופציונלי)")
            _blank_fill_line(pdf, "מועד ושעת מסירה")

            _section(pdf, "הערות והסתייגויות")
            pdf.set_draw_color(*LINE)
            pdf.set_line_width(0.3)
            y = pdf.get_y()
            pdf.rect(pdf.l_margin, y, pdf.epw, 24)
            pdf.set_y(y + 26)

            _section(pdf, "חתימות ידניות")
            _blank_sign_box(pdf, "חתימת המקבל בעט", height=32)
            _blank_sign_box(pdf, "חתימת הטכנאי / המוסר בעט", height=28)
            pdf.set_font("Doc", size=7.5)
            pdf.set_text_color(*MUTED)
            pdf.multi_cell(
                pdf.epw,
                4.5,
                text=(
                    "טופס זה מיועד להדפסה על A4 ולחתימה פיזית. "
                    "הדפסה בלבד אינה מסירה שהושלמה. "
                    "לאחר החתימה יש להעלות עותק סרוק/מצולם למערכת. "
                    "סריקה אינה חתימה דיגיטלית מאומתת ואינה תעודת המצאה משפטית."
                ),
                align="R",
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
        else:
            rsig = (
                delivery.get("recipient_signature")
                if isinstance(delivery.get("recipient_signature"), dict)
                else {}
            )
            if rsig.get("refused"):
                _kv(pdf, "חתימת מקבל", "סירוב לחתום — מתועד")
            else:
                _kv(pdf, "חתימת מקבל", _txt(rsig.get("signer_name")))
                _kv(pdf, "תאריך חתימת מקבל", _txt(rsig.get("signed_at_display")))
            dsig = (
                delivery.get("deliverer_signature")
                if isinstance(delivery.get("deliverer_signature"), dict)
                else {}
            )
            _kv(pdf, "חתימת מוסר", _txt(dsig.get("signer_name")))
            _kv(pdf, "תאריך חתימת מוסר", _txt(dsig.get("signed_at_display")))
            refusal = delivery.get("refusal") if isinstance(delivery.get("refusal"), dict) else None
            if refusal:
                _kv(pdf, "נסיבות", _txt(refusal.get("circumstances")))
            _kv(pdf, "הערות", _txt(delivery.get("customer_remarks")))
            attempts = delivery.get("attempts") if isinstance(delivery.get("attempts"), list) else []
            if attempts:
                pdf.set_font("Doc", size=9)
                pdf.set_text_color(*MUTED)
                pdf.multi_cell(
                    pdf.epw, 5, text="ניסיונות מסירה קודמים", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT
                )
                pdf.set_font("Doc", size=8)
                for attempt in attempts:
                    if not isinstance(attempt, dict):
                        continue
                    line = " · ".join(
                        p
                        for p in (
                            _txt(attempt.get("at_display")),
                            _txt(attempt.get("result")),
                            _txt(attempt.get("reason")),
                            _txt(attempt.get("deliverer_name")),
                        )
                        if p
                    )
                    if line:
                        pdf.set_text_color(*INK)
                        pdf.multi_cell(
                            pdf.epw, 4.5, text=f"• {line}", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT
                        )
            disclaimer = _txt(delivery.get("legal_disclaimer_he"))
            if disclaimer:
                pdf.ln(1)
                pdf.set_font("Doc", size=7)
                pdf.set_text_color(*MUTED)
                pdf.multi_cell(pdf.epw, 4, text=disclaimer, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        _section(pdf, "חתימות ואישור מסירה")
        _kv(pdf, "טכנאי", _txt(document.get("technician_signed_name")) or tech)
        _kv(pdf, "תאריך טכנאי", _txt(document.get("technician_signed_at_display")))
        _kv(pdf, "מאשר הלקוח", _txt(document.get("signer_name")))
        _kv(pdf, "תאריך חתימת לקוח", _display_dt(document, "signed_at", "signed_at_display"))
        pdf.set_font("Doc", size=7.5)
        pdf.set_text_color(*MUTED)
        pdf.ln(2)
        pdf.multi_cell(
            pdf.epw,
            4.5,
            text=(
                "חתימת הלקוח נאספה במערכת SITE SECURE בעת סיום העבודה. "
                "מסמך זה הוא תיעוד מסירה מסחרי/טכני ואינו מהווה תעודת המצאה משפטית."
            ),
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    pdf.ln(6)
    pdf.set_font("Doc", size=7)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(
        pdf.epw,
        4,
        text=f"{SITE_SECURE_CREDIT} · פלטפורמה טכנולוגית · ההצהרות המשפטיות בעמוד נפרד",
        align="C",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_font("Doc", size=6)
    pdf.multi_cell(pdf.epw, 4, text=SITE_SECURE_MARKETING, align="C", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    # Page 2+ — legal declarations (always separate; never truncated into page 1).
    _render_legal_page(pdf, document)

    raw = pdf.output()
    data = raw if isinstance(raw, (bytes, bytearray)) else bytes(raw)
    suffix = "physical-print" if physical else "certificate"
    filename = f"handover-{number or suffix}-{suffix}.pdf" if physical else f"handover-{number or 'certificate'}.pdf"
    return bytes(data), filename
