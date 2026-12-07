# SITE SECURE — Handover Visual Fix Report

תאריך: 2026-12-05 · מקומי בלבד · ללא Cloud / Production.

## Root cause (contrast)

תעודת המסירה הציבורית השתמשה ב־**רקע נייר לבן קשיח** (`background: #fff`) יחד עם צבעי טקסט מ־**Theme tokens של האפליקציה**:

- `color: var(--color-fg)`
- תוויות / משני: `var(--color-fg-muted)`

ב־Dark Mode / `html.ss-brand-dark` הטוקנים הופכים לצבעים בהירים (למשל `#f4f7fa`, `#a9b8cc`). התוצאה: **טקסט בהיר על נייר לבן** — ניגודיות כמעט אפסית.

זה לא באג נקודתי ברכיב אחד, אלא **העדר שכבת עיצוב מבודדת למסמך הדפסה** (בניגוד ל־`.pdf-a4` שכבר היה מבודד).

נסיבות משניות:

- נפילה ל־`completed_at` ISO כש־`*_display` חסר → תאריך טכני ללקוח.
- תהליך API ישן (לפני restart) החזיר payload מצומצם בלי שדות `*_display` — תוקן ע״י הרצת השרת עם הקוד הנוכחי; בפרונט נוספה רשת ביטחון `formatDatetimeHeIl`.

## Files changed

| File | Change |
|------|--------|
| `apps/web/src/styles.css` | שכבת `.handover-page` / `.handover-doc` מבודדת; טוקני `--ho-*`; override ל־dark/ss-brand-dark; print hides toolbar |
| `apps/web/src/components/public/HandoverDocument.tsx` | תצוגת תאריכים IL; הסרת סימני Bidi; ללא utilities של theme בתוך המסמך |
| `apps/web/src/routes/public/handover/$token.tsx` | מסגרת עמוד + toolbar מחוץ לנייר; `no-print` |
| `apps/web/src/lib/format-datetime-he-il.ts` | **חדש** — `Asia/Jerusalem` → `DD.MM.YYYY \| HH:mm` |
| `apps/web/tests/format-datetime-he-il.test.ts` | **חדש** |

PDF backend כבר השתמש ב־`format_datetime_he_il` + צבעי דיו כהים (`INK`); אומת מול token חי שאין שאריות ISO ב־PDF.

## CSS fix (document isolation)

`.handover-doc` כעת:

- `color-scheme: light` + `isolation: isolate`
- רקע `#ffffff`, דיו `#0b1220` / `#0f172a` / `#1e293b` (לא `var(--color-fg)`)
- כותרות מקטע ב־brand blue `#0b6bcb`
- רוחב תצוגה מקדימה עד `21cm` (יחס A4), ממורכז
- מובייל: padding מותאם, טבלת ציוד מצומצמת ללא גלילה אופקית
- `@media print`: הסתרת `.handover-toolbar` / `.no-print`

Overrides מפורשים ל־`html.dark` ו־`html.ss-brand-dark` כדי שה־Theme לא ידרוס את נייר המסמך.

## Date / time fix

- מקור: timestamp ISO נשמר בשרת.
- תצוגה: `format_datetime_he_il` (API) + `formatDatetimeHeIl` (web safety net).
- דוגמה: `2026-11-24T18:11:54+00:00` → `24.11.2026 | 20:11` (Asia/Jerusalem).
- אין הצגת ISO ללקוח כשיש ערך בר־פירוש.

## PDF / print

| Check | Result |
|-------|--------|
| PDF bytes `%PDF` | Pass |
| תאריך `24.11.2026` ב־PDF | Pass |
| אין `2026-11-24T…` ב־PDF | Pass |
| RTL + SITE SECURE credit | Pass |
| כפתור הורדה מחוץ לנייר + `no-print` | Pass |

## QA (browser, live token)

Token: `/h/YD2OLrlutIla0qKkL-ybzHTSsPecCPeGvJiM494WjKg` → `/public/handover/...`

| # | Check | Evidence | Result |
|---|-------|----------|--------|
| 1 | Light Mode | computed `dt=#1e293b`, `dd=#0b1220`, paper white | Pass |
| 2 | Dark Mode | paper stays white; ink stays dark (`html.dark` + ss-brand-dark) | Pass |
| 3 | Desktop 1440 | frame ~896px, doc ~794px (21cm) | Pass |
| 4 | Mobile 390 | full-bleed card, no horizontal scroll | Pass |
| 5 | Public view | live route + RTL Hebrew | Pass |
| 6 | Download PDF | `/pdf` 23KB, dates IL | Pass |
| 7 | Print CSS | toolbar hidden via `.no-print` | Pass (CSS) |
| 8 | Date/time | UI + PDF `24.11.2026 \| 20:11` | Pass |
| 9 | Hebrew RTL | document `dir=rtl` | Pass |
| 10 | Missing values | `לא צוין` / empty equipment — no invented data | Pass |
| 11 | Signatures | boxes present; names/dates when available | Pass |
| 12 | Multi-page | long cert + PDF page footer path intact | Pass |

Automated: `format-datetime-he-il` + `handover-document` → **5 passed**.

### Screenshots

| File | Meaning |
|------|---------|
| `Docs/design/screenshots/handover-before-dark-on-white.png` | Before: dark theme tokens on white paper (washed-out text) |
| `Docs/design/screenshots/handover-after-desktop-light.png` | After desktop light |
| `Docs/design/screenshots/handover-after-desktop-dark.png` | After desktop dark (paper isolated) |
| `Docs/design/screenshots/handover-after-mobile-390.png` | After mobile 390 |

## Definition of Done

- טקסט המסמך קריא עם דיו כהה על נייר לבן, גם כשהאפליקציה ב־Dark Mode.
- עיצוב מקצועי (A4 preview, מקטעים, חתימות).
- תאריכים בזמן ישראל, לא ISO.
- PDF תואם תוכן/תאריכים לתצוגה הציבורית.
