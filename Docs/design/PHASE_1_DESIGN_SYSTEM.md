# SITE SECURE — Phase 1: Unified Design System

**סטטוס:** Audit הושלם · תוכנית מוצעת · ממתין להכרעות עיצוביות (סעיף 9) לפני קיבוע ערכים
**ענף:** `ss-quote-core-s1-s2` (מקומי בלבד)
**מסמכים קשורים:** `SITE-SECURE-UI-DESIGN-RULES.md` · `SITE-SECURE-UI-REVIEW-CHECKLIST.md` · `mobile-guidelines.md`

---

## 1. מצב קיים

### 1.1 מקורות העיצוב

| מקור | מיקום | היקף | צרכנים |
|------|-------|------|--------|
| Tailwind v4 `@theme` + `:root` tokens | `packages/design-system/src/tokens.css` (269 שורות) | `--color-*`, `--font-*`, `--radius-*`, `--shadow-*`, `--space-*`, `--motion-*` | `apps/web`, **`apps/ssp`, `apps/WorkForce`** |
| JSON tokens | `packages/design-system/src/tokens.json` | אותם נושאים בערכים שונים | אין צרכן קוד בפועל (רק export) |
| Global CSS | `apps/web/src/styles.css` | **30,523 שורות**, ~3,900 selectors | כל `apps/web` |
| Marketing tokens | `apps/web/src/styles/marketing-enterprise.css` | 2,429 שורות, 20 טוקני `--mkt-*` | דפי שיווק + 21 קבצי TSX |
| Fonts | `apps/web/src/fonts.css` | Heebo (עברית/לטינית), Inter, JetBrains Mono — variable, self-hosted | גלובלי |
| UI primitives | `packages/ui/src/*` | Button, Input/Select/Textarea, Checkbox/Radio/Switch, Card/Badge/Status, Modal/Drawer/Dropdown/Tooltip/Toast, Empty/Error/Loading/Skeleton, Table, PageHeader/Tabs, ProgressList | 226 קבצי TSX |
| Theme runtime | `apps/web/src/lib/theme.ts` | `light / dark / system`, `html.dark`, `html.ss-brand-dark` לדפי auth/שיווק | גלובלי |

### 1.2 "משפחות" עיצוב שקיימות היום במקביל

| משפחה | Scope | רקע | Accent | Radius | הערות |
|-------|-------|-----|--------|--------|-------|
| Product light | `:root` | `#eef1f5` / `#ffffff` | `#0b6bcb` | 6 / 8 | ברירת מחדל ב-tokens.css |
| Product dark | `.dark` | graphite `#0b0d10` | `#0b6bcb` | 6 / 8 | **לא navy** |
| Ops shell | `.ops-shell` | יורש | `#0b6bcb` | **3 / 3** | דורס radius לכל רכיבי `@site-secure/ui` בתוך האפליקציה |
| Auth | `.auth-root`, `.auth-premium` | navy `#070b12` | `#0b6bcb` / `#4d9adc` | 14 / 22 | pill buttons 58px, שדות 54px |
| Platform home | `.platform-home` | navy `#070b12` | `#4d9adc` | pill | מגדיר מחדש 15 טוקני `--color-*` |
| Public (legacy) | `.public-root` | `#f1f5f9` / graphite | `#0b6bcb` | — | |
| Marketing enterprise | `.mkt-root` | navy `#080e1b` + `#f1f5f9` | **`#2563eb`** | 12 / 16 | מערכת טוקנים נפרדת (`--mkt-*`) |

### 1.3 מדדים מה-Audit

| מדד | ערך | פירוש |
|-----|-----|-------|
| שימושי `var(--color-*)` ב-styles.css | 3,172 | ה-`--color-*` הוא בפועל מקור האמת — יש לבנות עליו |
| hex literals ב-styles.css | 580 (152 ייחודיים) | צבעים שעוקפים טוקנים |
| ערכי `font-size` ייחודיים | **89** | הנפוצים: 12px (170), 13px (168), 14px (123), 11px (64) |
| ערכי `border-radius` ייחודיים | **60** | 999px, 3px (ops), 6, 8, 10, 12, 14, 16… |
| `box-shadow` ייחודיים | 88 | אין סקאלת צל |
| `@keyframes` | 33 | |
| `!important` | 64 | |
| `text-[Npx]` שרירותי ב-TSX | 134 | בעיקר 12.5/13px |
| `rounded-[…]` שרירותי ב-TSX | 194 | |
| `text-xs` / `text-sm` / `text-base` ב-TSX | 473 / 990 / 112 | 14px הוא ברירת המחדל דה-פקטו |
| CSS פיזי (left/right) | 9 ב-CSS, 2 ב-TSX | RTL כמעט נקי — logical properties בשימוש רחב |
| `<button>` / `<input>` גולמיים ב-TSX | 286 / 128 | מול 581 `<Button>` ו-273 `<Input>` |

---

## 2. בעיות שנמצאו

### P0 — סתירות במקור האמת
1. **`tokens.json` ≠ `tokens.css`.** לדוגמה border `#e2e8f0` מול `#d8dee8`; פלטת dark שונה לחלוטין (`#2f80ed` navy ב-JSON מול graphite `#0b0d10` ב-CSS).
2. **שני כחולים ראשיים.** מוצר `#0b6bcb`, שיווק `#2563eb` / `#3b82f6`. המשתמש עובר מדף הנחיתה לאפליקציה ורואה מותג אחר.
3. **שלושה navy שונים.** `#070b12` (auth), `#080e1b` (marketing), `#0b1220` (index.html + `theme.ts`), ו-dark mode בפועל graphite `#0b0d10` — **הבהוב צבע** בטעינה ראשונה ב-dark (canvas navy → graphite).
4. **רקע light לא אחיד.** `tokens.css` `#eef1f5` מול `index.html` / `theme.ts` `#f1f5f9`.

### P1 — חוסר עקביות ברכיבים
5. **אותו `<Button>` בארבע צורות:** 3px באפליקציה (`.ops-shell`), 6px בברירת מחדל, pill 58px ב-auth, 12px בשיווק.
6. **אין סקאלת טיפוגרפיה.** `tokens.json` מגדיר body=14, dense=13, caption=12, label=13 — אבל אף אחד לא משתמש בהם כ-utilities. 89 גדלי גופן שונים.
7. **אין סקאלת צל ו-motion.** 88 צללים, durations בין 100ms ל-440ms בלי שמות.
8. **Field label ב-12.5–13px, hint/error ב-12px** — מתחת ל-13px שמחייב `mobile-guidelines.md`.
9. **Primitives חסרים/חלקיים:** אין `IconButton`, אין `variant` ל-Card (interactive/stat/feature/empty), אין `Alert` inline, אין `Spinner` עצמאי, אין `Breadcrumbs`/`Pagination`, `Badge` ללא tones, `Drawer` ללא focus management, `Toast` ללא tone.
10. **`Drawer`** — כפתור סגירה 32px (לא עומד ב-48px במובייל), אין החזרת focus.

### P1 — נגישות
- `--color-fg-subtle` (`#64748b`) על canvas `--color-bg-0` (`#f1f5f9`) = **4.34:1** — מתחת ל-AA (4.5:1) לטקסט רגיל.
- כחול פעולה `#0b6bcb` עם טקסט לבן = 5.28:1 (AA תקין); `#2563eb` = 5.17:1 — שניהם עוברים, ההבדל מותגי בלבד.

### P2 — טיפוגרפיה עברית
11. `letter-spacing` שלילי (`-0.04em`) על כותרות עבריות ו-tracking רחב (`0.22em`) על kickers — Hebrew אין לה אותיות רישיות; tracking פוגע בקריאות.
12. `--font-heebo` בשימוש ב-marketing אך לא מוגדר (נופל ל-fallback בצורה מקרית).

### P3 — חוב CSS
13. 30K שורות ב-`styles.css` עם overrides חוזרים (למשל `.ops-bottom-nav` מוגדר מחדש ב-3 מקומות, `.dark .quote-builder-actions` פעמיים).
14. `--color-premium-canvas` מסומן במפורש כ"unused experimental".

---

## 3. עקרונות עיצוב (Phase 1)

1. **מקור אמת אחד:** `packages/design-system/src/tokens.css`. כל טוקן חדש נולד שם; `tokens.json` מסונכרן ונבדק בטסט.
2. **Additive first:** מוסיפים שמות סמנטיים חדשים כ-aliases של הקיים. לא מוחקים ולא משנים ערך קיים לפני מיפוי צרכנים (כולל `ssp` ו-`WorkForce`).
3. **Navy = זהות, כחול = פעולה.** navy לבסיס, chrome ומשטחי מותג; כחול מדויק אחד לפעולה, focus וקישורים. צבעים סמנטיים רק למצבי מערכת.
4. **Hebrew-first type:** Heebo בכל המערכת, ללא tracking על עברית, line-height נדיב יותר מלטינית, latin/mono מבודדים ב-`ltr-meta`.
5. **צפיפות לפי הקשר:** Dense (טבלאות, CPQ) / Comfortable (טפסים, הגדרות, onboarding) / Marketing — אותם טוקנים, צפיפות שונה.
6. **Mobile ≥17px לתוכן ראשי, ≥48px מגע, ≤4 לשוניות.**
7. **Motion פונקציונלי:** 120–240ms, opacity/transform בלבד, `prefers-reduced-motion` מכובד.
8. **Dark mode נשמר** כחוויה מלאה (בהתאם ל-`SITE-SECURE-UI-DESIGN-RULES.md`).

---

## 4. Design Tokens מוצעים

> שמות חדשים בלבד ב-`@theme` נבחרו כך שלא יתנגשו ב-utilities קיימים של Tailwind (`text-sm`, `shadow-lg` וכו').
> ערכים המסומנים ⚑ תלויים בהכרעות בסעיף 9.

### 4.1 צבע — light

| Token | Tailwind utility | ערך | מקור |
|-------|------------------|-----|------|
| `--color-action` (Primary) | `bg-action` | ⚑ `#0b6bcb` | קיים |
| `--color-action-hover` | `bg-action-hover` | `#095aa9` | קיים |
| `--color-action-subtle` **חדש** | `bg-action-subtle` | `#f0f7fd` (primary-50) | מה-ramp הקיים |
| `--color-navy-950…500` **חדש** (Secondary) | `bg-navy-900` | `#070b12 · #0b1220 · #111c2e · #17243a · #243550 · #334766` | איחוד navy הקיימים |
| `--color-secondary` **חדש** | `bg-secondary` | `var(--color-navy-900)` | |
| `--color-accent` **חדש** | `text-accent` | `#4d9adc` (primary-400) — הדגשה על רקע כהה | קיים ב-auth |
| `--color-bg-0` (Background) | `bg-bg-0` | ⚑ `#f1f5f9` | איחוד עם index.html |
| `--color-surface` **alias** → `--color-bg-1` | `bg-surface` | `#ffffff` | |
| `--color-surface-elevated` **alias** → `--color-bg-2` | `bg-surface-elevated` | `#ffffff` / `#f8fafc` | |
| `--color-border` | `border-border` | `#d8dee8` | קיים |
| `--color-border-subtle` **חדש** | `border-border-subtle` | `#e6eaf0` | |
| `--color-fg` (Text primary) | `text-fg` | `#0f172a` | קיים (17.85:1 על לבן) |
| `--color-fg-muted` (Text secondary) | `text-fg-muted` | `#475569` | קיים (7.58:1) |
| `--color-fg-subtle` (Text muted) | `text-fg-subtle` | `#64748b` | קיים — 4.76:1 על לבן, **4.34:1 על canvas `#f1f5f9` (נכשל AA)**; מותר רק על surface, או להכהות |
| `--color-success / warning / danger / info` | | `#067647 · #b54708 · #b42318 · #0b6bcb` | קיים |
| `--color-*-subtle` **חדש** לכל סמנטי | `bg-success-subtle` | color-mix 10% על surface | |

### 4.2 צבע — dark (⚑ navy במקום graphite)

| Token | graphite (היום) | navy (מוצע) |
|-------|-----------------|-------------|
| `--color-bg-0` | `#0b0d10` | `#0b1220` |
| `--color-bg` / `--color-bg-1` | `#11151a` / `#171c22` | `#111c2e` / `#131f33` |
| `--color-bg-2` | `#1c2229` | `#17243a` |
| `--color-border` | `#29313a` | `#243550` |
| `--color-fg-muted` | `#929ba6` (6.91:1) | `#a9b8cc` (9.29:1 על bg-0, 7.72:1 על bg-2) |
| `--color-fg-subtle` | `#6b7380` | `#8b9bb0` (6.03:1 על bg-1) — לא `#71839a` מה-JSON (4.40:1) |

### 4.3 טיפוגרפיה (Heebo)

| Token | Utility | Size / LH / Weight | מובייל |
|-------|---------|--------------------|--------|
| `--text-display` | `text-display` | clamp(2.25rem→3.5rem) / 1.1 / 700 | — |
| `--text-h1` | `text-h1` | 1.75rem (28) / 1.25 / 700 | 1.5rem |
| `--text-h2` | `text-h2` | 1.375rem (22) / 1.3 / 650 | |
| `--text-h3` | `text-h3` | 1.125rem (18) / 1.35 / 600 | |
| `--text-h4` | `text-h4` | 1rem (16) / 1.4 / 600 | |
| `--text-body-lg` | `text-body-lg` | 1.0625rem (17) / 1.6 | |
| `--text-body` | `text-body` | 0.9375rem (15) / 1.55 | **17px** |
| `--text-body-sm` | `text-body-sm` | 0.875rem (14) / 1.5 — טבלאות צפופות | 15px |
| `--text-caption` | `text-caption` | 0.8125rem (13) / 1.4 | 13px (מינימום) |
| `--text-label` | `text-label` | 0.875rem (14) / 1.3 / 500 | 15px |

כללים: ללא `letter-spacing` על עברית; tracking רק ל-latin uppercase בתוך `ltr-meta`; `font-variant-numeric: tabular-nums` למספרים/כסף.

### 4.4 Spacing
`4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64` — Tailwind כבר על בסיס `--spacing: 4px` (`p-1`…`p-16`). יתווספו `--space-20`, `--space-40` החסרים.

### 4.5 Radius ⚑

| Token | ערך | שימוש |
|-------|-----|-------|
| `--radius-sm` | 6px | badges, chips, checkbox |
| `--radius-md` | 8px | buttons, inputs, select |
| `--radius-lg` | 12px | cards, panels |
| `--radius-xl` | 16px | dialogs, bottom sheets, marketing cards |
| `--radius-full` | 9999px | pills, avatars |

הערה: `rounded-md/lg/xl` של Tailwind בשימוש ב-~42 מקומות; ייושרו לסקאלה (שינוי של 2–4px).
**סטטוס:** מיושם. `--radius-control` 8px, `--radius-panel` 12px; ה-override של 3px ב-`.ops-shell` הוסר. `rounded-md/lg/xl` של Tailwind עברו לסקאלה (8/12/16).

### 4.6 Shadows

| Token | ערך (light) | dark |
|-------|-------------|------|
| `--shadow-subtle` | `0 1px 2px rgb(15 23 42 / 5%)` | none |
| `--shadow-card` | `0 1px 3px rgb(15 23 42 / 6%), 0 1px 2px rgb(15 23 42 / 4%)` | none (border בלבד) |
| `--shadow-elevated` | `0 8px 24px rgb(15 23 42 / 10%)` | `0 12px 32px rgb(0 0 0 / 40%)` |
| `--shadow-modal` | `0 24px 48px rgb(15 23 42 / 18%)` | `0 24px 56px rgb(0 0 0 / 55%)` |

### 4.7 Motion

| Token | ערך | שימוש |
|-------|-----|-------|
| `--duration-fast` | 120ms | hover, color |
| `--duration-base` | 180ms | focus ring, press, toggle |
| `--duration-slow` | 240ms | dialog/sheet enter |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | ברירת מחדל |
| `--ease-out-cubic` | קיים | entry |
| `--focus-ring` | `0 0 0 3px color-mix(action 35%)` | כל רכיב אינטראקטיבי |

Loading: skeleton pulse בלבד, spinner רק בתוך כפתור/בלוק. Entry: fade + 4px translate, פעם אחת.

---

## 5. Component Architecture

```
packages/design-system/src/tokens.css   ← מקור אמת (צבע, type, radius, shadow, motion)
packages/design-system/src/tokens.json  ← mirror מסונכרן (נבדק בטסט)
packages/ui/src/                        ← primitives שצורכים רק טוקנים סמנטיים
apps/web/src/components/ui/             ← קומפוזיציות אפליקציה (ConfirmDialog…)
apps/web/src/styles.css                 ← layouts/feature CSS; מעבר הדרגתי לטוקנים
```

| קטגוריה | קיים | פעולה |
|---------|------|-------|
| Button | primary/secondary/ghost/danger/pill, loading, disabled | שדרוג: radius/type/focus מטוקנים, `size` (sm/md/lg), **`IconButton` חדש** |
| Inputs | Input (text/email/password/number/search), Textarea, Select, Checkbox, Radio, Switch | שדרוג: label 14px, hint/error 13px, focus ring אחיד, error icon, disabled |
| Cards | Card default/premium | שדרוג: `variant` interactive / stat / feature; `EmptyState` כ-empty card |
| Dialogs | Modal (bottom sheet במובייל), Drawer, ConfirmDialog | שדרוג: Drawer 48px close + focus restore; motion tokens |
| Feedback | Toast, Badge, Status, Skeleton, LoadingBlock, Empty/Error/Success | שדרוג: Badge tones, Toast tone; **`Alert` + `Spinner` חדשים** |
| Navigation | AppSidebar, Topbar, AppBottomNav (app-level) | טוקנים בלבד (Bottom Nav ≤4 כבר מיושם, לא משנים מבנה); **`Breadcrumbs` חדש** |
| Data | Table/TH/TD, ActivityRow, Tabs | שדרוג: sticky header, row hover; **`Pagination` חדש**; status tags = Badge tones |

אין יצירת רכיב כפול: כל רכיב חדש נוסף רק אם אין מקבילה ב-`packages/ui`.

---

## 6. Migration Strategy

| שלב | תוכן | שבירה צפויה | בדיקה |
|-----|------|-------------|-------|
| **M1 Tokens** | הוספת טוקנים סמנטיים ב-`tokens.css` (additive), סנכרון `tokens.json`, תיקון canvas mismatch | אפס (aliases) | build web/ssp/WorkForce, טסט סנכרון |
| **M2 Core UI** | שדרוג primitives ב-`packages/ui` לטוקנים החדשים + רכיבים חסרים | שינוי ויזואלי מבוקר (radius/type) | `packages/ui` tests, web tests |
| **M3 Auth** | `auth-premium` → טוקנים (radius-xl, type scale) | ויזואלי | auth tests, 390/1440 |
| **M4 Onboarding** | | ויזואלי | onboarding tests |
| **M5 Marketing** | `--mkt-*` → aliases של טוקני המערכת (כחול/navy) | ויזואלי | landing tests, Lighthouse |
| **M6 Dashboard** | `ops-*` dashboard → טוקנים | ויזואלי | dashboard tests |
| **M7 שאר המסכים** | CPQ, CRM, Field, Settings | הדרגתי | לפי מודול |

כללים: לא מוחקים selector לפני `rg` על צרכנים; כל שלב = build + tsc + eslint + tests לפני המעבר הבא.

---

## 7. קבצים שיושפעו

| שלב | קבצים |
|-----|-------|
| M1 | `packages/design-system/src/tokens.css`, `tokens.json`, `apps/web/index.html` (canvas), `apps/web/src/lib/theme.ts` (canvas), `apps/web/src/styles.css` (בסיס body + `.ops-shell` radius) |
| M2 | `packages/ui/src/{Button,Field,Controls,Display,Feedback,Overlay,Table,TabsHeader}.tsx`, `index.ts`, `packages/ui/tests/primitives.test.tsx` |
| M3 | `apps/web/src/styles.css` (בלוק `auth-*`), `components/auth/*` |
| M4 | `components/Onboarding*.tsx`, בלוק onboarding ב-styles.css |
| M5 | `apps/web/src/styles/marketing-enterprise.css` (בלוק טוקנים) |
| M6 | `components/dashboard/*`, בלוק `ops-dashboard*` |

---

## 8. סיכונים

| סיכון | חומרה | מיתון |
|-------|-------|-------|
| `tokens.css` משותף ל-`ssp` ו-`WorkForce` | גבוהה | שינויים additive; שינוי ערך קיים רק לאחר build של שלוש האפליקציות |
| שינוי radius של `.ops-shell` (3px) משנה את כל האפליקציה בבת אחת | בינונית | הכרעה מפורשת (סעיף 9); בדיקה ויזואלית במסכי ליבה |
| body 14→15px משנה עימוד בטבלאות צפופות | בינונית | טבלאות נשארות `text-body-sm` (14) |
| מעבר dark graphite → navy | בינונית | הכרעה מפורשת; contrast check |
| טסטים שבודקים class names (`bg-action`, `bg-bg-subtle`) | נמוכה | שמירת שמות utilities קיימים |
| 64 `!important` ו-overrides כפולים ב-styles.css | בינונית | לא נוגעים בשלב זה; רק דרך טוקנים |

---

## 9. הכרעות עיצוביות פתוחות

| # | הכרעה | המלצה | חלופה |
|---|-------|-------|-------|
| D1 | צבע כפתור ראשי | **הוכרע: כחול פעולה** (navy לזהות/chrome) | — |
| D2 | כחול אחד לכל המוצר | **הוכרע: `#0b6bcb` גם בשיווק** | — |
| D3 | Radius באפליקציה | **הוכרע: 8px controls / 12px cards** | — |
| D4 | גוף טקסט בדסקטופ | **הוכרע: 15px** (מובייל 17px) | — |
| D5 | רקע dark mode | **הוכרע: navy `#0b1220`** | — |

---

## 10. סדר ביצוע

1. M1 — טוקנים (additive) + טסט סנכרון JSON↔CSS + תיקון canvas → build ×3, tests.
2. M2 — primitives ב-`packages/ui` + רכיבים חסרים → tests, tsc, eslint, build.
3. M3 — Auth.
4. M4 — Onboarding.
5. M5 — Marketing tokens → aliases.
6. M6 — Dashboard.
7. M7 — שאר המסכים (Phase 1.x / Phase 2).

---

## 11. סטטוס יישום (2026-11-27)

### M1 Tokens — הושלם (additive)
- `tokens.css`: navy ramp (`navy-500…950`), `accent`, סקאלת type (`text-display…text-label` עם line-height/weight), `shadow-subtle/elevated/modal`, `ease-standard`, `--duration-fast/base/slow`, `--space-20/40`, `--tap-target` (44px; 48px ≤768).
- Aliases סמנטיים (`secondary`, `surface`, `surface-elevated`, `border-subtle`, `*-subtle` לסטטוסים, `--focus-ring`) מוגדרים מחדש בכל scope של theme (`:root`, `.dark`, `.auth-root`, `.public-root`, `.platform-home`) — אחרת `var()` נפתר ב-`:root` בלבד.
- מובייל ≤768: `text-body` 17px, `text-body-sm`/`text-label` 15px, `h1` 24px, tap target 48px.
- תיקון נגישות: `--color-fg-subtle` `#64748b` → `#5b6b80` (≥4.8:1 על כל canvas בהיר; קודם 4.3–4.5).
- `tokens.json` סונכרן; `apps/web/tests/design-tokens.test.ts` מוודא סנכרון JSON↔CSS ו-AA contrast.
- `packages/ui/src/cn.ts`: `extendTailwindMerge` עם קבוצות font-size/shadow החדשות (אחרת `text-label` נמחק מול `text-*` צבע).

### M1b — הכרעות D2–D5 (הוחלו)
- **D2:** `--mkt-blue` `#2563eb` → `#0b6bcb`; hover `#095aa9` (לבן עליו ≥6:1); `--mkt-blue-bright` → `#4d9adc` (accent) לשימוש על navy בלבד. kicker, focus ו-hover של כפתור משני: כחול פעולה על רקע בהיר, accent בתוך `.mkt-dark`. כל ה-`rgb()` הקשיחים של הכחול הישן הוחלפו. `--mkt-muted` → `#5b6b80` (AA).
- **D3:** סקאלת radius sm/md/lg/xl/full = 6/8/12/16/9999; control 8, panel 12; הוסר override ה-3px ב-`.ops-shell`.
- **D4:** `--text-body` 15px בדסקטופ (17px מובייל). `body { font-size: 14px }` הבסיסי ב-`styles.css` **לא שונה** — רק רכיבים שמשתמשים ב-`text-body` גדלו; העלאת הבסיס הגלובלי = שלב M6/M7.
- **D5:** dark → navy (`bg-0 #0b1220`, `bg #111c2e`, `bg-1 #131f33`, `bg-2 #17243a`, `border #243550`, `fg-muted #a9b8cc`, `fg-subtle #8b9bb0`), גם ב-`html.dark .public-root`. canvas בהיר אוחד ל-`#f1f5f9` (= `theme.ts`/`index.html`). טסטים חדשים: סנכרון radius, canvas ↔ `theme.ts`, AA על משטחי dark.

### M2 Core UI — הושלם
| רכיב | שינוי |
|------|-------|
| Button | `size` sm/md/lg, `text-label`, motion tokens, tap target; **`IconButton` חדש** (aria-label חובה, loading) |
| Field / Input / Textarea / Select | tap target, `text-body`, focus ring אחיד, `aria-invalid` → border danger, error עם אייקון, hint `text-caption` |
| Checkbox / Radio / Switch | שורה בגובה tap target, `accent-action`, focus ring ל-Switch |
| Card | `interactive`; **`StatCard` חדש** |
| Badge / Status | `tone` (neutral/action/success/warning/danger/info), `text-caption` |
| Feedback | **`Alert` + `Spinner` חדשים**; `EmptyState` עם `icon` + `variant="card"`; skeleton מכבד `prefers-reduced-motion` |
| Modal / Drawer | `shadow-modal`; Drawer: focus ראשון + החזרת focus, `aria-labelledby`, safe-area, כפתור סגירה 48px במובייל |
| Toast | `tone` (neutral/success/danger) עם פס צד, `role=alert` לשגיאה |
| Tooltip | תיקון מיקום ב-RTL |
| Tabs | ניווט מקלדת (חיצים/Home/End, מודע RTL), roving tabindex |
| PageHeader | הוסר letter-spacing שלילי על עברית |
| Table | `stickyHeader`, `TR interactive`, `text-body-sm` |
| Navigation | **`Breadcrumbs` + `Pagination` חדשים** |

טסטים: `packages/ui/tests/design-system.test.tsx` (13) + primitives קיימים — 22/22.

### אימות
- `packages/ui`: tsc ✓, eslint ✓, vitest 22/22.
- `apps/web`: build ✓; eslint על קבצים ששונו ✓; tsc — 0 שגיאות בקבצים ששונו (30 שגיאות קיימות מראש ב-router/portal/ssp).
- `apps/ssp`, `apps/WorkForce`: build ✓.
- web vitest (אחרי D2–D5): 1077 עוברים / 23 נכשלים ב-11 קבצים — **כולם קיימים מראש** (אומת ע"י stash של `packages/ui` + `design-system` ל-HEAD): `public`, `legal` (mock של `useRouterState`), `customer-contacts` (`useSession`), `profile-settings-2`, `security-settings-2`, `warranty-detail`, `q2-catalog-starter` (mock חסר `lazyRouteComponent`), `admin-ops-center` (תלוי תאריך), `feedback`, `attention-dash3`, `dashboard-tablet-breakpoint`.
- תוקנו בדרך: `theme.test` (מיקום בלוק aliases), `new-lead-sheet` (`PlanQuotaAlert` לא דורש session בלי notice), `foundation.test` (עודכן לכלל 4 טאבים).

### מסכים
- **על המערכת החדשה (דרך primitives):** כל מסך שמשתמש ב-`@site-secure/ui` Button/Input/Modal/Drawer/Toast/Tabs/Table/Badge/EmptyState — auth forms, onboarding, הגדרות, CRM, CPQ dialogs.
- **עדיין על CSS ישן:** `auth-premium` shell (M3), onboarding layout (M4), שיווק `--mkt-*` (M5), `ops-dashboard*` + `.ops-shell` radius (M6), field/portal/admin CSS מקומי (M7).

### M3 / Phase 1.2 Auth — הושלם (2026-11-27)
- `AuthLayout mode="adaptive"` ל-login / register / verify-email / forgot / reset: עוקב אחרי light/dark (הוסרו מ-`isBrandDarkPath` + `index.html`). פאנל מותג navy קבוע (`.dark` + `bg-navy-950`), סטטי, בלי glow/grid/noise.
- `mode="console"` (ברירת מחדל) = ה-shell הכהה הקודם להזמנות (`/invite/*`, `/portal/invite/*`); tokens הכהים הוגבלו ל-`.auth-root.auth-console`.
- **עדכון (2026-11-27): `/onboarding` עבר ל-`mode="adaptive"`** ועוקב אחרי light/dark/system כמו login (נוסף ל-`THEMED_AUTH_PATHS` ב-`theme.ts` וב-`index.html`; מסכי הטעינה שלו גם `adaptive`). הזמנות ו-legal נשארים brand-dark.
- `AuthAlert` = `Alert` של ה-DS; כפתורים = `Button size="lg"` (במקום pill / `auth-cta`); `AuthEmailNotice` חדש; `AuthExperience` הוסר (דלף אורך סיסמה לאנימציה).
- **באג גלובלי שנמצא ב-Phase 1.2 — תוקן ב-Phase 1.2.1** (ראו הסעיף הבא).

### Phase 1.2.1 — Tailwind `@source` ל-`@site-secure/ui` — הושלם (2026-11-27)

**שורש הבעיה.** ב-Tailwind v4 נתיב `@source` נפתר יחסית לקובץ ה-CSS שמצהיר עליו, לא ל-root של הפרויקט. `apps/web/src/styles.css` הצהיר `@source "../../packages/ui/src"` → נפתר ל-`apps/packages/ui/src` (לא קיים), ולכן Tailwind לא סרק את `packages/ui/src` ולא ייצר utilities שמופיעים **רק** ב-primitives. (`apps/ssp` ו-`apps/WorkForce` השתמשו מההתחלה בנתיב הנכון `../../../packages/ui/src`.)

**התיקון (שורה אחת, `apps/web/src/styles.css`):**

```diff
-@source "../../packages/ui/src";
+@source "../../../packages/ui/src";
```

**Utilities שלא נוצרו קודם (114 מתוך 280 tokens שנסרקו ב-`packages/ui/src`; כולם נוצרים עכשיו).** הבולטים:
- Alert: `bg-{info,success,warning,danger}-subtle`, `border-[color-mix(in_srgb,var(--color-*)_30%,transparent)]`, `border-s-4 border-s-{danger,success}`.
- Tap targets: `min-h-[var(--tap-target)]`, `max-md:min-h-[var(--tap-target)]`, `size-[var(--tap-target)]`, `min-h-[var(--premium-cta-height)]`.
- Field / controls: `focus-visible:shadow-[var(--focus-ring)]`, `focus-within:shadow-[var(--focus-ring)]`, `aria-[invalid=true]:border-danger`, `disabled:*`, `placeholder:text-fg-subtle`, `has-[:disabled]:*`, `size-[1.125rem]` (checkbox), `start-0.5` / `transition-[inset-inline-start]` (Switch).
- אנימציות: `animate-spin`, `animate-pulse`, `motion-reduce:animate-none`.
- טיפוגרפיה: `text-body-lg`, `text-h3`, `text-h2`.
- צל/רדיוס: `shadow-{card,elevated,modal,subtle}`, `rounded-[var(--radius-{comfortable,pill,premium})]`.
- מיקום (כפתור העין בסיסמה): `top-1/2`, `-translate-y-1/2`, `-translate-x-1/2`, `left-1/2`.

11 ה-tokens שנשארים "חסרים" בסריקה אינם classes (selector של `querySelectorAll`, `aria-label`, שמות חבילות, `id="ss-dropdown-portal"`, class סמן `ss-field-shell-comfortable` שאין לו כללי CSS).

**אימות.** נבנו שלושה builds (`before` / `after_pathfix` / `final`) והושוו:
- סריקת ה-CSS שנוצר (`dist`) – כל ה-utilities הנ"ל קיימים, כולל גוף הכלל (למשל `.animate-spin{animation:var(--animate-spin)}` עם `@keyframes spin`).
- 228 צילומי מסך (6 רוחבים × light/dark × 19 מסכים) לכל build, השוואת פיקסלים: מסכי auth, landing ו-pricing זהים בפיקסל; השינוי מתמקד ב-8 מסכי אפליקציה שמשתמשים ב-primitives (לקוחות, הצעות מחיר, קטלוג, משימות, תיקי אתר, קריאות שירות, עבודות, פרויקטים) – כפתורים מקבלים גובה/ריפוד לפי ה-DS, טאבים מקבלים קו תחתון, `disabled` נראה disabled.
- `apps/ssp` ו-`apps/WorkForce`: ה-CSS שנוצר זהה byte-for-byte לפני/אחרי.

**polyfill של `.auth-adaptive` — הוסר.** כל הכללים של `.text-body-lg`, `.text-h3`, `.min-h-[…tap-target]`, `.cursor-not-allowed`, `.active:bg-action-active`, `.animate-spin`, `.size-12`, `.bg-*-subtle`, מיקום כפתור העין וגודל checkbox הוסרו. אומת שהסרתם לא משנה פיקסל אחד ב-228 המסכים וב-matrix מצבי ה-auth (שגיאה, ולידציה, שליחה חוזרת, נשלח, קישור לא תקין). נשארו כללי `.auth-*` שאינם polyfill, ו-`@keyframes auth-launch-spin` (בשימוש `.auth-launch-step-spin`).

**Guard.** `apps/web/tests/tailwind-source.test.ts` — לכל אחת מ-3 האפליקציות, `@source` שמצביע ל-`packages/ui/src` חייב להיפתר (יחסית לקובץ ה-CSS) לתיקייה הקיימת. נבדק שהוא נכשל על הנתיב הישן.

**ידוע / לא שונה (מחוץ ל-scope):**
- `@source "./src"` ב-`apps/web/src/styles.css` נפתר ל-`apps/web/src/src` (לא קיים). לא משפיע – Tailwind סורק את תיקיית ה-root של הפרויקט אוטומטית. לא שונה.
- מסך הצעות מחיר ברוחב ≤430px גולש אופקית (~445–447px מול 375–430) בטאבי הסינון — קיים לפני התיקון ולא תלוי בו.
- ב-768px שורת הכלים בלקוחות נכנסת לשורה אחת וה-placeholder של החיפוש נחתך ("…או כת") — תוצאה של גודל כפתורים נכון; לא שונה (אין redesign).

### Phase 1.3 — Onboarding & Invitations UI — הושלם (2026-11-28)

**היקף:** UI בלבד. לא שונו: לוגיקת שלבי onboarding (מספר / סדר / תנאים), יצירת workspace, קבלת הזמנה, הרשאות, תפקידים, plan, API, session, routing.

**Shell אחיד.** `AuthLayout` ו-`AuthLaunchScreen` תמיד `auth-adaptive` — ה-props `mode` / `tone` הוסרו (וכל `mode="adaptive"` מהקוראים). `/invite/*` ו-`/portal/invite/*` עוקבים אחרי light / dark / system: `THEMED_AUTH_PREFIXES` ב-`lib/theme.ts` ובסקריפט ה-boot ב-`index.html`. `isBrandDarkPath` נשאר רק ל-legal / public.

**רכיבים חדשים (`components/auth`):**
- `AuthChoice` / `AuthChoiceGroup` — אריח בחירה (radio או toggle), `min-h-[var(--tap-target)]`, `radius-control`, מצב נבחר `border-action bg-action-subtle` + סימון ✓, focus ring של ה-DS. הקבוצה = `role="radiogroup"` עם ניווט חיצים.
- `authButtonLinkClass()` — מראה `Button size="lg"` ל-`<Link>` של ה-router (primary / secondary).

**Onboarding (`OnboardingForm`, `OnboardingSoloSetup`, `routes/onboarding`):** סוג עסק / תחומים / גודל צוות / צבע מותג / פוקוס עבודה = `AuthChoice`; מע"מ = `Checkbox`; הודעות (plan מבוקש, נשמר להמשך, טיוטת CCTV, לקוח נוצר, בטא) = `Alert`; תצוגות מוכן / תצוגה מקדימה = `Card`; כפתורים ראשיים `Button lg w-full`, משניים נערמים במובייל. שגיאת session = `AuthHydrateError` (בלי "FastAPI"). ולידציה מעבירה פוקוס לשדה השגוי הראשון; לקבוצת סוג העסק `aria-invalid` + `aria-describedby` + `role="alert"`. כל ה-`data-testid` נשמרו.

**הזמנות:** טעינה = `Spinner` עם `role="status"`; פרטי הזמנה = `dl` ב-`bg-bg-1 radius-panel`; שגיאות / סטטוס לא תקף / חשבון שגוי = `Alert` (danger / warning); קישורי התחברות / הרשמה נערמים ברוחב מלא; שגיאת portal מוצגת מעל הכפתורים ומוכרזת.

**Legacy שהוסר (אחרי אימות שאין שימוש):** `.auth-shell` (grid / glow / noise), `.auth-cta`, `.auth-field-focus`, כל בלוק `.auth-premium` (כולל overrides של `ss-btn-pill` / `ss-field-comfortable` בתוכו), `.auth-ready-card`, `.auth-root.auth-console` ו-12 tokens `--color-auth-*` (+ `--color-auth-panel*` ב-`.dark`).

**Legacy שנשאר (בשימוש מחוץ ל-scope):** `.ss-btn-pill` (Button `pill`) ו-`.ss-field-comfortable` (Field `comfortable`) — בשימוש ב-`routes/dev/ui.tsx`; `isBrandDarkPath` / `ss-brand-dark` — legal / public. לא נגעו: `ss-auth-shake`, `auth-status-pulse`, `auth-launch-progress`, `auth-launch-exit`.

**אימות (נתוני mock בלבד — session מזויף + API stubs):** 24 מצבים × 6 רוחבים × light / dark (+ system ב-390 / 1440) = 336 צילומים על build ייצור. לפני: 154 צילומים בקונסולה הכהה הכפויה, 35 מצבי מובייל עם יעדי מגע <44px, 84 עם טקסט עברי <14px. אחרי: 0 שגיאות, 0 גלישה אופקית, 0 יעדי מגע קטנים, 0 קונסולה כהה, 0 אי-התאמות theme; נשאר טקסט 13px רק בהודעות שגיאת שדה (`FieldShell` → `text-caption`). ניגודיות ≥5.28:1; פוקוס נראה (2px `--color-focus`); אין אנימציות ב-reduced motion. Guards: `design-tokens.test` (אין `auth-console/premium/shell/cta` ו-`--color-auth-`), `theme.test` (הזמנות לא brand-dark), `foundation.test` (פוקוס אחרי ולידציה + ניווט חיצים).

**ידוע / לא שונה:** `he.inviteWrongAccountHint` משבץ את המייל בתוך המחרוזת → שבירה במקף; ב-portal סטטוס לא תקף מציג את `he.portalInviteTitle` כטקסט שגיאה (לוגיקה קיימת); bidi לא אידיאלי במחרוזת ה-plan המבוקש; `text-caption` (13px) בשגיאות שדה במובייל — החלטת DS.

### Phase 1.4 — Dashboard & App Shell — הושלם (2026-11-28)

**היקף:** UI בלבד. לא שונו: data fetching / קריאות API, נגזרות הדשבורד (`showAttention`, `showSecondary`, `home_variant` וכו'), routes, יעדי ניווט, הרשאות / נראות לפי תפקיד, פריטי ניווט (לא הוסר פריט), מספר פריטי הניווט התחתון (4). גודל גופן ה-body הגלובלי לא שונה.

**Token חדש (additive):** `--color-action-text` — טקסט / קישור בצבע action על משטח (לא מילוי). light = `var(--color-action)` (ללא שינוי חזותי); dark = `color-mix(in srgb, var(--color-action) 60%, var(--color-fg))` — ‏#0b6bcb על `bg-1` כהה נותן 3.13:1 בלבד (קיים לפני השלב, 3.16:1 ב-baseline). בשימוש בדשבורד, ב-`NotificationBell`, בפריט הפעיל בניווט התחתון ובאייקון הפעיל בסיידבר. Guard ב-`theme.test`.

**דשבורד (`components/dashboard`):**
- `dash-ui.tsx` (חדש, פנימי לדשבורד): `DashPanel` (section + `Card`), `DashPanelHeader` (h2 `text-h4`), `DashSection` (אזור עם `aria-label` ותווית גלויה), `DashEmpty`, `dashLinkClass`, `dashSecondaryActionClass`, `dashRowClass`, `dashToneDot` (`StatusTone` → נקודה).
- מבנה: Hero (ברכה + הקשר + סקירת היום + פעולות) → באנר מכסה (`Alert`) מיד אחרי ה-Hero → "תחילת עבודה" (כשרלוונטי) → תפעול (דורשים טיפול | היום, לוח תפעול) → מכירות (אירועים | מחזור הצעות, הצעות אחרונות). Layout מבוסס container queries (`@container` + `@4xl:`) — זוגות רק כשיש מקום אמיתי (1024+, ו-1280 עם סיידבר).
- רכיבים שהועברו: `DashboardCommandHero`, `DashboardCommandBalance`, `DashboardQuickActions`, `CommandStatus`, `AttentionList`, `ActiveWork`, `OpsBoardCard`, `DashboardActivity`, `QuotePipeline`, `RecentQuotes`, `WorkspaceSetup`, `NextBestAction`, `UsageThresholdBanner`, `DashboardFreshness`, `DashboardSkeleton`, `OpsDashboard`, `ObserveDashboard`; route `dashboard.tsx` (שגיאה = `ErrorState` ב-`Card`, retry = `Button loading`) ו-`attention.tsx`.
- שינויי הצגה מכוונים: CTA בשורת "דורשים טיפול" מוצג רק לשורה ניווטית; CTA ההצעה ב-`NextBestAction` = `NewQuoteButton` ראשי; ב-`RecentQuotes` הסטטוס וה"פתח" בשורות נפרדות (תיקון "נשלחהפתח" הדבוק); כותרות ארוכות נשברות במקום להיחתך.
- `data-testid` קיימים נשמרו; נוספו `dash-*` / `today-row` / `attention-row` / `recent-quote-*` / `pipeline-station-*`.

**App Shell (`styles.css` + TSX):** topbar (3.5rem, `bg`, טוקני גופן), סיידבר (`bg`, קישורים `min-height: var(--tap-target)`, `text-body-sm`, פס 3px בצד ההתחלה לפריט פעיל, מכווץ 4rem עם brand מוערם), ניווט תחתון (קפסולה `bg-nav` + `border` + `shadow-elevated` במקום הקפסולה השחורה הקבועה; פריטים `text-caption` 13px; puck `action-subtle`), sheets (כותרת `--text-h3`, סגירה `--tap-target`). כפתורי header (חיפוש, התראות, `HeaderPopover`, `UserAccountMenu`) = `--tap-target`; `NotificationBell` (panel `radius-panel` + `shadow-popover` — הפניה קודמת ל-`--radius-card` שלא קיים; badge `text-danger-fg`); `WorkspaceSwitcher` (אפשרויות ≥44px, focus ring, **Escape סוגר ומחזיר פוקוס** — לא היה קודם). Shell admin / SSP חולקים את המחלקות ויורשים (לא שונו קבצי admin / SSP).

**Legacy שהוסר:** 651 כללי CSS / 795 selectors (4,219 שורות) של מחלקות דשבורד ו-shell שאין להן שימוש ב-web / SSP / WorkForce / `packages/ui` / tests (`ops-command-*`, `ops-dashboard-*`, `ops-qa*`, `ops-today-*`, `ops-attention-*`, `ops-recent-*`, `ops-quote-pipeline*`, `ops-usage-row*`, `ops-setup-bar` ועוד), שכבת "capsule re-skin" של הניווט התחתון, overrides של `.dark .ops-bottom-nav*`, כפילויות `.ops-topbar` / סיידבר. `styles.css`: ‏30,523 → 23,841 שורות לאורך Phase 1 (BOM + CRLF נשמרו).

**Legacy שנשאר:** `DashboardZone` / `ops-zone*` (SSP), `ActivityRow` / `.ss-activity-row*` (Field + Service), מחלקות shell של admin (`admin-ops-*`, `ops-nav*`, `ops-mobile-nav*`), `.ops-account-avatar`, `.ops-card` / `.ops-panel`; רכיבי דשבורד שלא בשימוש בדשבורד: `ActivationCard`, `ActivityList`, `BusinessHealth`, `BusinessSnapshot`, `CommercialPulse`, `DashboardCommandHeader`, `DashboardKpiRow`, `DashboardSignalStrip`, `FieldTodaySkeleton`, `OpsHero`, `SalesSnapshot`, `SecurityStatus`, `UxRings`, `RingMetric`; `UsageSnapshot` (הגדרות חיוב).

**אימות (נתוני mock בלבד):** 11 מצבים (ops, quiet, activation, usage, sales, observe, loading, error, demo, inactive, collapsed) × 6 רוחבים × light / dark (+ system ב-390 / 1440) = 145 צילומים על build ייצור. לפני: 145/145 עם יעדי מגע <44px (90 במובייל), 145/145 עם טקסט <13px (7,493 אלמנטים, עד 10px), 117 עם gradients. אחרי: 0 / 0 / 0, 0 גלישה, 0 שגיאות. ניגודיות טקסט ≥4.87:1 בכל המצבים בשתי ה-themes (לפני: 2.79–3.16 ב-dark, 1.13 ב-activation light). מקלדת: סדר פוקוס לוגי, outline 2px; Escape סוגר התראות / More / sheets / workspace switcher עם החזרת פוקוס. reduced motion: transitions ≈0.

**ידוע / לא שונה:** `NewQuoteButton` (מודול הצעות) עדיין `text-sm` / `text-action` — בדשבורד מועבר `text-action-text!`; `/app/quotes` גולש אופקית ב-≤430px (קיים, מודול הצעות). *(הנושאים `bg-subtle` ב-dark, `Spinner` + reduced-motion ו-`action-text` ב-link טופלו ב-Phase 1.4.1 להלן.)*

### Phase 1.4.1 — DS Polish & Accessibility — הושלם (2026-11-28)

מקומי בלבד, ללא commit / push. לא נגענו ב-backend, DB, API, auth, routing, ולא במודולי Quotes / Customers / Projects / Service / Catalog / SSP / WorkForce.

**1. `--color-bg-subtle` ב-dark.** היה `#131f33` = `--color-bg-1` (נעלם על כרטיס). עכשיו, טוקן מרכזי יחיד ב-`tokens.css`:
`--color-bg-subtle: color-mix(in srgb, var(--color-fg) 5%, var(--color-bg-1))` → `#1e2a3d`. אין hex חדש; אותה בנייה כמו טוקני `*-subtle`. `tokens.json` (מראה resolved) עודכן ל-`#1e2a3d`. light ללא שינוי (`#f4f6f9`); `.public-root` ממשיך לדרוס.

| משטח (dark) | ערך | ניגודיות מול bg-1 |
|---|---|---|
| bg-0 (עמוד) | `#0b1220` | — |
| bg (chrome) | `#111c2e` | — |
| bg-1 (כרטיס) | `#131f33` | 1.00 |
| bg-2 (popover) | `#17243a` | — |
| **bg-subtle (well / hover / skeleton)** | **`#1e2a3d`** | **1.14** (light: 1.08) |

**2. Spinner + `prefers-reduced-motion`.** מנגנון משותף אחד: `SPIN_CLASS = "animate-spin motion-reduce:animate-none"` ב-`packages/ui/src/Feedback.tsx`, בשימוש `Spinner`, loader של `Button` ו-`IconButton`. ב-reduced-motion האייקון (קשת פתוחה של `LoaderCircle`) נשאר גלוי; המצב מועבר גם דרך `role="status"` + label ו-`aria-busy`. אומת: `animation-name` = `spin` רגיל, `none` ב-reduced-motion.

**3. `Button variant="link"`.** לא היה קיים ב-Button המשותף — נוסף כתוספת (שאר ה-variants לא שונו): `text-action-text`, hover = `bg-action-subtle` + underline, focus ring קיים, `min-w-0 px-2` (יעד מגע נשמר 44 / 48), disabled = `text-fg-muted`, loading = `aria-busy`.

**4. החלטה: `--color-action-text` נשאר.** light = `--color-action`; dark = `color-mix(action 60%, fg)`. ניגודיות: light 5.28 · dark 6.20 על כרטיס; ב-hover 4.59 (light) / 5.67 (dark).

**5. סקירת שימוש ב-`action-text`.** אומץ: Button link, shell + רכיבי dashboard (`NotificationBell`, `WorkspaceSetup`, `ActiveWork`, `RecentQuotes`, `NextBestAction`, `AttentionList`, `dash-ui`) ו-6 קישורי dashboard שנותרו (`ActivityList`, `LeadsAttention`, `RingMetric`, `SecurityStatus` ×2, `UsageSnapshot`) — החלפת טוקן בלבד (`#0b6bcb` על כרטיס dark ≈3:1). **לא הוסב — הזדמנויות לשלבי מיגרציית ה-UI של כל מודול:** `SiteDossier` (7), `routes/portal/*` (5), `settings/users`, `LegalNav`, `SiteSecureLanding`, `CookieConsentBanner`, `PublicSurfaces`, `AuthChoice`, `FeedbackCenter`, `PlanQuotaAlert`, `FieldJob`, `catalog`, `warranties/$warrantyId`, ומודול הצעות (`NewQuoteButton`, `QuoteBuilder`, `QuoteContextCard`, `QuoteStartOptions`, `QuoteAlternativesBar`, `quotes/$quoteId`).

**6. אופציונלי (לא בוצע):** `dashHover` ב-`dash-ui.tsx` (`color-mix` ידני) כעת מיותר לאחר תיקון הטוקן — ניקוי שייך לארכיטקטורת הדשבורד.

**אימות:** טסטים חדשים ב-`packages/ui/tests/design-system.test.tsx` (30/30) וב-`apps/web/tests/theme.test.tsx` + `design-tokens.test.ts` (היררכיית dark, light ללא שינוי). Web vitest: 21 כשלים ב-10 קבצים = baseline. tsc: 30 שגיאות = baseline (0 בקבצים ששונו). ESLint נקי בקבצים ששונו. builds: web / SSP / WorkForce עוברים. QA ויזואלי: light / dark / system, 390 / 768 / 1280, reduced-motion; dashboard + shell: 145 captures, 0 שגיאות / overflow / יעדי מגע קטנים / ניגודיות כושלת.
