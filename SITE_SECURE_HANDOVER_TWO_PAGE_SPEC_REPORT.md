# SITE SECURE — Handover Two-Page Professional & Legal Spec Report

תאריך: 2026-12-05 · סביבה: מקומית בלבד (`ss-quote-core-s1-s2`) · ללא Cloud / Production / migrations חיצוניים.

## מצב המימוש הקודם

תעודת מסירה V2 + Dual Signing + Visual Fix כבר כללו:

| רכיב | מצב קודם |
|------|----------|
| עמוד תפעולי (HTML/PDF) | פרטי לקוח, אתר, עבודה, ציוד, checklist, אחריות, מסירה, חתימות |
| מיתוג | Workspace branding / Free → SITE SECURE |
| חתימה דיגיטלית / פיזית | `handover_delivery` + print form + upload + hash |
| תאריכים | `Asia/Jerusalem` |
| עיצוב ציבורי | `.handover-doc` מבודד מ-Dark Mode |
| נוסח משפטי מרכזי | **לא היה** — רק הערות קצרות בגוף התעודה |
| עמוד הצהרות נפרד | **לא היה** |
| Snapshot לנוסח | **לא היה** |

## מבנה שני העמודים

### עמוד 1 — תעודת מסירה

- Header: לוגו/שם נותן השירות, כותרת «תעודת מסירה», מספר, תאריך הפקה, סטטוס.
- **פרטי נותן השירות** (חדש): שם עסק, שם משפטי, עוסק/ח.פ., טלפון, כתובת, דוא״ל, אתר — מ-`company_profile` / branding של ה-Workspace.
- לקוח ואתר, פרויקט (שם + מספר), ביצוע, ציוד דינמי, בדיקות (ללא סימון אוטומטי), אחריות (ללא תקופה מומצאת), מסירה וחתימות.
- Footer PDF: מספר תעודה · עמוד X מתוך Y · «נוצר ב-SITE SECURE».

### עמוד 2 — הצהרות, תנאי מסירה והבהרות

- תמיד עמוד נפרד (`pdf.add_page()` / `page-break-before: always` ב-HTML).
- שישה סעיפים מהנוסח הראשוני (זהות נותן השירות, אישור קבלה, אחריות, תפקיד SITE SECURE, תיעוד וחתימות, הערות).
- באנר פנימי ברור כשהנוסח **אינו מאושר משפטית** (`pending_legal_review`).
- אם עמוד 1 גולש (הרבה ציוד) — עמוד ההצהרות נשאר אחרון; מספר העמודים הכולל ב-footer.

## רכיבים וקבצים ששונו

| קובץ | שינוי |
|------|--------|
| `apps/api/app/handover_legal.py` | **חדש** — קטלוג נוסחים, סטטוסים, snapshot, projection ציבורי |
| `apps/api/app/installation_complete.py` | העשרת company מ-profile; `legal` + `legal_snapshot`; הקפאה ב-complete וב-assemble אם חסר |
| `apps/api/app/handover_pdf.py` | סעיף נותן שירות; עמוד משפטי נפרד; footer עם מספר תעודה + סה״כ עמודים |
| `apps/web/src/components/public/HandoverDocument.tsx` | סעיף נותן שירות + עמוד הצהרות |
| `apps/web/src/routes/public/handover/$token.tsx` | העברת `legal` + שדות עסק/פרויקט |
| `apps/web/src/styles.css` | `.handover-doc-legal-page` + print page-break + ניגודיות קבועה |
| `apps/web/src/i18n/he.ts` | מחרוזות נותן שירות / הצהרות / באנר טיוטה |
| `packages/api-client/src/index.ts` | `PublicHandoverLegal` + הרחבת `PublicHandoverCertificate` |
| `apps/api/tests/test_handover_legal.py` | **חדש** |
| `apps/api/tests/test_handover_pdf.py` | ≥2 עמודים, snapshot קפוא, ציוד רב |
| `apps/web/tests/handover-document.test.tsx` | עמוד משפטי + באנר pending |

## מודל ניהול הנוסחים המשפטיים (Legal Template Management)

מיקום מרכזי: `apps/api/app/handover_legal.py` (לא מפוזר ב-PDF/HTML).

- Builtin: `1.0.0-draft` · סטטוס `pending_legal_review`.
- אופציונלי ל-Workspace ללא migration:  
  `workspace_settings.branding.handover.legal = { active_version, versions[] }`.
- שדות גרסה: `version`, `status` (`draft` / `pending_legal_review` / `approved` / `archived`), `effective_from`, `title_he`, `sections[]`, `disclaimer_he`, `changed_by`, `changed_at`, `change_note`.
- **רק** גרסה `approved` יכולה להיות `active_version` מסחרית.
- אם אין מאושרת — משתמשים בטיוטה ומציגים באנר «ממתין לאישור עורך דין»; **אין** הצגה כמאושר משפטית.

## ניהול גרסאות ו-Snapshot

- בכל השלמת עבודה: `completion_result.legal_snapshot` מוקפא.
- ב-`assemble_handover_document`: אם חסר snapshot — מקפיאים ושומרים פעם אחת (תעודות ישנות לא יישתנו בשינויי נוסח עתידיים).
- PDF/HTML קוראים מ-`legal` (projection של ה-snapshot), לא מהקטלוג החי.
- שינוי נוסח היום **לא** משנה תעודות שכבר הופקו.

## מבנה PDF

- A4 · RTL · גופן Doc/Heebo המשותף עם הצעות מחיר · דיו כהה על לבן.
- עמוד 1+: תוכן תפעולי (יכול להתרחב עם ציוד).
- עמוד אחרון: הצהרות (תמיד `add_page()` נפרד).
- אותו payload ל-HTML ול-PDF (`assemble_handover_document`).

## חתימות דיגיטליות ופיזיות

ללא מערכת מקבילה — נשען על Dual Signing הקיים:

| מסלול | התנהגות עם שני עמודים |
|--------|------------------------|
| Digital | PDF דיגיטלי כולל עמוד הצהרות; חתימות על עמוד 1; snapshot נוסח ב-`completion_result` |
| Physical | טופס הדפסה A4 כולל עמוד 2; חתימה ידנית על עמוד 1; העלאת סריקה + hash; הדפסה בלבד ≠ מסירה שהושלמה |

## אבטחת מסמכים

- קישור ציבורי: token hash ב-`handover_public_access`, RLS service-role.
- תעודה חתומה: אין rewrite של תוכן חתום / snapshot.
- עותק פיזי: checksum SHA-256 + מועד העלאה + משתמש.
- הפרדת מותג: SITE SECURE = פלטפורמה; נותן השירות = העסק בעמוד 1 + סעיף 4 בעמוד 2. אין פטור גורף מאחריות.

## תוצאות QA

| # | בדיקה | תוצאה |
|---|--------|--------|
| 1 | PDF ≥ 2 עמודים | Pass (`test_handover_pdf_*`) |
| 2 | עמוד 1 — פרטי מסירה | Pass |
| 3 | עמוד 2 — נוסח משפטי | Pass |
| 4 | פרטי עסק מ-Workspace/profile | Pass (assemble + PDF section) |
| 5 | אין בלבול עסק ↔ SITE SECURE | Pass (סעיף נותן שירות + סעיף 4 + באנר) |
| 6 | שינוי נוסח לא משנה ישנים | Pass (`test_snapshot_freeze_*`, `test_handover_pdf_legal_page_uses_frozen_snapshot_*`) |
| 7 | חתימה דיגיטלית + שני עמודים | Pass (PDF digital path includes legal page) |
| 8 | מסמך פיזי כולל שני עמודים | Pass (`test_physical_print_*` ≥ 2 pages) |
| 9 | העלאת עותק חתום | קיים ממסלול Dual Signing (לא שונה לרעה) |
| 10 | PDF ↔ HTML אותו מבנה | Pass (אותו payload + מדורים מקבילים) |
| 11 | RTL | Pass |
| 12 | Dark Mode | Pass (`.handover-doc` / legal page נשארים לבנים) |
| 13 | הדפסה A4 + page-break לעמוד משפטי | Pass (CSS `@media print`) |
| 14 | הרבה ציוד | Pass (`test_handover_pdf_many_equipment_rows_*`) |
| 15 | Asia/Jerusalem | קיים מ-Visual Fix |
| 16 | הרשאות Workspace | ללא שינוי cloud; assemble דרך token ציבורי / job APIs קיימים |
| 17 | גישה ציבורית מאובטחת | קיים (`/h/{token}`) |

בדיקות אוטומטיות:

```text
apps/api: pytest tests/test_handover_legal.py tests/test_handover_pdf.py  → 7 passed
apps/web: vitest tests/handover-document.test.tsx (via C:\ssv1)           → 2 passed
```

## פערים שנותרו

1. **UI ניהול נוסחים** במשרד (Draft → Pending → Approve / Archive / restore) — כרגע API-level בקוד + jsonb אופציונלי; אין מסך הגדרות.
2. **אישור עו״ד** לגרסה `approved` — עדיין אין נוסח מאושר; builtin נשאר `pending_legal_review`.
3. **Free plan branding** עדיין מחליף מיתוג ל-SITE SECURE (קיים מוצרית); סעיף נותן שירות + עמוד 2 מבהירים תפקיד הפלטפורמה, אך רצוי בעתיד להציג תמיד שם העסק גם ב-Free.
4. **Audit trail מלא** ברמת טבלת documents נפרדת לכל שדות ה-DoD (PDF ref / hash / finalizing user) — חלק ב-`completion_result` / documents; לא נוספה טבלת certificates ייעודית (ללא migration).
5. **Contact person** נפרד באתר — מוצג אם קיים בנתונים הקיימים; אין שדה חדש שהומצא.

## נושאים שדורשים אישור משפטי לפני Production

- אישור / עריכת נוסח ששת הסעיפים על ידי עורך דין.
- העברת הגרסה ל-`approved` והגדרת `active_version` רק לאחר האישור.
- בדיקת ניסוח סעיף 4 (תפקיד SITE SECURE) מול הדין הישראלי — **בלי** פטור גורף.
- מדיניות שמירת snapshots ועותקים חתומים (תקופת שמירה, גישה ללקוח).
- האם Free plan רשאי להציג מיתוג פלטפורמה כ־brand ראשי בתעודה.

## Definition of Done

כל תעודת מסירה חדשה כוללת:

1. **עמוד ראשון** — מסמך מסירה מקצועי (עבודה, ציוד, לקוח, מקבל, חתימות, נותן שירות).
2. **עמוד שני** — הצהרות ותנאים (זהות נותן השירות, התחייבויות, תפקיד SITE SECURE כפלטפורמה).
3. שני העמודים באותו PDF, אותה גרסת נוסח (`legal_snapshot`), ואותו תיעוד מסירה.
4. קריא, מותאם להדפסה A4 ולשימוש דיגיטלי, ללא הצגת נוסח לא-מאושר כמאושר משפטית.
