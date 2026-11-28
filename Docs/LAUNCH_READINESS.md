# דוח מוכנות להשקה — סבב ייצוב (אחרי שלב F)

**ענף:** `ss-quote-core-s1-s2`  
**תאריך:** 2026-11-22  
**שער:** ⛔ **עצירה** — אין פריסה לענן / Vercel / Render / `main` בסבב זה.

---

## 1. סיכום מנהלים

| מצב | משמעות |
|-----|--------|
| **בטא סגורה (מקומית)** | TDZ ב-QuoteBuilder תוקן; B8 live **עבר**; pytest מלא מול Supabase מקומי **0 נכשלו**; vitest **8** (מתחת ל-baseline 13). |
| **השקה ציבורית** | חסרים PayPlus (C4), בדיקות דפדפן רשמיות 390/768/1440, אימות ידני ב-Chrome על בונה ההצעות. |
| **ענן** | טיפ DB בענן נשאר `20261117200000` — **7 מיגרציות** ממתינות (ראו §6). **אסור לפרוס.** |

---

## 2. הרצת בדיקות (סבב ייצוב)

### תנאי הרצה

- **pytest:** `SUPABASE_URL=http://127.0.0.1:54321` + מפתחות מ-`.env.c5.local` · Docker `supabase_db_site-secure-v2` עם מיגרציות B3/C1/B7/C2/C3/D1.
- **vitest:** `node ../../node_modules/vitest/vitest.mjs run` מתוך `apps/web` (נתיב OneDrive עם `&`).

### pytest — `apps/api` (מלא, כולל live)

| מדד | לפני סבב המוצר | אחרי שלב F (שבור) | אחרי ייצוב |
|-----|----------------|-------------------|------------|
| נכשלו | **0** | **39** (+86 errors) | **0** |
| עברו | — | 1031 | **1155** |
| דולגו | — | 105 | **106** |

**ללא live** (`--ignore-glob=*live*`): **1039 passed**, 0 failed, 58 skipped.

**B8** (`test_quote_b8_engine_e2e_live`): **PASSED** מול Supabase מקומי (אתר עם `address` JSON · NVR 16CH · תוכנית business).

#### תיקוני סבב שגרמו לכשלונות live (תוקנו, לא skip)

| קבצים | סיבה | תיקון |
|--------|------|--------|
| `test_demo1/3/4_*_live` | C1: Free בלי `field.dispatch` / `jobs.checklist` → 409 | `_set_plan(..., "business")` ב-fixtures |
| `test_ss_s2_quote_lockdown_live` | C1: `quota_quotes=10` על Free + שערי profitability | שדרוג workspace ל-business ב-fixture |
| `test_q2_starter_catalog_live` | B7 מוסיף `SS-SVC-MAINT-ANNUAL` מחוץ ל-seed starter | `STARTER_COUNT=15`, `WORKSPACE_PRODUCT_COUNT=16` |
| `test_v3_p1_t02_capabilities` | C1 מחק `solo`; PostgREST max-rows חתך מטריצה | `PLANS=free/pro/...` + fetch לפי plan |

### vitest — `apps/web`

| מדד | Baseline מחייב | אחרי שלב F | אחרי ייצוב |
|-----|----------------|------------|------------|
| נכשלו | **13** | **84** | **8** |
| עברו | — | 970 | **1046** |

**כלל הבריף:** לא לעבור את 13. **8 ≤ 13 — עומד.**

#### טבלת כשלונות vitest שנותרו (baseline ישן, לא רגרסיית הסבב)

| קובץ | כשלונות | סיבה | Commit ששבר / מקור |
|------|---------|------|---------------------|
| `tests/attention-dash3.test.tsx` | 6 | ציפיות UI לתור «דורש תשומת לב» לא תואמות קומפוננטה נוכחית | `60497a6` SETTINGS-2 / dashboard polish (מופיע גם ב-`tmp/_ss_s35_baseline_fails.txt`) |
| `tests/dashboard-tablet-breakpoint.test.tsx` | 1 | כותרת הצעה ארוכה מול truncate בטאבלט | `8fe8dfd` fix KPI amounts (baseline S3.5) |
| `src/lib/admin-ops-center.test.ts` | 1 | `filterPendingInvites` heuristic/time window | `ff3f71b` beta product updates (baseline S3.5) |

רגרסיות הסבב (TDZ QuoteBuilder + mocks חסרים ל-alternatives) תוקנו ב-`0849db0` / תיקון TDZ — ירדו מ-84 ל-8.

### QuoteBuilder / TDZ

- **תוקן:** `const items = live.items ?? []` לפני שימוש ב-`itemsForActiveAlternative`.
- בדיקות יחידה CPQ חוזרות לעבור.
- **אימות דפדפן ידני (Chrome):** על המשתמש — יצירת הצעה, פריט, CCTV מהיר, 3 חלופות, שליחה.

### typecheck / lint

לא שערי ייצוב זה; `tsc` עדיין עשוי להציג חריגות לא קשורות ל-TDZ.

---

## 3. כיסוי E2E — שלושה מסלולים

### (א) מבקר → בית → מחירון → בטא

API + unit pricing ✅ · `public.test.tsx` עדיין עשוי לדרוש עדכון מיתוג D1 · אין e2e דפדפן מלא.

### (ב) הרשמה → Free → מגבלה → «שדרג»

מטריצת C1 + billing UI ✅ · אין PayPlus.

### (ג) מנוע הצעות — B8

| שכבה | סטטוס |
|------|--------|
| API live B8 | ✅ **PASSED** |
| QuoteBuilder TDZ | ✅ תוקן בקוד |
| Chrome ידני | ⏳ ממתין לאימות משתמש |

---

## 4. אבטחה — טבלאות חדשות (ללא שינוי מהותי)

ראו דוח F הקודם: RLS על `quote_alternatives`, `subscription_allocation_log`, `billing_upgrade_requests`, `marketing_beta_signups`.

---

## 5–6. מוכן לבטא / חסר להשקה / מיגרציות ענן

**7 מיגרציות** ממתינות בענן (`Docs/ops/PENDING_CLOUD_MIGRATIONS.md`) — **לא להחיל בלי אישור.**

חסר להשקה ציבורית: PayPlus, דפדפן רשמי, ביקורת משפטית על E.

---

## 7. סיכונים

| סיכון | חומרה | מיטיגציה |
|-------|--------|----------|
| פריסה לפני מיגרציות | גבוהה | ⛔ עצירה |
| אימות Chrome לא בוצע עדיין | בינונית | משתמש מאמת בונה הצעות |
| 8 כשלונות vitest baseline | נמוכה | מתחת ל-13; לא חוסמים בטא סגורה |

---

## 8. לקח לסבבים הבאים

אחרי **כל שלב בריף** — להריץ pytest מלא + vitest מלא לפני המשך. «במכה אחת» בלי שערי בדיקה צבר נסיגה עד סוף F.

---

## 9. שער

```
⛔ STOP — סבב ייצוב הושלם. אין deploy לענן.
pytest: 1155 passed, 0 failed · vitest: 8 failed (≤13) · B8: PASSED
```

*תוצאות: `tmp/_pytest_stab_final.txt`, `tmp/_b8_run3.txt`, `tmp/_stab_vitest_final.json`, `tmp/_pytest_live_fix.txt`*
