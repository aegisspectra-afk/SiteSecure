# SITE SECURE — Handover Certificate 2.0 Report

תאריך: 2026-12-05 · סביבה: מקומית בלבד (`ss-quote-core-s1-s2`) · ללא Cloud / Production / migrations חיצוניים.

## מצב המימוש הקודם (Audit)

הייתה תשתית DEMO-5 עובדת מקצה לקצה:

| רכיב | מצב קודם |
|------|----------|
| השלמת התקנה | `complete_installation` → warranty, equipment, mint link |
| קישור ציבורי | `/h/{token}` → `/public/handover/{token}` · hash-only ב-DB · service-role RLS |
| PDF | `HandoverPdf(QuotePdf)` דק: מותג, לקוח, אתר, טכנאי, תאריך ISO גולמי, שמות ציוד |
| HTML | `HandoverDocument` — אותם שדות דלים; «לא ידוע» לטכנאי חסר |
| Checklist / חתימה / אחריות מובנית | נאספו ב-`assemble_handover_document` אך **לא הוצגו** |
| ממשק משרד לקישור | API remint/revoke בלבד, בלי UI; אחרי רענון נאבד הקישור ב-FieldJob |

## שינויים שבוצעו (V2)

### תוכן התעודה (HTML + PDF מאותו payload)

- כותרת ומיתוג, מספר תעודה, סטטוס (`הונפק` / `נחתם על ידי הלקוח`), תאריך הפקה.
- לקוח / טלפון / אתר / כתובת / פרויקט — רק אם קיימים.
- ביצוע: סוג עבודה, תיאור, התחלה, סיום, טכנאי אחראי, צוות נוסף.
- טבלת ציוד: שם, יצרן, דגם, סידורי/קוד נכס, כמות, מיקום.
- Checklist מסירה: עבר / לא רלוונטי / לא בוצע (ללא סימון אוטומטי).
- אחריות מובנית עם תאריכים עבריים; אם draft/חסר — טקסט ממתין **בלי להמציא תקופה**.
- הערות ללקוח מ-`completion_notes` בלבד (אין הערות פנימיות).
- בלוק חתימות: טכנאי (משיבוץ/`completed_by`) + לקוח (שם + זמן מהחתימה הקיימת בעבודה).
- הערה משפטית שמרנית: תיעוד מסירה, לא ייעוץ משפטי / לא «חתימה מאומתת».

### תאריכים

- `format_datetime_he_il` — `Asia/Jerusalem`, למשל  
  `2026-12-04T23:57:49+00:00` → `05.12.2026 | 01:57`.
- מוצג ב-HTML וב-PDF; הערך הגולמי נשמר בשרת.

### טכנאי

- רזולוציה: assignees פעילים → `profiles.full_name`, ואז `completed_by`.
- בציבורי: «לא צוין» במקום «לא ידוע».
- בממשק פנימי: התראת readiness אם חסר שם.

### ממשק פנימי

- `GET /jobs/{id}/handover` — קישור פעיל, סטטוס, `ready_for_final`, רשימת `issues`.
- `JobHandoverPanel` ב-FieldJob לאחר השלמה: פתיחה, העתקה, הנפקה מחדש, ביטול.
- `JobOut.handover_url` מ-`completion_result` — שורד רענון.
- Remint/revoke מעדכנים גם את `completion_result.handover_url`.

### PDF

- אותו מבנה כמו ה-HTML: מדורים, ציוד, checklist, אחריות, חתימות, מספור עמודים, קרדיט SITE SECURE.
- כפתור: «הורד תעודת מסירה PDF».

## קבצים ששונו / נוספו

| קובץ | שינוי |
|------|--------|
| `apps/api/app/documents/formatters.py` | `format_datetime_he_il` |
| `apps/api/app/installation_complete.py` | assemble עשיר + readiness + resolve link |
| `apps/api/app/handover_pdf.py` | PDF מקצועי מלא |
| `apps/api/app/routers/jobs.py` | `handover_url` ב-JobOut, GET handover, remint/revoke sync |
| `apps/web/src/components/public/HandoverDocument.tsx` | תעודה V2 |
| `apps/web/src/components/jobs/JobHandoverPanel.tsx` | **חדש** — ניהול קישור |
| `apps/web/src/components/field/FieldJob.tsx` | שילוב הפאנל |
| `apps/web/src/routes/public/handover/$token.tsx` | מיפוי שדות מלא |
| `apps/web/src/styles.css` | עיצוב תעודה / טבלה / חתימות / print |
| `apps/web/src/i18n/he.ts` | מחרוזות V2 |
| `packages/api-client/src/index.ts` | טיפוסים + `getJobHandover` |
| `apps/web/tests/handover-document.test.tsx` | בדיקות תוכן |
| `apps/api/tests/test_handover_pdf.py` | PDF עשיר + תאריך |
| `apps/api/tests/test_company_document_system.py` | datetime IL |

## רכיבים קיימים שבהם נעשה שימוש חוזר

- `QuotePdf` / `pdf_response` / `quote_tokens` (hash + mint)
- `handover_public_access` + RLS service-only
- חתימת לקוח בעבודה (`JobSignatureSection` / `store_signature_document`) — **לא** נבנתה מערכת חתימות מקבילה
- מיתוג workspace + `branding.custom_handover`
- `completion_result` לאחסון URL

## שינויי מודל נתונים

**לא בוצעו migrations.** אין טבלת גרסאות תעודה חדשה. סטטוס המסמך נגזר מנתוני העבודה והקישור הקיימים.

## מנגנון PDF

`assemble_handover_document` → אותו dict ל-`GET /public/handover/{token}` ול-`…/pdf` → `render_handover_pdf`.

## מנגנון חתימות

- לקוח: חתימה קיימת על העבודה (חובה לסיום) — מוצגת שם + זמן בתעודה.
- טכנאי: אימות לפי משיבוץ / `completed_by` בזמן ההשלמה (ללא pad נפרד חדש).
- אין טענה למעמד משפטי של «חתימה מאומתת».

## הרשאות

- ציבורי: ללא שינוי אבטחה (hash, 404 אחיד, rate limit, service-role).
- GET handover פנימי: `jobs.view`.
- Remint/revoke: `jobs.assign` (כמו קודם) + עדכון `completion_result`.

## בדיקות שבוצעו

| בדיקה | תוצאה |
|--------|--------|
| `test_handover_pdf.py` | עבר |
| `test_datetime_formatter_asia_jerusalem` | עבר (`05.12.2026 \| 01:57`) |
| `handover-document.test.tsx` | עבר (2) |
| סביבה | מקומית בלבד |

לא הורצה חתימת לקוח חיה / PDF מול עבודה אמיתית בדפדפן בסשן זה (דורש job מושלם + token פעיל). מומלץ QA ידני על job בדיקות ב-390px.

## פערים שנותרו

1. **Lifecycle מלא של מסמך** (טיוטה → ממתין להשלמה → מוכן → ממתין לחתימה → נחתם → גרסה חדשה) — אין טבלת `handover_documents` / snapshot immutable; דורש migration + אישור.
2. **תמונת חתימה** בתעודה/PDF — השם והזמן מוצגים; ה-PNG מה-bucket לא מוטמע עדיין.
3. **תמונות ראיות** מההתקנה — לא מוצגות בתעודה.
4. **חתימת טכנאי על pad** נפרדת — משתמשים בהשלמה/משיבוץ הקיימים.
5. **אחריות פר-פריט** — המודל הנוכחי הוא warranty ברמת job.
6. **שליחת מייל אמיתית** — עדיין `outbound_messages` במצב preview.
7. **מסך השלמת נתונים ייעודי לפני הפקה** — כרגע התראות readiness בפאנל; אין wizard נפרד שחוסם remint (remint מותר גם עם issues, עם אזהרה).

## לפני Production — דורש אישור

- האם לחסום הנפקת קישור סופי כשיש `issues` (כרגע אזהרה בלבד).
- האם להוסיף migration ל-snapshot/גרסאות immutable.
- הטמעת תמונת חתימה + תמונות ראיות.
- שליחת מייל/WhatsApp מעבר ל-preview.
- בדיקת A4 ארוך מול מדפסת אמיתית ו-390px על token חי.
- שדרוג מסלול Free מול `branding.custom_handover` (מותג SITE SECURE נשאר ב-Free).

## סיכום

תעודת המסירה הציבורית וה-PDF שודרגו למסמך מקצועי מבוסס נתונים אמיתיים, עם RTL, תאריכי ישראל, טבלת ציוד, checklist, אחריות וחתימות — תוך שימוש חוזר בתשתית DEMO-5 הקיימת ובלי לפגוע בהצעות מחיר או במודל החתימות הקיים.
