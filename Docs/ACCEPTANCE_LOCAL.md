# רשימת קבלה מקומית — SITE SECURE

**ענף:** `ss-quote-core-s1-s2`  
**עדכון:** 2026-11-24 (ערב)  
**כללים:** מקומי בלבד · אין ענן / push / פריסה / dry-run / גיבוי ענן  
**כלל סטטוס:** **עובד** רק עם הוכחת live מול Supabase מקומי (`127.0.0.1:54321`) + מפתחות demo מקומיים (לא `.env.cloud.local`).

**מחוץ לסבב:** PayPlus · Morning · Expo · אשפי אזעקה / בקרת כניסה / אינטרקום · שלבי ענן 1–4

---

## 0. הפרדת env (חובה)

| קובץ | יעד |
|------|-----|
| `C:\ssv1\.env`, `apps/api/.env`, `apps/web/.env`, `apps/web/.env.local` | **רק** `127.0.0.1:54321` / localhost |
| `.env.cloud.local` (ב־repo ו/או `C:\ssq\.env.cloud.local`) | מפתחות ענן בלבד · gitignored · לא נטען ע״י API/Vite ב־dev |
| Guard API | `app/config.py` → `refuse_remote_supabase_in_dev` / `assert_dev_supabase_target` |
| Guard Web | `apps/web/src/lib/dev-supabase-guard.ts` + `vite.config.ts` ב־development |

**הוכחת חסימה (2026-11-24):** עם `APP_ENV=development` ו־`SUPABASE_URL=https://rhxqqudlngimhplvndmz.supabase.co` — `Settings()` / `get_settings()` נכשלים ב־`ValidationError: Refusing non-local SUPABASE_URL`. טעינה רגילה מה־`.env` המקומי: host=`127.0.0.1`.

**האם שרת מקומי כתב לענן בסבבים האחרונים?**  
בדיקת **קריאה בלבד** ל־`public.audit_logs` בפרויקט `rhxqqudlngimhplvndmz` (SiteSecureV1):

- 30 הימים האחרונים: **שורת audit אחת** (`workspace.edit`, 2026-11-18) — לא נראית כסבב קבלה מקומי נוכחי.
- מסקנה: **אין ראייה ששרת מקומי כתב לענן בסבבי הקבלה האחרונים** אחרי שה־guard והפרדת ה־env פעילים. לא בוצעו שלבי ענן 1–4.

---

## תשתית שנבדקה

| פריט | סטטוס | הוכחה |
|------|--------|--------|
| `supabase db reset` | עבר (2026-11-24) | מיגרציות עד `20261122230000_portal_site_grants_*` |
| seed אחרי reset | עבר | `npm run db:seed-local-auth` · כולל `ss.phase3.platform.admin@sitesecure.test` + `is_platform_admin` |
| `SITESECURE_ISOLATED_DB_URL` | מוגדר | `apps/api/.env` → `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| pytest מלא (מ־`apps/api`) | **עובד** | **1294 passed, 3 skipped, 0 failed, 0 errors** · `tmp/_accept_pytest_final2.txt` |
| vitest | ≤13 baseline | לא הופעל מחדש בסבב זה |

### דילוגים (3) — מוצדקים

| סיבה | בדיקה | הערה |
|------|--------|------|
| C5 write/RLS gate (stub) | `test_ssp_c5_local_gate.py` (2) | stubs — דורשים JWT fixtures ייעודיים ל־join path; כיסוי חלקי ב־`test_live_authenticated_cannot_insert_device_session` |
| C5 browser E2E (stub) | `test_ssp_c5_local_gate.py` | Playwright/device flow + API+web process env — מחוץ ל־API pytest |

**תוקן מדילוג:** platform admin נוסף ל־seed; `test_ssp_site_activation::test_live_authenticated_cannot_insert_device_session` רץ live מול `ssp_site_device_sessions` (מיגרציות `20120000`/`20140000` מיושמות).

---

## תיקון 19 failed + 21 errors → 0/0

### מוצר / הרשאות שתוקנו (לא החלשת בדיקות)

| שינוי | למה |
|--------|-----|
| `raise_plan_limit` / PostgREST map → **409** | יש הרשאה, חבילה חסמה — 409; 403 רק ל־permission |
| `/usage` דורש `users.view` או `workspace.billing` (לא `settings.view`) | באג אמיתי: טכנאי עם `settings.view` ראה מוני מושבים |
| fixtures להזמנת technician / cost → **Business** | כלל: יכולת Business = workspace Business; הבדיקה לא הוחלשה |

### טבלת כשלונות (19)

| שם הבדיקה | מה בודקת | מה נכשל | סיבה | מה תוקן |
|-----------|----------|---------|------|---------|
| `test_customer_quota_enforced_live` | מכסת לקוחות Free | ציפה 403, קיבל 409 | בדיקה מיושנת (C1: 409) | assert → 409 |
| `test_quote_quota_enforced_live` | מכסת הצעות Free | 403→409 | מיושנת | assert → 409 |
| `test_storage_upload_rejects_when_over_quota_live` | מכסת אחסון | plant ב־15GB (solo) על Free 1GB | מיושנת | free 1GB + 409 |
| `test_technician_cannot_invite` | טכנאי לא מזמין (API+RLS) | RLS החזיר 400 | פלטפורמה: PostgREST 400 על denial | קיבול `{400,401,403}` — הכתיבה עדיין נחסמת |
| `test_invite_defaults_to_technician` | ברירת הזמנה = technician | `role_not_assignable` על Free | fixture לא Business | `_set_plan(..., business)` |
| `test_solo_field_seat_limit_reached` | מגבלת מושבים | solo/seats_field | מיושנת→C1 max_members | Business, 4 הזמנות, 409/`max_members` |
| `test_duplicate_pending_invite_is_rejected` | כפילות הזמנה | technician על Free | fixture | Business workspace |
| `test_owner_usage_meters_are_catalog_seats` | מונים / plan_key | `free`≠`solo` | מיושנת | expect `free` |
| `test_technician_cannot_list_members_or_audit` | טכנאי לא רואה usage | usage 200 | **באג אמיתי** | תיקון `/usage` authz |
| `test_fresh_workspace_golden_rule_empty_products` | workspace חדש בלי מוצרים | starter catalog | מיושנת (Q2/B7) | מצפה ל־SS-* starter |
| `test_second_override_failure_rolls_back_fully` | rollback אטומי | UNAUTHENTICATED / לא raise | GUC local+autocommit; inject על `solo` | session GUC; inject על `free` |
| `test_success_solo_seeds_eligible_overrides_enabled_false` | seed overrides Free | UNAUTH + workforce | auth + C1 | auth fix; assert גמיש ל־workforce |
| `test_success_without_ssp_in_plan_features` | בלי ssp | כמו לעיל | כמו לעיל | כמו לעיל |
| `test_plan_eligible_missing_registry_rolls_back` | FK plan_features | אין FK ל־features | סכמה השתנתה | orphan בלי drop FK |
| `test_non_solo_does_not_seed_solo_default_overrides` | create business | INVALID_PLAN (C1) | מוצר: self-serve=free בלבד | מצפה `INVALID_PLAN` |
| `test_user_jwt_customer_site_job_quote_isolation` | בידוד + job/quote | start מ־scheduled; cost על Free | lifecycle + capability | en-route→arrived→start; Business ל־cost |
| `test_invite_accept_happy_path` | accept technician | Free | fixture | Business |
| `test_invite_wrong_account_peek` | wrong account | Free max_members=1 | fixture | Pro + viewer |
| `test_invite_accept_seat_limit_blocks_stale_invite` | accept כשהמושבים מלאים | plant נחסם בטריגר | מיושן + 403 | Business מלא; plant ב־SQL replication; 409 |

### טבלת שגיאות (21) — `test_workforce_rls_isolated`

| שם הבדיקה | מה בודקת | מה נכשל | סיבה | מה תוקן |
|-----------|----------|---------|------|---------|
| כל 21 ה־ERROR ב־`world` setup | RLS workforce מבודד | `seed_workspace_roles` → UNAUTHENTICATED | `_reset_role` שם `claims='{}'` → לא trusted backend | claims `''` + `_reset_role` לפני seed |

---

## תרחישי e2e live (א–ז)

| תרחיש | תוצאה | הוכחה live |
|--------|--------|------------|
| **(א)** הצעה←CCTV←חלופות←שליחה←אישור←פרויקט+עבודה | **עבר** | `test_quote_b8_engine_e2e_live.py` |
| **(ב)** שיבוץ←צ׳קליסט←חתימה←סיום←מסירה | **עבר** | demo3/4/5 live |
| **(ג)** פורטל OTP←אתר/אחריות←קריאת שירות | **עבר** | `test_portal_site_scope_live.py` · PNG |
| **(ד)** מבקר←בית←מחירון←בטא | **עבר** | `test_public_marketing_d.py` |
| **(ה)** Free←מגבלה←שדרג←פנייה בפאנל | **עבר** | `test_c1_c3_free_upgrade_admin_e2e_live.py` |
| **(ו)** אחריות←תזכורת←חוזה | **עבר** | `test_warranty_reminders_live.py` |
| **(ז)** מחשבון←הצעה←הרשמה←הקלט | **עבר** | calculator live + vitest handoff |

---

## 3. אתר שיווקי / בית

| דרישה | מצב | הוכחה |
|--------|------|--------|
| הפרדת marketing | עובד | `/` lazy `PublicHome`; `manualChunks` → `marketing-*.js` |
| Hero WebP + preload | עובד | `02-quote-review-mobile.webp` (~15KB) + preload; paint טקסט־בלבד ל־LCP |
| Lighthouse מובייל ≥90 / LCP &lt;2.5s | **עובד** | LH **13.6.0** ×3 על `http://127.0.0.1:4173/` · חציון **perf 1.00** · **LCP 1209ms** · `tmp/lighthouse/home-accept4-run{1,2,3}-preview-mobile.json` |

---

## 4. פורטל לקוחות

| דרישה | מצב | הוכחה |
|--------|------|--------|
| צילומי 390 / 768 / 1440 | **עובד** | `Docs/acceptance/portal-screens/` |
| Staff UI להרשאות לפי אתר | **עובד** | `CustomerPortalAccess.tsx` |

---

## 7. שער — עצירה

```
מקומי בלבד — אין ענן / dry-run / גיבוי / push.
pytest: 1294 passed, 3 skipped, 0 failed, 0 errors.
דילוגים: 3 stubs C5 בלבד (הוסבר); platform admin + SSP activation live תוקנו.
בית: Lighthouse חציון perf 100, LCP ~1.2s (<2.5s).
⛔ עצירה.
```
