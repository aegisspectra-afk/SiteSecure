# SITE SECURE — Behavioral UX, Conversion & Product Value Audit

**Document type:** Behavioral UX, Conversion, Pricing & Onboarding Strategy (Audit & Blueprint Only)  
**Repository:** `SiteSecureV1`  
**Audit Date:** 2026-11-27  
**Mode:** Strictly read-only inspection & strategy documentation. No source code, database schema, packages, or UI were modified.

**Linked Canonical Documents (not duplicated here):**
- Round Brief & Scope: `Docs/SITE_SECURE_MASTER_BRIEF.md`
- Verified Product State: `Docs/STATE_OF_PRODUCT.md`
- Mobile Guidelines (Mandatory `≤768px` / `390px`): [`docs/design/mobile-guidelines.md`](docs/design/mobile-guidelines.md)
- Marketing Navigation Spec: `Docs/design/marketing-nav.md`
- Future Billing Gateway Design (Not Live): `Docs/billing/PAYPLUS_PLAN.md`
- Long-Term Product Blueprint (Historical / Pre-Free Model): `SITE_SECURE_MASTER_PRODUCT_BLUEPRINT.md`

---

## 1. Executive Summary

SITE SECURE already possesses a strong operational core for physical security, CCTV, low-voltage, and service integrators: tenant-isolated workspaces, quote lifecycle + CPQ + public approval links, customer 360, site dossiers, project-to-field-job handoff, technician checklists with handover certificates, and a unified authorization catalog (`packages/authz/catalog.json`).

However, inspecting the actual code across the marketing site, pricing UI, auth funnel, onboarding, and first-run dashboard reveals a wide gap between **what the product can actually do** and **what a first-time visitor experiences in the first 5 minutes**:

1. **Pricing & Tier Identity Conflict ("3 vs 4 plans" + Launch vs Team recommendation):**
   - `packages/authz/catalog.json` defines **4 plans** (`free` ₪0, `pro` ₪129 list / ₪99 launch, `business` ₪349, `enterprise` custom), and **annual billing has been explicitly removed** (`annual_bonus_months: 0`).
   - Meanwhile, `HomePricingTeaser.tsx` and `InteractivePricingExperience.tsx` display all 4 cards while giving `Pro` a `"מחיר השקה"` badge (`"חוסכים ₪30 בחודש · נעלו את מחיר ההשקה"`) AND simultaneously giving `Business` `"מומלץ לצוותים"` / `"מתאים לצוותים"`, pre-selecting `Free` by default, and requiring manual billing requests (`PAYMENT_PROCESSING_ENABLED = false`) — which contradicts `"נעלו את מחיר ההשקה"` during registration (`"החשבון... נפתח בחינם (Free); לאחר ההקמה ניתן להגיש בקשת מעבר מסלול"`).
2. **Broken Intent & Cross-Tab State Loss Across Registration:**
   - The landing page's interactive CCTV Storage Calculator (`PublicCctvStorageTool.tsx`, `LandingCctvHeroCalc.tsx`) saves `ss.public-cctv-sizing-draft` in **`sessionStorage`** (`apps/web/src/lib/public-cctv-draft.ts`). When email verification opens `/login` in a **new browser tab**, `QuoteBuilder.tsx` and `SystemBuilderDrawer.tsx` read only `sessionStorage` and ignore the `localStorage` copy in `ss.signup-intent.v1`, losing the user's pre-signup sizing work.
   - `intended_plan_key` survives `/register` → `/verify-email` → `/onboarding`, then gets cleared on onboarding completion (`OnboardingSoloSetup.tsx`) without pre-populating `BillingUpgradeDialog.tsx`, which still hardcodes `targetPlan = "pro"` and empty contact fields.
   - Users enter `fullName` in `/register` (not persisted to `profiles` when email confirmation is required because `data.session` is `null`), get asked for `fullName` **again** in `/onboarding`, enter `workspaceName`, and then get asked for `businessName` **a third time** in `OnboardingSoloSetup.tsx` (`business_vat` step).
3. **High-Friction, Over-Technical Onboarding Before Any Product Taste:**
   - Onboarding splits inconsistently between a 3-step `AuthStepRail` (`OnboardingForm.tsx`) and a 5-step sequential wizard (`OnboardingSoloSetup.tsx`) that forces a non-skippable bracket-edited `payment_terms` box (`"[השלימו כאן את תנאי התשלום שלכם]"`) and a technical CSV catalog upload before the user ever reaches the dashboard.
4. **An "Empty & Cold" First-Time Dashboard + Orphaned Guidance Components:**
   - A brand-new owner lands on `OpsDashboard.tsx` seeing `"הכול שקט כרגע"`, `0` chips, `₪0` open balance, empty `ActiveWork`, an empty technician dispatch message (`"כל העבודות הפתוחות משובצות"` even with zero jobs), and a tiny `ActivationCard` strip. Meanwhile, dedicated onboarding components (`WorkspaceSetup.tsx` and `NextBestAction.tsx`) already exist in `apps/web/src/components/dashboard/` and are **completely unrendered** in `OpsDashboard.tsx`.
5. **Copy Leakage & Mobile Guideline Violations:**
   - Production Hebrew screens leak raw English kickers (`"CREATE YOUR ACCOUNT"`, `"EMAIL VERIFICATION"`, `"ACCESS GRANTED"`, `"Weak/Fair/Strong/Excellent"`, `"TODAY"`, `"SITE OPERATIONS"`, `"USAGE"`, `"EXPERIENCE"`, `"SECURITY"`) and unrelated product copy (`"משמרות וכוח אדם מנוהלים ב־Workforce Intelligence"` inside `loginDescription`).
   - Inside `/app`, `bottomNav()` (`apps/web/src/lib/app-nav.ts`) renders **5 tabs** instead of the mandatory **≤4 tabs** in `docs/design/mobile-guidelines.md`, and `apps/web/src/styles.css` sets `body { font-size: 14px; }` instead of mobile `≥17px`.

**Recommended Execution Order:**
- **P0 (Fix Flow, Intent, Truth & Mobile Spec):** Fix cross-tab CCTV draft handoff, remove duplicate `fullName` / `businessName` prompts, carry `intended_plan_key` into `BillingUpgradeDialog`, strip unrelated/English auth copy, fix mobile bottom nav to ≤4 items and `/app` mobile base font ≥17px.
- **P1 (Conversion, Onboarding & First-Run Value):** Compress onboarding into 3 progressive steps (deferring payment terms & CSV), add real product visuals to `#how`, resolve pricing card hierarchy (3 self-serve tiers + Enterprise banner), activate `WorkspaceSetup` + `NextBestAction` + contextual quota upgrade CTAs in `/app`.
- **P2 (Visual Hierarchy, Motion & Microcopy Polish):** Unify Hebrew copy across `he.ts`, polish capability upgrade discoverability (without hard blocks before intent), tighten mobile bottom sheets.
- **P3 (Ethical Measurement & Experimentation):** Instrument privacy-safe funnel telemetry over existing `marketing-analytics.ts` + server timestamps and test landing hero/pricing presentation.

---

## 2. Current-State Audit (Code-Verified Findings)

> Every finding below is verified directly against the repository source code as of 2026-11-27.

### 2.1 Landing Page & Public Marketing Surface
- **Active Route:** `apps/web/src/routes/index.tsx` renders `PublicHome` (`apps/web/src/components/public/PublicHome.tsx`), which renders `EnterpriseHome` (`apps/web/src/components/public/marketing/enterprise/EnterpriseHome.tsx`) wrapped in `MarketingShell.tsx` and styled via `apps/web/src/styles/marketing-enterprise.css`.
- **Unused Legacy Landing File:** `apps/web/src/components/public/marketing/SiteSecureLanding.tsx` (with `apps/web/src/i18n/site-secure-marketing-he.ts`) is still in the codebase and references `/landing-v2/*.webp` screenshots, but is **not routed anywhere**.
- **Top Navigation (`marketing-routes.ts`, `MarketingHeader.tsx`):** `מוצר` (`/product`), `פתרונות` (`/solutions`), `מחירון` (`/pricing`), `מחשבון אחסון` (`/tools/cctv-storage`), `כניסה` (`/login`), primary button `התחילו בחינם` (`/register`). About/Contact/Knowledge live in `MarketingFooter.tsx`.
- **Section Sequence on `/` (`EnterpriseHome.tsx`):**
  1. `#hero` (`mkt-dark`): Kicker `"SITE SECURE"`, H1 `"ניהול העסק. ניהול העבודה.\nניהול הלקוחות."`, two CTAs (`"התחילו עכשיו"` → `/register`, `"הכירו את המערכת"` → `#how`), paired with `<DemoDashboard />` (`דוגמה` badge, interactive KPI switches, animated counters, bar chart, compact activity feed).
  2. `#problem`: 3 problem cards (`PROBLEMS` in `marketing-content.ts`: Excel quotes, scattered WhatsApp site photos, completed jobs missing documentation/billing).
  3. `#how` (`HomeHowItWorks.tsx`): 6 interactive text steps (`ביקור`, `הצעה`, `אישור`, `התקנה`, `מסירה`, `שירות`) — **text-only cards with no product screenshots**.
  4. `#product-modules` (`PlatformExplorer.tsx` with `liveOnly`): 7 live module tabs (`לידים ופניות`, `לקוחות`, `פרויקטים`, `התקנות`, `קריאות שירות`, `הצעות מחיר`, `טכנאים`) using miniature abstract schematic layouts (`list`, `table`, `board`) tagged `"דוגמה"`.
  5. `#tools` (`LandingCctvHeroCalc.tsx`): Interactive CCTV storage calculator (cameras, MP, retention days, continuous/motion, H.264/H.265) computing TB/NVR/HDD via `@site-secure/cctv-sizing`, saving `ss.public-cctv-sizing-draft`, linking to `/register` (`"יצירת הצעת מחיר"`) and `/tools/cctv-storage`.
  6. `#solutions` (`SolutionsExplorer.tsx`): 4 segment tabs (`טכנאים עצמאיים`, `חברות התקנה קטנות`, `חברות אבטחה והתקנה`, `ארגונים גדולים`).
  7. `#pricing` (`HomePricingTeaser.tsx`): Renders all 4 catalog plans (`Free`, `Pro`, `Business`, `Enterprise`) directly from `@site-secure/authz`.
  8. `#security` (`HomeSecurity.tsx`): 4 trust cards (workspace isolation, RBAC, encryption, backups).
  9. `#faq`: 6 `<details>` items (`HOME_FAQ`).
  10. `#cta`: `<DemoRequestForm />` calling `submitBetaSignup` (`source: "landing_demo"`).
  11. Floating `<SupportPanel />` FAB (`"דברו איתנו"` — WhatsApp if `VITE_WHATSAPP_NUMBER` configured, demo form, free registration link) + `<CookieConsentBanner />` (only rendered if `usesNonEssentialCookies()` is true).

### 2.2 Pricing & Subscription Architecture (Single Source of Truth)
- **Canonical Catalog:** `packages/authz/catalog.json`, consumed by `packages/authz/src/public-pricing.ts` and mirrored by `apps/api/app/public_pricing.py` (`GET /api/v1/public/pricing`) and `apps/api/app/authz/pricing.py`.
- **Actual Plans in `catalog.json` (4 Plans, Monthly Only):**

| Plan Key | Name (HE) | List Price (before VAT) | Active Launch Price | Included Users (`max_members`) | Tech Limit | Storage | Monthly Quotes (`quota_quotes`) | Clients (`quota_clients`) | Extra Seat Tiers (₪/mo) | Key Capabilities Enabled |
|---|---|---|---|---|---|---|---|---|---|---|
| `free` | Free | ₪0 | — | 1 | 0 | 1 GB | 10 / calendar month | 30 | None | Core CRM, quotes, basic PDF, fast CCTV sizing, SITE SECURE branded handover |
| `pro` | Pro | ₪129 | **₪99** (`pro_launch_active: true`) | 2 | 0 | 10 GB | Unlimited (`0`) | 150 | 1–2: ₪49, 3–4: ₪39, 5–9: ₪29, 10+: ₪24 | `quotes.alternatives`, `branding.custom_handover`, `comms.whatsapp`, `quotes.sales_tracking` |
| `business` | Business | ₪349 | — | 5 | Unlimited (via seats) | 50 GB | Unlimited (`0`) | Unlimited (`0`) | Same tiered seats | All 10 capabilities (`field.technicians`, `field.dispatch`, `jobs.checklist`, `sites.dossier`, `service.reminders`, `quotes.profitability` + all Pro capabilities) |
| `enterprise` | Enterprise | Custom (`null`) | — | Unlimited | Unlimited | Unlimited | Unlimited | Unlimited | Custom | All capabilities + `accounting_documents`, `ai`, `branches`, SLA |

- **Billing Reality (`apps/web/src/lib/billing-honesty.ts` & `Docs/billing/PAYPLUS_PLAN.md`):**
  - `PAYMENT_PROCESSING_ENABLED = false`. There is **no live payment provider**.
  - `annual_bonus_months = 0` (`public-pricing.ts` marks annual billing `@deprecated Annual billing removed`; `ssPricingFaq` confirms monthly pricing only).
  - In-app `/app/settings/billing` (`apps/web/src/routes/app/settings/billing.tsx`) shows current subscription, usage meters (`UsageSnapshot.tsx`), a static 4-plan comparison, and opens `BillingUpgradeDialog.tsx` which submits a manual request (`POST /api/v1/workspaces/{id}/billing/upgrade-requests`) managed by platform admins (`/admin/billing-requests`, `AdminWorkspaceSubscriptionPanel.tsx`).
  - **Bug/Friction Found:** `BillingUpgradeDialog.tsx` initializes `targetPlan = "pro"`, `extraSeats = 0`, `contactName = ""`, `contactEmail = ""`, `contactPhone = ""` — completely ignoring the user's pre-signup `intended_plan_key` / `intended_extra_seats` and existing profile name/email.

### 2.3 Authentication, Verification, Redirects & Signup Intent
- **Routes:** `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`, `/invite/$token`, `/onboarding`.
- **Intent Persistence (`apps/web/src/lib/signup-intent.ts`):**
  - Stores `ss.signup-intent.v1` in `localStorage` (24-hour TTL) containing `plan_key`, `extra_seats`, `source_path`, and optional `cctv_draft`.
  - Passes `?plan=...&seats=...` through `/register`, `/login`, `/verify-email`, and `signupVerifyRedirectUrl()` (`emailRedirectTo` for Supabase), plus `user_metadata.intended_plan_key` & `intended_extra_seats`.
  - Selecting `enterprise` on `/register` saves intent and redirects directly to `/contact?topic=enterprise`.
  - `VerifyEmailPanel.tsx` listens to `focus` and `visibilitychange` to recover automatically if the user clicks the verification link in another tab.
- **Routing (`apps/web/src/lib/auth-routes.ts`):**
  - `landingPathForSession`: (1) valid invite `next` → (2) no workspace `/onboarding` → (3) platform admin or multi-workspace `/platform` → (4) `isIncompleteOwnerWorkspace` (`role_key === "owner" && onboarding_completed === false`) `/onboarding` → (5) `/app` (or `/app/today` for field roles).
- **Verified Friction Points:**
  1. `register.tsx` calls `api.patchMe({ full_name })` **only if `data.session` is immediately present**. When email verification is enabled (`!data.session`), `profiles.full_name` remains empty until onboarding, forcing `/onboarding` (`OnboardingForm.tsx`) to ask for `fullName` a second time.
  2. `verify-email.tsx` omits `steps` from `AuthLayout` and has no inline email input fallback if `?email=` is missing from the URL.
  3. `login.tsx` and `onboarding.tsx` trigger `AuthLaunchScreen` (`authLaunchSequence`) AND `routes/app/route.tsx` triggers `AuthLaunchScreen` again when mounting `/app` — creating a double artificial delay on first entry.
  4. `LoginForm.tsx` surfaces `"כניסה עם קוד יחידה"` (`sspUnitLoginToggle`) alongside standard login and mentions `"Workforce Intelligence"` in `loginDescription`.
  5. If an invited team member visits `/register?next=/invite/...` while an old `ss.signup-intent.v1` exists in `localStorage`, the register page displays the paid-plan selection box (`planCopy`) to an employee joining an existing workspace.

### 2.4 Workspace Creation & Onboarding
- **Files:** `apps/web/src/routes/onboarding.tsx`, `OnboardingForm.tsx`, `OnboardingSoloSetup.tsx`, `lib/onboarding-solo.ts`, `apps/api/app/routers/workspaces.py`, `apps/api/app/routers/auth.py`.
- **Strengths Already Built:** Server-persisted draft (`profiles.onboarding_draft`), idempotent workspace creation (`Idempotency-Key` `ws-onboard-<uuid>`), `onboarding_completed_at` and `onboarding_metadata` tracking, and resume protection for incomplete owner workspaces.
- **Verified UX Breakdown (Current 7-step split):**
  - Phase A (`OnboardingForm.tsx`, 3-step `AuthStepRail`: `חשבון → עסק → סיום`):
    1. `fullName` (if `profileDone` is false).
    2. `workspaceName` + `businessType` (6 radio options) + optional `specialties` (6 chips) + optional `teamSize` (4 chips). Submits `createWorkspace` (`POST /workspaces` with `onboarding: true`).
  - Phase B (`OnboardingSoloSetup.tsx`, replaces step 3 inside the same `max-w-[420px]` card with a new 5-step list!):
    3. `business_vat` — asks for **`businessName` again** (pre-filled from workspace name) + `vat` (`18`).
    4. `payment_terms` — pre-filled with `"[השלימו כאן את תנאי התשלום שלכם]"` and **blocks Next until brackets are removed, with NO Skip option**.
    5. `catalog` — **CSV file upload only** (`name, sku, list_price`) or Skip.
    6. `first_customer` — inline form (`name, phone, email`) or Skip.
    7. `first_quote` — button `"יצירת הצעה ראשונה"` (mints a blank quote and completes onboarding) or Skip to `/app`.
- Notice also: `lottie-registry.ts` documents `success` Lottie for `"Onboarding workspace ready (OnboardingForm, 72px)"`, yet `LottieAnimation` is **not imported or rendered** in `OnboardingForm.tsx` or `OnboardingSoloSetup.tsx`.

### 2.5 First-Time Dashboard, Feature Modules, Empty States & Upgrade UX
- **Live Modules Verified in App Shell (`app-nav.ts` & `routes/app/`):**
  - `dashboard` (`/app/dashboard`), `today` (`/app/today`), `leads` (`/app/leads`), `customers` (`/app/customers` + Customer 360 `$customerId`), `sites` (`/app/sites` + Site Dossier `$siteId`), `quotes` (`/app/quotes` + CPQ `QuoteBuilder.tsx` + public `/public/quotes/$token`), `catalog` (`/app/catalog`), `projects` (`/app/projects` + `$projectId`), `jobs` (`/app/jobs` + `$jobId`), `service` (`/app/service`), `tasks` (`/app/tasks`), `analytics` (`/app/analytics`), `settings/*` (`company`, `quotes`, `pdf-templates`, `sites`, `notifications`, `users`, `roles`, `billing`, `usage`, `security`, `audit`, `workspace`).
- **First-Time Dashboard (`OpsDashboard.tsx`):**
  - `DashboardCommandHero` displays `"הכול שקט כרגע"`, `0` chips (`דורשים טיפול: 0`, `עבודות היום: 0`, `הצעות פתוחות: 0`), `DashboardCommandBalance` displays `₪0`, `"0 הצעות פתוחות"`, `"אושר ₪0"`, and `DashboardQuickActions` shows `+ הצעת מחיר`, `לקוח חדש`, `אתר חדש`, `ליד חדש`, `משימה`.
  - When no attention items or open quotes exist (`isSparseWorkbench`), `OpsDashboard` renders `ActiveWork` (empty), `OpsBoardCard` (shows `"אין היום עבודות משובצות לטכנאים · כל העבודות הפתוחות משובצות"` when `jobs.assign` permission is true), and a compact `ActivationCard` strip (`"השלמת ההקמה · 33%"` with one `"המשך"` button).
  - **Orphaned Components:** `WorkspaceSetup.tsx` (checklist of workspace + customer + quote + invite) and `NextBestAction.tsx` exist in `components/dashboard/` and are **not imported or rendered** in `OpsDashboard.tsx`.
- **Upgrade Prompts & Quota Enforcement (`plan-quota.ts`, `QuoteShareDialog.tsx`, `QuoteAlternativesBar.tsx`):**
  - `planQuotaNotice(err)` builds `{ message, ctaLabel, ctaHref: "/app/settings/billing", requiredPlanKey }`, **but** `QuoteBuilder.tsx`, `routes/app/customers/index.tsx`, `SiteDossier.tsx`, `FieldJob.tsx`, and `NewLeadSheet.tsx` call `planQuotaMessage(err)` (text only), dropping the upgrade button/link completely. Only `settings/users.tsx` renders the link!
  - In `QuoteShareDialog.tsx`, when `!planHasCapability(planKey, "comms.whatsapp")`, the WhatsApp share action is silently omitted with no discoverable explanation or upgrade prompt.
  - In `QuoteAlternativesBar.tsx`, buttons stay clickable and trigger a 409 error on click when `quotes.alternatives` is disabled.

### 2.6 UI Design System, Animations & Mobile UX
- **Design Tokens:** `packages/design-system/src/tokens.css` & `apps/web/src/styles.css` (cool slate-blue enterprise surface `#f7f9fb` / `#ffffff`, primary action `#1d4ed8` / `#1c4e80`, semantic status tokens `--color-status-success/warning/danger`, `Noto Sans Hebrew` + `Rubik`).
- **Motion:** All CSS transitions (`mkt-reveal`, `ss-ops-enter`, `ss-auth-shake`, `AppBottomNav` sliding puck) respect `@media (prefers-reduced-motion: reduce)`. Lottie assets in `lottie-registry.ts` cover `securityShield`, `scan`, `success`, `sentEmail`, `networkConnecting`.
- **Mobile Audit vs `docs/design/mobile-guidelines.md`:**
  - **Pass:** Touch targets on marketing (`48px`), RTL-first `dir="rtl"`, `AppBottomNav` safe-area inset + active indicator, offline banner (`OfflineBanner`) + `networkConnecting` status chip, responsive tables/cards on quotes/customers/today.
  - **Violations Found:**
    1. `bottomNav()` (`apps/web/src/lib/app-nav.ts:565`) returns `.slice(0, 5)` (`בית · לקוחות · עבודה · משימות · עוד`), directly violating the guideline of **max 4 bottom nav items**.
    2. `apps/web/src/styles.css:24` sets `body { font-size: 14px; }`, whereas `docs/design/mobile-guidelines.md` requires **`≥17px` body/input font size** on mobile (`≤768px` / `390px`) to prevent iOS zoom and improve field readability. (`marketing-enterprise.css` correctly uses `1.0625rem` = `17px`.)
    3. `BillingUpgradeDialog.tsx` and `QuoteShareDialog.tsx` center as modal overlays on `sm+` (`items-end ... sm:items-center`) and lack full bottom-sheet drag/handle ergonomics on `<768px`.

---

## 3. Behavioral Psychology Analysis — All 9 Principles (Phase 2)

### 3.1 Summary Matrix

| Principle | Current Implementation | Problem | Recommended Implementation | Priority |
|---|---|---|---|---|
| **1. Framing Effect** | Hero emphasizes nouns (`"ניהול העסק. ניהול העבודה."`); Auth/Billing highlight administrative disclaimers (`"פעיל תהליכית · לא מחויב"`). | Visitors read software categories and billing caveats instead of business outcomes (time saved, faster approval, organized site records). | Reframe headlines, CTAs, and Free/Pro copy around installer outcomes: one flow from CCTV sizing & quote to field handover, zero scattered WhatsApp/Excel. | **P1** |
| **2. Affordability Perception** | `Pro` shows ₪99/₪129 before VAT (`"חוסכים ₪30 בחודש · נעלו את מחיר ההשקה"`); `Business` ₪349; Free shows 0. | ₪349 and ₪99 sit abstractly without operational context; `"נעלו את מחיר ההשקה"` clashes with `"אין כאן תשלום"` during signup. | Show honest monthly price + calm daily contextual reference (`~₪3.30 ליום` for Pro, `~₪11.60 ליום` for Business team of 5) and replace lock-in hype with transparent launch pricing explanation. | **P1** |
| **3. Anchoring** | `InteractivePricingExperience` pre-selects `Free` (`plans[0]`); `SeatCalculator` defaults to `2` extra seats; `Pro` & `Business` carry competing highlight badges. | Anchoring starts at ₪0 (`Free`) instead of the complete core workflow (`Pro` or `Business`), weakening value reference while two plans fight for "recommended". | Clarify segment anchoring: anchor `Business` as the full team benchmark on `/pricing`, highlight **one** recommended tier per context (`Pro` for solo/small, `Business` for teams), and align `HomePricingTeaser` badges. | **P1** |
| **4. Power of Free** | Header says `"התחילו בחינם"`, Hero says `"התחילו עכשיו"`, Login says `"הצטרפו לפיילוט"`, Register wraps Free in legalistic caveat copy. | Inconsistent CTA labels dilute Free trust; Free feels like a "restricted demo" (`0` techs, `0` capabilities) rather than a real working tool. | Unify primary acquisition CTA (`"התחילו בחינם — בלי כרטיס אשראי"`); frame `Free` as a real solo workspace (up to 10 quotes/mo, 30 clients, fast CCTV sizing, branded handover). | **P0** |
| **5. Loss Aversion** | Landing `#problem` lists 3 generic pain cards; inside app, quota errors (`planQuotaMessage`) show plain red text with no link or continuity. | Users risk losing pre-signup CCTV sizing across verification tabs (`sessionStorage` bug) and hit abrupt dead-end errors when hitting 10 quotes or 30 clients. | Fix cross-tab draft preservation so visitors never lose calculator work; surface calm "remaining quota" warnings at 80–90% (`UsageThresholdBanner`) and ethical "don't lose momentum" upgrade paths instead of dead-end errors. | **P0** |
| **6. Rule of Three** | Pricing displays 4 vertical cards (`Free`, `Pro`, `Business`, `Enterprise`), Hero has 2 CTAs + 4 KPI tabs, PlatformExplorer has 7 tabs, Onboarding has 3 + 5 steps. | Cognitive overload at decision points (4 pricing cards + seat calculator + preview card + finder + comparison table on one screen; 7 onboarding steps). | Group self-serve pricing visually into **3 primary tiers (`Free / Pro / Business`) + 1 distinct horizontal `Enterprise` strip below**; streamline onboarding to **3 steps**; present **3 core outcomes** in Hero/First-Run checklist. | **P1** |
| **7. Perceived Value** | `#how` is text-only; `PlatformExplorer` uses tiny schematic cards; `OpsDashboard` shows `₪0` and `"הכול שקט"`; `Pro`/`Business` value boundaries are buried in boolean tables. | Real strengths (CPQ public quote link, interactive site dossier, PDF handover certificate, CCTV calculator) are invisible before signup and under-explained at upgrade moments. | Show real product screenshots in `#how` (reusing `/landing-v2/*.webp` or updated captures); surface concrete capability previews (e.g., "חלופות תמחור שמגדילות אישור הצעות") directly inside upgrade triggers. | **P1** |
| **8. Paradox of Choice** | `/pricing` renders 4 cards + SeatCalculator + selected preview card + 3-step PlanFinder + full feature table; `OnboardingForm` has 6 business types + 6 specialties + 4 team sizes + 5 solo steps. | Too many choices and parallel controls slow down both plan selection and workspace activation; `LoginForm` even shows SSP unit-code login toggle. | Progressive disclosure: 3 clean pricing cards + collapsible comparison (`already started with compareOpen` — keep collapsed), compact 3-step onboarding with smart defaults, clean login without SSP clutter for standard users. | **P1** |
| **9. Endowment Effect** | Onboarding asks `fullName` twice, `businessName` twice, forces `[השלימו כאן תנאי תשלום]` and CSV upload; Dashboard hides `WorkspaceSetup` and shows generic `0` cards. | Users feel like they are filling an administrative tax form rather than building *their* branded security workspace; no continuity from pre-signup CCTV calculation. | Capture business name + work model once, show live workspace badge (`"הסביבה של [שם העסק] מוכנה"`), auto-carry pre-signup `cctv_draft` into their first quote, and show a 3-milestone ownership checklist in Dashboard. | **P0** |

---

### 3.2 Deep-Dive Analysis of Each Principle

#### 1. Framing Effect
- **What it means:** People evaluate identical facts differently depending on whether they are framed as gains/outcomes, operational relief, or administrative chores.
- **How it applies to SITE SECURE:** Israeli security installers and low-voltage contractors do not wake up wanting "CRM + CPQ + RBAC + Tenancy." They want fewer evening hours spent formatting quotes in Word/Excel, fewer lost site photos in WhatsApp groups, and faster customer approvals.
- **Current Implementation Findings:**
  - `EnterpriseHome.tsx` Hero H1 `"ניהול העסק. ניהול העבודה.\nניהול הלקוחות."` is clean but category-generic.
  - `he.ts` lines 111–112 (`onboardingReadyBody`) & 2456–2460 (`billingAccessProcessActive`, `billingNoProviderNote`) frame the product in internal engineering/legal compliance language (`"הגישה לתוכנית ניתנה תהליכית — אין חיוב ואין ספק תשלום במערכת"`), making the user feel like a beta test subject rather than a business owner launching their operations hub.
- **Proposed Change:** Frame landing sections, onboarding completion, and billing notices around **business control, speed to quote, and documentation clarity**, while keeping the "no payment / free start" statement plain, reassuring, and human.
- **Exact Hebrew Example Copy:**
  - Hero: `"מהביקור באתר ועד הצעת המחיר והמסירה — כל העסק במקום אחד."`
  - Onboarding ready: `"הסביבה של [שם העסק] מוכנה לעבודה. אפשר להתחיל מההצעה הראשונה — ובחינם לגמרי."`
  - Billing status: `"אתם עובדים במסלול Free (ללא עלות וללא כרטיס אשראי)."`
- **UI Location:** `EnterpriseHome.tsx` Hero & `#problem`, `he.ts` (`onboardingReadyBody`, `billingAccessProcessActive`, `billingNoProviderNote`).
- **Expected User Benefit:** Faster comprehension of why SITE SECURE exists and higher confidence that the platform fits day-to-day field/office work.
- **Potential Risks:** Over-promising outcomes not delivered in Free (e.g., promising technician dispatch in generic hero without clarifying team tier). Mitigation: pair outcome framing with transparent module scope.
- **Implementation Complexity:** Low (copy + layout framing only).

#### 2. Affordability Perception
- **What it means:** The same real price feels more or less accessible based on context, unit comparison, transparency, and absence of surprise fees.
- **How it applies to SITE SECURE:** SMB security contractors compare software cost against a single service visit or one lost quote. Real prices (`Pro` ₪99 launch / ₪129 list; `Business` ₪349 for 5 users) are genuinely affordable for an active installer business, **if** framed accurately in business context.
- **Current Implementation Findings:**
  - `InteractivePricingExperience.tsx` and `HomePricingTeaser.tsx` show `"₪99 לחודש"` with `line-through` `"₪129"` and `"חוסכים ₪30 בחודש · נעלו את מחיר ההשקה"`, plus `"המחירים לא כוללים מע״מ."`
  - `"נעלו את מחיר ההשקה"` implies instant checkout lock-in, yet `/register` warns there is no checkout (`PAYMENT_PROCESSING_ENABLED = false`).
  - `SeatCalculator.tsx` adds extra seats (`₪49` for seats 1–2) starting at default `2`, showing `₪447` for Business + 2 seats right away even if the visitor has 1–5 people!
- **Proposed Change:**
  1. Default `SeatCalculator` extra seats to `0` so users see real base plan price (`₪99` / `₪349`) first and add seats intentionally.
  2. Add subtle, honest unit context beneath `Pro` and `Business` (e.g., `כ-₪3.30 ליום לעסק` on Pro; `כ-₪70 למשתמש בחודש לצוות של 5` on Business at ₪349/5).
  3. Replace `"נעלו את מחיר ההשקה"` with accurate, trustworthy framing (`"מחיר השקה זמין בהצטרפות — ללא התחייבות"`), unless/until admin locks a price (`locked_monthly_ils_before_vat`).
- **Exact Hebrew Example Copy:**
  - Pro sub-caption: `"₪99 לחודש (כ-₪3.30 ליום) · מחיר השקה במקום ₪129, לפני מע״מ"`
  - Business sub-caption: `"₪349 לחודש עד 5 משתמשים (₪69.80 למשתמש) · לפני מע״מ"`
- **UI Location:** `HomePricingTeaser.tsx`, `InteractivePricingExperience.tsx`, `SeatCalculator.tsx`.
- **Expected User Benefit:** Clear price-to-value math without inflated numbers from pre-filled extra seats or misleading urgency copy.
- **Potential Risks:** Per-day math must never hide the actual monthly invoice amount or VAT exclusion. Mitigation: monthly price stays primary `font-bold`, daily/per-seat math is secondary muted subtext, and `"לפני מע״מ"` remains explicit.
- **Implementation Complexity:** Low.

#### 3. Anchoring
- **What it means:** The first number or tier a user focuses on acts as the mental benchmark for evaluating every other option.
- **How it applies to SITE SECURE:** Right now, `InteractivePricingExperience` sets `selected` initially to `plans[0]` (`free`), anchoring visitors at ₪0 and making ₪99 or ₪349 feel like an "extra expense" rather than comparing `Pro` / `Business` against full operational capability.
- **Current Implementation Findings:**
  - `InteractivePricingExperience.tsx:31`: `const [selected, setSelected] = useState(plans[0]?.key ?? "free");`
  - Simultaneously, `Pro` displays `"מחיר השקה"` AND `Business` displays `"מתאים לצוותים"` (in `HomePricingTeaser.tsx` `"מומלץ לצוותים"`), creating two competing anchors on adjacent cards.
- **Proposed Change:**
  - Anchor the **comparison narrative** around the complete workflow (`Business` ₪349 for 5-person teams or `Pro` ₪99 for 1–2 person quoting workflows), defaulting interactive selection on `/pricing` to **`pro`** (most common self-serve upgrade path for solo/small installers) while keeping `Free` clearly reachable at zero friction.
  - Give **only one card** the visual primary-anchor border/highlight (`Pro` as `"הבחירה הנפוצה לעסקים צומחים"` OR let the user toggle "עובד לבד / עד 2" vs "צוות עם טכנאים" so the right single anchor highlights dynamically based on their real team!).
- **Exact Hebrew Example Copy:**
  - Segment filter toggle above pricing cards: `"איך אתם עובדים? [עצמאי / משרד קטן] | [צוות עם טכנאי שטח]"`
  - Single highlighted badge when Solo/Small selected → `Pro`: `"מומלץ לעבודה עצמאית וצמיחה"`
  - Single highlighted badge when Team selected → `Business`: `"מומלץ לחברות עם טכנאי שטח"`
- **UI Location:** `InteractivePricingExperience.tsx`, `HomePricingTeaser.tsx`.
- **Expected User Benefit:** Users immediately identify the tier built for their actual team size instead of decoding two highlighted cards at once.
- **Potential Risks:** Pre-selecting `pro` in interactive view must NOT hide `Free` or trick users into thinking signup requires payment. Mitigation: `/register` CTA on `Free` remains crystal clear (`"התחילו בחינם"`).
- **Implementation Complexity:** Low–Medium.

#### 4. Power of Free
- **What it means:** A genuine, zero-risk free tier removes financial hesitation and turns "considering software" into "trying it on a real quote today."
- **How it applies to SITE SECURE:** `Free` is real in `catalog.json` (₪0 forever for 1 user, 10 quotes/month, 30 clients, 1GB, CCTV calculator, customer/site/project basics, SITE SECURE branded handover). Yet the UI currently fractures this message.
- **Current Implementation Findings:**
  - Header (`MarketingHeader.tsx`): `"התחילו בחינם"`
  - Hero (`EnterpriseHome.tsx`): `"התחילו עכשיו"`
  - Login (`he.ts:65`): `"הצטרפו לפיילוט"`
  - Register (`register.tsx:154`): defensive notice explaining `"החשבון וסביבת העבודה נפתחים כברירת מחדל בחינם (Free)..."`
  - Free plan card (`HomePricingTeaser.tsx` / `public-pricing.ts`): lists technical quotas (`1 משתמשים`, `10 הצעות`, `30 לקוחות`, `1GB`) without framing what you can *accomplish* for free.
- **Proposed Change:**
  - Standardize **every** public acquisition CTA on `"התחילו בחינם"` with subtle reassurance `"בלי כרטיס אשראי · ₪0 לתמיד במסלול Free"`.
  - Rewrite `Free` card summary around what the user gets immediately: up to 10 professional quotes per month, 30 customers, built-in CCTV storage calculator, and clean handover certificates.
  - Eliminate `"הצטרפו לפיילוט"` from Login so users know registration is open, immediate, and free.
- **Exact Hebrew Example Copy:**
  - Primary CTA everywhere: `"התחילו בחינם"` (sub-caption: `"ללא כרטיס אשראי · סביבת עבודה מוכנה תוך דקה"`)
  - Free Plan card summary: `"להתחיל לעבוד מסודר — עד 10 הצעות מחיר בחודש, 30 לקוחות ומחשבון CCTV מובנה, ללא עלות."`
- **UI Location:** `EnterpriseHome.tsx`, `MarketingHeader.tsx`, `LoginForm.tsx`, `RegisterForm.tsx`, `public-pricing.ts` / `HomePricingTeaser.tsx`.
- **Expected User Benefit:** Eliminates ambiguity between "pilot", "free trial", and "free plan," raising Visitor → Signup trust.
- **Potential Risks:** Users assuming "Free" includes multi-technician dispatch (`field.technicians` requires `Business`). Mitigation: clearly label `"משתמש אחד · מתאים להתחלה ולעבודה עצמאית"` directly on the Free card.
- **Implementation Complexity:** Low.

#### 5. Loss Aversion
- **What it means:** Users are strongly motivated not to lose work they already created, progress they already made, or deals/follow-ups slipping through the cracks.
- **How it applies to SITE SECURE:** Two ethical applications: (a) preventing **operational leakage** in the user's business (unanswered quotes viewed by customers, overdue jobs, undocumented sites), and (b) preventing **momentum loss** in our own funnel (losing CCTV sizing inputs across email verification, losing onboarding progress, or hitting a dead-end quota wall mid-quote).
- **Current Implementation Findings:**
  - **Real Loss Bug:** `savePublicCctvDraft` writes to `sessionStorage` (`public-cctv-draft.ts`). When email verification opens `/login` in a new tab, `QuoteBuilder.tsx` loses the visitor's CCTV configuration!
  - **Abrupt Dead-End Errors:** When a Free workspace hits 10 quotes/month or 30 clients, `QuoteBuilder.tsx`, `customers/index.tsx`, `SiteDossier.tsx`, `FieldJob.tsx`, and `NewLeadSheet.tsx` display plain error text via `planQuotaMessage(err)` without using `planQuotaNotice(err).ctaHref` — leaving the user stranded mid-task.
  - **Missing Proactive Headroom Cue:** `UsageThresholdBanner.tsx` exists, and `DashboardCommandHero` already tracks `awaitingFollowup` (`"הצעות שנצפו ולא אושרו"`), which is ethical operational loss prevention once active.
- **Proposed Change:**
  1. Restore `cctv_draft` fallback from `localStorage` (`ss.signup-intent.v1`) or server `onboarding_draft` so calculator effort is never lost across verification tabs.
  2. Show soft remaining-quota awareness inside `/app/quotes` and `/app/customers` when at ≥80% usage (`"נותרו לכם 2 הצעות מחיר החודש במסלול Free"`), **not** as an alarm banner, just a quiet inline counter + `"לצפייה במסלולים"` link.
  3. Render `planQuotaNotice` CTA button on EVERY quota error surface (`QuoteBuilder`, `CustomerDirectory`, `SiteDossier`, `FieldJob`, `NewLeadSheet`) with direct prefilled opening of `BillingUpgradeDialog`.
- **Exact Hebrew Example Copy:**
  - Pre-signup calculator bridge: `"החישוב שלכם שמור — פתחו חשבון חינמי והפכו אותו להצעת מחיר תוך דקה."`
  - Soft 80% quota indicator: `"נוצלו 8 מתוך 10 הצעות מחיר החודש במסלול Free · לצפייה במסלול Pro ללא הגבלה"`
  - Quota reached (non-punitive, no fear): `"הגעתם למכסת 10 ההצעות החודשיות במסלול Free. כל ההצעות הקיימות נשמרות, וניתן לבקש מעבר למסלול Pro להמשך יצירה ללא הגבלה."`
- **UI Location:** `public-cctv-draft.ts`, `QuoteBuilder.tsx`, `routes/app/customers/index.tsx`, `SiteDossier.tsx`, `FieldJob.tsx`, `NewLeadSheet.tsx`, `UsageThresholdBanner.tsx`.
- **Expected User Benefit:** Zero lost user effort; smooth recovery rather than frustrating red dead-ends.
- **Potential Risks:** Nagging quota banners on every page feel spammy. Mitigation: show subtle quota meter only inside the relevant module header when usage ≥80% or at limit.
- **Implementation Complexity:** Low–Medium.

#### 6. Rule of Three
- **What it means:** People process and remember information faster when options, steps, and benefits are grouped in threes.
- **How it applies to SITE SECURE:** Currently, multiple surfaces present 4–7 competing elements at once (4 pricing cards + 5 extra pricing widgets, 6 `#how` steps, 7 onboarding steps across 2 phases, 5 mobile nav items).
- **Current Implementation Findings:**
  - Pricing (`HomePricingTeaser.tsx`, `InteractivePricingExperience.tsx`): **4** equal-width cards (`Free`, `Pro`, `Business`, `Enterprise`), plus `SeatCalculator`, selected-plan box, `PlanFinder`, and full feature comparison.
  - Onboarding (`OnboardingForm` + `OnboardingSoloSetup`): **2 + 5 = 7** total screens/steps.
  - Mobile bottom nav (`app-nav.ts`): **5** tabs.
- **Proposed Change:**
  1. **Pricing Grid:** Visually feature **3 self-serve tiers (`Free`, `Pro`, `Business`)** in a clean 3-column grid, and place **`Enterprise` as a dedicated horizontal executive banner beneath them** (`"מנהלים צוות גדול, כמה סניפים או צרכים מיוחדים? הכירו את Enterprise"`). This preserves all 4 real plans in `catalog.json` while giving the eye a textbook 3-option comparison!
  2. **Onboarding:** Consolidate into **3 clear, progressive steps**: (1) העסק והמיקוד שלכם, (2) התאמת סביבת העבודה, (3) בחירת נקודת התחלה (לקוח / הצעה / כניסה ישירה).
  3. **Landing Value Props & Dashboard First-Run:** Highlight **3 core outcomes** (איתור וניהול לקוחות ואתרים · הצעות מחיר ומפרטי CCTV · התקנה ומסירה מסודרת) and **3 activation milestones** on first dashboard.
- **Exact Hebrew Example Copy:**
  - Enterprise horizontal strip below 3 cards: `"מסלול Enterprise לארגונים וצוותים גדולים — משתמשים והקצאות מותאמות, הרשאות מתקדמות וליווי אישי · תיאום שיחה"`
  - Onboarding 3-step rail: `"01 פרטי העסק · 02 התאמת הסביבה · 03 צעד ראשון"`
- **UI Location:** `HomePricingTeaser.tsx`, `InteractivePricingExperience.tsx`, `OnboardingForm.tsx`, `OnboardingSoloSetup.tsx`, `EnterpriseHome.tsx`.
- **Expected User Benefit:** Rapid comprehension and lower choice fatigue on both desktop and `390px` mobile screens.
- **Potential Risks:** Visually separating `Enterprise` could hide it from larger buyers if placed too far down. Mitigation: keep the `Enterprise` horizontal strip directly anchored right beneath the 3 cards with clean contrast.
- **Implementation Complexity:** Low–Medium.

#### 7. Perceived Value
- **What it means:** Users judge software value by tangible polish, real product clarity, and concrete proof of capability — not vague adjectives.
- **How it applies to SITE SECURE:** SITE SECURE actually builds real CCTV configurations, branded public quote links (`quotes/$token`), digital handover certificates, and site equipment dossiers — yet the landing page hides actual product UI behind generic text steps and miniature mock blocks!
- **Current Implementation Findings:**
  - `HomeHowItWorks.tsx` has 6 text steps with zero visual proof. Meanwhile, real marketing screenshots (`/landing-v2/*.webp`) already exist in the project (`site-secure-marketing-he.ts`)!
  - `OpsDashboard.tsx` leaves `WorkspaceSetup.tsx` and `NextBestAction.tsx` unused and greets a new owner with `₪0` balance and `"הכול שקט כרגע"`.
  - On `Pro`/`Business` gated features (`QuoteShareDialog` WhatsApp button, `QuoteAlternativesBar`, `ServiceReminders`), users either don't see the capability at all (hidden) or hit an unexplained 409 error.
- **Proposed Change:**
  1. Pair `#how` steps with **real, annotated SITE SECURE UI captures** (quote builder, public customer approval link, site dossier, field checklist) clearly labeled where sample data appears.
  2. Surface **locked-feature previews with clear outcome labels** (e.g., inside `QuoteShareDialog` on `Free`, show a subtle disabled/upgrade-ready row: `"שליחה ישירה לוואטסאפ של הלקוח — זמין במסלול Pro"` instead of hiding it completely).
  3. In `/app/settings/billing`, explain **business impact** alongside quotas (`"חלופות תמחור בהצעה — הציעו ללקוח 2–3 אופציות מאותו קישור"` instead of just a boolean checkmark).
- **Exact Hebrew Example Copy:**
  - Locked WhatsApp share discovery row: `"שליחה מהירה בוואטסאפ ללקוח — זמינה במסלול Pro (₪99/חודש בהשקה) · לצפייה במסלולים"`
  - Locked Quote Alternatives banner: `"הציעו ללקוח 2–3 חלופות באותה הצעת מחיר והגדילו סיכויי אישור — זמין החל ממסלול Pro."`
- **UI Location:** `HomeHowItWorks.tsx`, `QuoteShareDialog.tsx`, `QuoteAlternativesBar.tsx`, `routes/app/settings/billing.tsx`.
- **Expected User Benefit:** Users understand *why* upgrading to `Pro` or `Business` makes them money and saves hours, rather than feeling gated by arbitrary locks.
- **Potential Risks:** Showing too many locked prompts clutters a Free workspace. Mitigation: only show contextual upgrade previews at natural discovery moments (when sharing a quote, adding alternatives, or inviting a technician), never as pop-up interruptions.
- **Implementation Complexity:** Medium.

#### 8. Paradox of Choice
- **What it means:** Offering too many simultaneous choices, filters, forms, or configuration knobs increases hesitation and abandonment.
- **How it applies to SITE SECURE:** Both `/pricing` and `/onboarding` ask users to parse too many widgets and fields before getting momentum.
- **Current Implementation Findings:**
  - `/pricing` (`InteractivePricingExperience.tsx`) stacks: 4 plan cards + `SeatCalculator` + `"מסלול נבחר"` summary box + 3-step `PlanFinder` + collapsible comparison table + FAQ.
  - `OnboardingSoloSetup.tsx` forces 5 sequential forms (`business_vat`, non-skippable `payment_terms`, CSV `catalog`, `first_customer`, `first_quote`) immediately after `OnboardingForm.tsx` already asked 4 questions (`fullName`, `workspaceName`, `businessType`, `specialties`, `teamSize`).
  - `LoginForm.tsx` adds `"כניסה עם קוד יחידה"` (SSP guard unit login) right in the default login form for installation business owners.
- **Proposed Change:**
  1. Make `/pricing` progressive: primary view = 3 self-serve tiers + segment toggle + Enterprise strip; put `SeatCalculator` and `PlanFinder` inside clean expandable/secondary drawers or below the primary fold so the first decision is effortless.
  2. Defer `VAT`, `payment_terms`, and `CSV catalog` out of initial onboarding into `/app/settings/company` and `/app/settings/quotes` (with sensible defaults: 18% VAT, clean default payment terms editable later inside the first quote!).
  3. Tuck SSP unit login behind a subtle secondary footer link (`"עובד יחידה / סיור? כניסה עם קוד יחידה"`) on `/login`.
- **Exact Hebrew Example Copy:**
  - Pricing secondary link: `"צריכים לחשב תוספת משתמשים או להתייעץ בבחירת מסלול? פתחו את המחשבון"`
  - Deferred settings hint inside first quote: `"ברירת המחדל של ההצעה מוגדרת (18% מע״מ, תוקף 14 יום) — אפשר לערוך תנאי תשלום כאן בכל רגע."`
- **UI Location:** `InteractivePricingExperience.tsx`, `OnboardingSoloSetup.tsx`, `LoginForm.tsx`.
- **Expected User Benefit:** Shorter time to signup and faster arrival at the first working quote.
- **Potential Risks:** Deferring `payment_terms` might mean first quote has generic terms if not pre-populated cleanly. Mitigation: seed workspace with a clean, bracket-free editable default (e.g., `"שוטף + 30 / בהתאם למוסכם בהצעה"`) rather than placeholder brackets `[השלימו כאן...]`.
- **Implementation Complexity:** Low–Medium.

#### 9. Endowment Effect
- **What it means:** People attach noticeably higher value to something once they feel ownership over it — when it carries their name, logo/color, existing customer, or real project work.
- **How it applies to SITE SECURE:** The moment a user sees *their* business name, *their* CCTV calculation already drafted in a real quote, and *their* first customer saved inside *their* workspace, switching away feels like abandoning their own office binder.
- **Current Implementation Findings:**
  - `OnboardingForm` captures `workspaceName`, `businessType`, `specialties`, `teamSize`, yet `OnboardingSoloSetup` re-asks `businessName` and never reflects brand color/identity (`CompanyBrandingPage` exists separately under `/app/settings/company`!).
  - `OpsDashboard` greets the user by personal first name (`"בוקר טוב, דני"`), **not** by workspace identity (`"הסביבה של [שם העסק]"`), and `WorkspaceSetup.tsx` isn't even rendered.
  - `cctv_draft` stored in `sessionStorage` fails if verification opens a new tab, breaking the strongest pre-signup endowment bridge SITE SECURE has!
- **Proposed Change:**
  1. During Onboarding Step 2 (`התאמת הסביבה`), show a **live miniature preview badge/document header** updating in real time with their Business Name + optional Accent Color + Business Type (`"הצעת מחיר #1001 · [שם העסק]"`).
  2. Fix cross-tab `cctv_draft` continuity (sync via `ss.signup-intent.v1` / server `onboarding_draft`) and greet them on the dashboard with: `"שמרנו את תכנון ה־CCTV שלכם (X מצלמות) — פתחו הצעת מחיר מוכנה בלחיצה"`.
  3. Wire `WorkspaceSetup.tsx` + `NextBestAction.tsx` into the first-run dashboard with workspace ownership phrasing (`"המרחב של [שם העסק] מוכן — 3 צעדים ראשונים להתנעה"`).
- **Exact Hebrew Example Copy:**
  - Live document preview during onboarding: `"כך תיראה כותרת ההצעה הראשונה של [שם העסק]"`
  - Post-calculator first-run dashboard card: `"חישוב המצלמות שהתחלתם מחכה כאן — לחצו להמיר אותו לטיוטת הצעת מחיר."`
- **UI Location:** `OnboardingForm.tsx` / unified onboarding view, `public-cctv-draft.ts`, `DashboardCommandHero.tsx`, `OpsDashboard.tsx`, `WorkspaceSetup.tsx`.
- **Expected User Benefit:** Immediate emotional and operational attachment within the first 2–3 minutes, transforming signup curiosity into real workspace creation.
- **Potential Risks:** Adding heavy brand customization (logo upload) during onboarding slows mobile users down. Mitigation: make logo upload optional/one-tap or deferred to `/app/settings/company`, while Business Name + Accent Color swatch happen effortlessly in 2 seconds.
- **Implementation Complexity:** Medium.

---

## 4. Landing Page Blueprint (Phase 3)

**Core Strategic Shift:** Move from *"listing modules and software nouns"* to *"showing how an Israeli security/CCTV integrator goes from site visit to signed quote, organized installation, and ongoing service — using only verified existing capabilities."*

| # | Section Name | Purpose | Principle(s) | Proposed Hebrew Headline | Supporting Copy | CTA | Visual Concept | Animation Recommendation | Mobile Behavior (`≤768px`) |
|---|---|---|---|---|---|---|---|---|---|
| **1** | **Hero** (`#hero`) | Immediate relevance + zero-risk entry in <5 seconds | Framing, Power of Free, Perceived Value | `מהביקור באתר ועד הצעת המחיר והמסירה — כל העסק במקום אחד.` | `מערכת תפעול בעברית למתקיני מצלמות, אזעקות, בקרת כניסה ומתח נמוך: לקוחות, מחשבון CCTV, הצעות מחיר עם אישור דיגיטלי ומעקב התקנות.` | Primary: `התחילו בחינם` (`/register`)<br>Secondary: `נסו את מחשבון ה־CCTV` (`#tools`)<br>Sub-note: `ללא כרטיס אשראי · מסלול Free מלא ליחיד` | Dark contrast header (`mkt-dark`) with clean interactive `DemoDashboard` showing real Israeli sample quote (`"דוגמה · מגדלי אלון"`) & quote approval status | Subtle count-up inside `DemoDashboard` KPIs (`prefers-reduced-motion` static fallback); zero floating particles | Headline `28–32px`, CTAs stacked full-width `min-h-12` (`48px`), `DemoDashboard` condensed to single summary card (no horizontal scroll) |
| **2** | **Problem Mirror** (`#problem`) | Validate daily operational pain without exaggeration | Loss Aversion, Framing | `עדיין מנהלים הצעות באקסל, תמונות בוואטסאפ ויומנים נפרדים?` | 3 crisp cards:<br>1. **הצעות שנעלמות אחרי השליחה** — בלי לדעת אם הלקוח פתח ואישר.<br>2. **תיעוד אתר מפוזר** — תמונות, רכיבים וכתובות IP תקועים בהודעות ישנות.<br>3. **סיום עבודה בלי מסמך מסירה מסודר** — קשה לחזור ללקוח אחרי שנה או לגייס קריאת שירות. | Subtle inline anchor: `ראו איך זה מתחבר בשטח ↓` (`#how`) | 3 clean icon-anchored light cards (already structured in `PROBLEMS`, tightened to outcome-first wording) | `mkt-reveal` gentle opacity/translate on scroll (8–12px max) | 1-column vertical stack, generous `16px` gap, `≥17px` body font |
| **3** | **Outcome Workflow** (`#how`) | Show real software proof across the actual lifecycle | Perceived Value, Rule of Three | `כך נראית עבודה מסודרת — ב-3 שלבים רציפים` | Group existing 6 steps into **3 outcome stages** (expandable to 6 detail pills):<br>1. **ביקור ותמחור מהיר** (מחשבון CCTV + הצעת מחיר + שליחה ואישור לקוח מקישור ציבורי)<br>2. **פרויקט והתקנה בשטח** (צ׳ק־ליסט, צילומים, חתימת לקוח ותעודת מסירה)<br>3. **תיק אתר ושירות מתמשך** (היסטוריית ציוד מותקן, אחריות וקריאות שירות) | `צפו בסיור המוצר המלא` (`/product`) | Replace text-only `HomeHowItWorks` right pane with **real annotated SITE SECURE UI screenshots** (`/landing-v2/*.webp` refreshed for Quote/Dossier/Field), labeled `"דוגמה מתוך המערכת"` | Smooth `180ms` crossfade when switching the 3 stage tabs | Accordion/tabbed pills stacked vertically; screenshot sits right below active pill at full container width |
| **4** | **Interactive CCTV Tool Bridge** (`#tools`) | Give immediate practical utility *before* asking for an email | Endowment Effect, Power of Free | `חשבו אחסון ודיסקים ל־CCTV — וקחו את המפרט להצעת מחיר` | `הזינו כמות מצלמות, רזולוציה וימי שמירה וקבלו חישוב נפח NVR/HDD מיידי. רוצים להפוך את זה להצעה ללקוח? התוצאה עוברת איתכם ישירות להרשמה.` | Primary: `הפכו את החישוב להצעת מחיר` (`/register?from=cctv`)<br>Secondary: `למחשבון המורחב` (`/tools/cctv-storage`) | Keep `LandingCctvHeroCalc` interactive; ensure `savePublicCctvDraft` syncs to both `sessionStorage` and `localStorage` (`ss.signup-intent.v1`) | Instant live number update (`tabular-nums`) without layout jump | Large `48px` numeric inputs/steppers; result card pinned cleanly right below controls |
| **5** | **Live Modules Explorer** (`#product-modules`) | Prove breadth without overwhelming with unbuilt features | Perceived Value, Paradox of Choice | `כל המודולים שכבר פעילים במערכת` | Keep `PlatformExplorer` (`liveOnly`), grouped cleanly: **מכירות והצעות** (לידים, לקוחות, הצעות מחיר), **ביצוע ושטח** (פרויקטים, התקנות, טכנאים), **אתר ושירות** (תיק אתר, קריאות שירות). Strictly omit unbuilt PayPlus/AI/Portal promises. | `התחילו בחינם עם הכלים האלה` (`/register`) | Active tab pills + schematic/screenshot preview + `"דוגמה"` badge | `150ms` tab transition | Horizontally scrollable snap pills OR compact 2x4 grid buttons (`min-h-12`) |
| **6** | **Who It's For** (`#solutions`) | Let solo installers and multi-tech companies see themselves | Framing, Anchoring | `בנוי לעצמאי בשטח — ומוכן לצמיחה לצוות` | Condense `SolutionsExplorer` to 3 clearest buyer realities (keeping 4th enterprise link clean):<br>• **מתקין עצמאי / עסק קטן (Free / Pro)**<br>• **חברת התקנות עם צוות שטח (Business)**<br>• **חברות וארגונים מרובי סניפים (Enterprise)** | Deep-link into `/pricing` pre-selecting the matching segment | Side-by-side "המצב היום" vs "עם SITE SECURE" summary | Crisp height-safe tab transition | Clean segmented pill selector + vertical card |
| **7** | **Pricing Preview** (`#pricing`) | Transparent cost & upgrade clarity before clicking Register | Rule of Three, Anchoring, Affordability | `תמחור ברור, בלי הפתעות ובלי התחייבות` | Show **Free (₪0)**, **Pro (₪99 בהשקה)**, **Business (₪349)** in 3 equal-height cards + horizontal **Enterprise** bar below. Explicit note: `"המחירים לפני מע״מ · ללא כרטיס אשראי במסלול Free"`. | Free: `התחילו בחינם`<br>Pro/Business: `התחילו בחינם ושדרגו מבפנים` (or `לבחירת המסלול`)<br>Enterprise: `דברו איתנו` | Clean 3-column layout with single highlighted card + Enterprise strip below | Subtle `hover:border-action` lift on desktop; zero pulsing animations | Vertical cards ordered `Pro` / `Free` / `Business` or clear `Free → Pro → Business` with sticky summary header |
| **8** | **Trust, Security & Honest Beta Support** (`#security` + `#faq`) | Neutralize Israeli B2B skepticism around cloud lock-in & data privacy | Framing, Loss Aversion | `המידע של הלקוחות והאתרים שלכם נשאר פרטי, מגובה ומבודד` | Reword `HomeSecurity` into concrete installer language (tenant isolation, role permissions so technicians don't see profit margins, encrypted storage) + honest 6-item `HOME_FAQ` including `"איך עובד המעבר ממסלול Free למסלול בתשלום?"`. | `למרכז האמון והפרטיות` (`/security`) | 4 clean cards (`mkt-dark`) + accordion FAQ | Standard `<details>` smooth expand | Single-column accordion with `48px` tap targets |
| **9** | **Final CTA & Human Contact** (`#cta`) | Capture both self-serve starters and high-touch teams | Power of Free, Paradox of Choice | `מוכנים לנהל את הצעת המחיר הבאה במקום אחד?` | Dual clear path:<br>• **התחילו לבד תוך דקה:** כפתור ראשי `"התחילו בחינם"` (בלי טלפון, בלי אשראי).<br>• **צריכים התאמה לצוות?** טופס מהיר `"דברו איתנו לתיאום הדגמה"` (`DemoRequestForm`). | Self-serve: `התחילו בחינם`<br>Demo: `בקשת הדגמה` | Split 2-column dark block: self-serve card on right (RTL start), short 3-field demo form on left | None required | Stacked cleanly above compact footer; floating `SupportPanel` FAB remains accessible with safe bottom padding |

---

## 5. Pricing Strategy & Blueprint (Phase 4)

### 5.1 Reconciling Prompt Expectation (3 Plans) vs Code Reality (`catalog.json` = 4 Plans)

Inspection of `packages/authz/catalog.json` and `apps/api/app/public_pricing.py` confirms **four active canonical plans**:
- `free` — ₪0/month (1 user, 10 quotes/month, 30 clients, 1GB)
- `pro` — ₪99/month active launch price (`pro_launch_active: true`, list ₪129/month) (2 users + tiered extra seats, unlimited quotes, 150 clients, 10GB, `quotes.alternatives`, `branding.custom_handover`, `comms.whatsapp`, `quotes.sales_tracking`)
- `business` — ₪349/month (5 users + tiered extra seats, unlimited quotes & clients, 50GB, all 10 capabilities including `field.technicians`, `field.dispatch`, `jobs.checklist`, `sites.dossier`, `service.reminders`, `quotes.profitability`)
- `enterprise` — Custom pricing (`monthly_ils_before_vat: null`, unlimited, SLA, dedicated support, accounting/AI/branches)

Additionally:
- **Annual billing does not exist** (`annual_bonus_months: 0`, deprecated in `packages/authz/src/public-pricing.ts`, explicitly stated in `ssPricingFaq`).
- **Online card checkout is not live** (`PAYMENT_PROCESSING_ENABLED = false` in `apps/web/src/lib/billing-honesty.ts`; PayPlus is planned in `Docs/billing/PAYPLUS_PLAN.md`).

**How to apply Rule of Three ethically without distorting `catalog.json`:**
Do **not** delete `Business` or merge `Pro` and `Business` in documentation when `catalog.json` enforces real, distinct capability gates (`Pro` lacks technician dispatch and site dossiers; `Business` includes 5 seats and full field ops). Instead:
1. Present **3 self-serve transparent tiers** (`Free`, `Pro`, `Business`) in the primary 3-column card grid.
2. Present **`Enterprise` as a distinct full-width horizontal tier bar** right underneath (`"ארגונים וצוותים מעל 15 משתמשים · Enterprise — הצעה מותאמת"`).
3. Flag for product owner sign-off (Section 16, Open Question #1): if the business strategy intentionally wants only 3 plans total (`Free`, `Pro`, `Enterprise`), that requires a deliberate `catalog.json` consolidation decision *outside* this UX audit.

### 5.2 Blueprint Across All Pricing Dimensions

- **Plan Card Hierarchy:**
  - Read order (RTL right-to-left): **`Free` (עצמאי בהתחלה)** → **`Pro` (מומלץ לעסקים בצמיחה — מודגש כרטיס מרכזי)** → **`Business` (צוותים ושטח)**, with **`Enterprise`** anchored directly below as a horizontal card.
- **Recommended Plan Highlighting (Fixing Current Dual-Badge Conflict):**
  - Currently `Pro` has `"מחיר השקה"` AND `Business` has `"מומלץ לצוותים"` / `"מתאים לצוותים"`.
  - **Recommended fix:** Add a segment switcher at the top of `/pricing` (`"איך העסק עובד?"`: `עובד לבד / משרד קטן` vs `צוות עם טכנאי שטח`). Default to `עובד לבד / משרד קטן` with **only `Pro` visually highlighted** (`"מומלץ לצמיחה"`); when the user clicks `צוות עם טכנאי שטח`, shift the highlight border cleanly to **`Business`** (`"כולל טכנאי שטח ותיקי אתר"`). On the landing teaser (`HomePricingTeaser`), keep **one** primary visual highlight (`Pro` as most accessible upgrade from Free) while clearly naming `Business` `"לצוותים וטכנאי שטח"`.
- **Price Presentation & Launch Pricing Honesty:**
  - Primary price in large tabular numerals (`₪0`, `₪99`, `₪349`), followed by `/ לחודש לפני מע״מ`.
  - On `Pro`, when `pro_launch_active` is true, keep `₪129` muted with strikethrough and `₪99` primary, with honest copy: `"מחיר השקה זמין כעת (במקום ₪129 במחירון המלא), לפני מע״מ"`. Remove `"נעלו את מחיר ההשקה"` until automated checkout or explicit lock workflow exists.
- **Per-Day & Per-Seat Affordability Framing:**
  - Never replace monthly price. Add quiet secondary framing beneath the price:
    - `Pro`: `"כ-₪3.30 ליום"`
    - `Business`: `"כ-₪70 למשתמש בחודש (ל-5 משתמשים)"`
- **Monthly / Yearly Billing Presentation:**
  - **Do NOT fabricate a monthly/yearly toggle** because `annual_bonus_months === 0` and annual billing was deliberately removed. Show a clear, positive reassurance line instead: `"חיוב חודשי שקוף — ללא התחייבות שנתית"`. When PayPlus (`Docs/billing/PAYPLUS_PLAN.md`) introduces real annual plans later, a clean toggle can be added cleanly.
- **Feature Comparison Table (`compareOpen`):**
  - Keep the full comparison collapsed behind `"השוואת יכולות מלאה"` (`already supported via compareOpen state in InteractivePricingExperience.tsx`). Group rows into 4 business outcomes rather than internal keys:
    1. **מכסה ושימוש** (משתמשים, הצעות בחודש, לקוחות, נפח אחסון)
    2. **מכירות והצעות מחיר** (חלופות תמחור, מעקב צפייה, מיתוג מסירה, שליחה בוואטסאפ)
    3. **שטח, התקנות ואחזקה** (טכנאי שטח, שיבוץ, צ׳ק־ליסט התקנה, תיק אתר, תזכורות שירות, רווחיות)
    4. **ניהול וליווי** (הרשאות מתקדמות, SLA)
- **Seat Calculator Default Fix:**
  - Change default `activeExtraSeats` in `SeatCalculator.tsx` from `2` to `0` so visitors first see exact catalog pricing (`₪99` / `₪349`), and calculate extra seats (`₪49 / ₪39 / ₪29 / ₪24`) only when they actually add seats above plan base (`2` or `5`).
- **CTA Wording & Upgrade UX:**
  - Public `Free`: `"התחילו בחינם"` → `/register?plan=free`
  - Public `Pro` / `Business`: `"התחילו בחינם ובקשו שדרוג"` or `"התחילו עם Pro (ללא תשלום מיידי)"` → `/register?plan=pro` (honestly clarifying inside register that workspace opens Free immediately and upgrade request is submitted without card charge during current beta/pre-PayPlus phase).
  - Public `Enterprise`: `"דברו איתנו"` → `/contact?topic=enterprise`
  - **In-App Upgrade UX (`BillingUpgradeDialog.tsx` + `plan-quota.ts`):**
    1. Persist `intended_plan_key` & `intended_extra_seats` on the workspace or profile onboarding metadata (instead of discarding on completion), and **prefill** `BillingUpgradeDialog` with `intended_plan_key`, `intended_extra_seats`, user's `full_name`, and `email`!
    2. Wire `planQuotaNotice(err)` CTA links into `QuoteBuilder`, `CustomerDirectory`, `SiteDossier`, `FieldJob`, and `NewLeadSheet`.
- **Mobile Pricing Layout (`≤768px` / `390px`):**
  - Single-column stacked cards (`16px` gap), `Pro` or user-filtered recommended tier first (or clear pill selector `Free | Pro | Business` jumping/filtering cleanly without horizontal swipe traps), `48px` CTAs, and accordion-style capability lists instead of wide multi-column tables on narrow screens.

### 5.3 Implementation Split: Now vs Dependent on Payment Gateway (`Docs/billing/PAYPLUS_PLAN.md`)

| Implement Now (Works with Current Manual Request + Admin Assignment) | Depends on PayPlus Integration (`Docs/billing/PAYPLUS_PLAN.md`) |
|---|---|
| Visual 3-card self-serve grid + horizontal `Enterprise` banner | Self-serve credit card checkout & instant plan activation |
| Single-anchor segment toggle (`עובד לבד` vs `צוות שטח`) + fix competing badges | Automated monthly/annual billing toggle & prorated invoices |
| `SeatCalculator` default `0` extra seats + honest daily/per-seat framing | Automated webhook-driven `extra_seats` billing adjustments |
| Prefilling `BillingUpgradeDialog` from `intended_plan_key` + user profile | Real-time `"נעילת מחיר השקה"` automated checkout guarantee |
| Contextual upgrade prompts in `QuoteShareDialog`, `QuoteAlternativesBar`, and quota errors | Automated dunning, grace-period countdowns, self-serve cancel/downgrade |

---

## 6. Registration & Conversion Flow (Phase 5)

### 6.1 End-to-End Journey & Verified Breakpoints

```
Landing (/) or CCTV Tool (/tools/cctv-storage)
  └─> Pricing (/pricing) or Hero CTA
        └─> Plan Selection (?plan=pro&seats=2)
              └─> Register (/register)
                    ├─[Enterprise]──> /contact?topic=enterprise
                    ├─[Session immediate]──> /onboarding
                    └─[Email verify needed]──> /verify-email (tab A)
                                                  └─[User clicks email link]──> /login?next=... (tab B)
                                                        └─> /onboarding (OnboardingForm -> Workspace Create -> OnboardingSoloSetup)
                                                              └─> AuthLaunchScreen -> /app -> /app/dashboard
                                                                    └─> First Customer -> First Quote / Project / Service Call
```

### 6.2 Every Failure, State-Loss, Duplication & Abandonment Point Identified

| Stage | Issue Found in Actual Code | Impact on User | Recommended Solution (No Code Change Now) |
|---|---|---|---|
| **Landing / CCTV → Register** | `savePublicCctvDraft` writes only to `sessionStorage` (`public-cctv-draft.ts`). `signup-intent.ts` reads it into `localStorage` (`ss.signup-intent.v1`), **but** `QuoteBuilder.tsx` & `SystemBuilderDrawer.tsx` ignore `localStorage` and read only `sessionStorage`. | When email verification opens `/login` in a new tab, the user's CCTV calculator input vanishes! | Make `peekPublicCctvDraft()` / `consumePublicCctvDraft()` fall back to `readSignupIntent()?.cctv_draft` (and optionally persist draft in `onboarding_draft`). |
| **Pricing → Register** | Selecting `Pro` or `Business` shows a heavy legal disclaimer (`register.tsx:154`) explaining Free fallback before manual request. | Feels like a bait-and-switch right at signup ("I clicked Pro, why is this telling me it's Free?"). | Reframe positively: `"בחרתם מסלול Pro — נפתח לכם סביבה בחינם עכשיו כדי שתתחילו מיד, ומיד אחר כך תוכלו לשלוח בקשת הפעלה ל־Pro ללא תשלום מראש."` |
| **Register → Verify Email** | When Supabase requires email verification (`!data.session`), `register.tsx` skips `api.patchMe({ full_name })`. | `profiles.full_name` stays blank in DB even though the user just typed `fullName`! | Read `user_metadata.full_name` on `/auth/me` or pre-populate `OnboardingForm` from Supabase `user_metadata.full_name` and skip Step 1 automatically when present. |
| **Verify Email (`verify-email.tsx`)** | `AuthLayout` receives no `steps` rail on `/verify-email`; if `?email=` param is missing (bookmark/refresh), user gets `"חזרו להרשמה"` dead-end instead of an email field. | User loses visual sense of progress and hits a dead-end if email param drops. | Keep step rail visible (`שלב 2: אימות דוא״ל`), add inline email field when `?email=` is absent so user can resend in place. |
| **Verify Email (Cross-Tab)** | Tab A (`VerifyEmailPanel`) polls `focus`/`visibilitychange` while Tab B (email link) lands on `/login`. Both navigate via `landingPathForSession`. | Mostly works, **except** Tab A still sits open or user sees two `AuthLaunchScreen` animations (`login.tsx` → `/onboarding` → `routes/app/route.tsx`). | Eliminate duplicate `AuthLaunchScreen` between `onboarding.tsx` and `routes/app/route.tsx` (run launch sequence at most once when entering `/app`). |
| **Invite Join (`/invite/$token`)** | If a user previously visited `/pricing` (storing `ss.signup-intent.v1`) and later clicks a teammate's `/invite/$token` link to `/register?next=/invite/...`, `register.tsx` still displays the paid-plan box (`planCopy`). | Invited technician/employee is confused by plan upgrade messaging while joining an existing company. | Suppress `signup-intent` banner and storage lookup whenever `next` starts with `/invite/`. |
| **Login (`LoginForm.tsx`)** | `loginDescription` mentions `"Workforce Intelligence"`; `"כניסה עם קוד יחידה"` toggle sits right on main login; `"הצטרפו לפיילוט"` CTA contradicts `"התחילו בחינם"`. | Confusion about product identity and whether registration is open or restricted beta. | Remove Workforce Intelligence mention from default login copy; rename secondary CTA to `"אין לכם חשבון? התחילו בחינם"`; move SSP unit login to a subtle bottom link. |
| **Onboarding → Dashboard** | `OnboardingSoloSetup.tsx` runs `clearSignupIntent()` on completion without keeping `intended_plan_key` accessible to `/app/dashboard` or `BillingUpgradeDialog.tsx`. | User who chose `Pro` or `Business` lands on `/app` as `Free` with zero continuity or prefilled upgrade path; `BillingUpgradeDialog` always defaults to `pro` and blank contact fields. | Persist `intended_plan_key` & `intended_extra_seats` into `workspace.onboarding_metadata` (server already has `onboarding_metadata`!) until acted on or dismissed; prefill `BillingUpgradeDialog` + show subtle first-run reminder banner on `/app/dashboard`. |

---

## 7. Onboarding & Endowment Effect Blueprint (Phase 6)

### 7.1 Audit of the 7 Candidate Steps (Mandatory vs Optional vs Skippable vs Deferred)

Currently `/onboarding` splits inconsistently between `OnboardingForm.tsx` (up to 4 fields) and `OnboardingSoloSetup.tsx` (5 sequential steps = **7+ screens/steps total**). Evaluating the 7 candidate dimensions:

| # | Dimension | Current Reality | Decision | Rationale |
|---|---|---|---|---|
| **1** | **Business Information** (`שם מלא` + `שם העסק` + `ח.פ/ע.מ/מע״מ`) | `fullName` asked twice (Register + Onboarding); `businessName` asked twice (`OnboardingForm` + `business_vat`); `payment_terms` forced non-skippable! | **Mandatory (Name only) / Defer VAT & Payment Terms** | Workspace creation only needs `workspaceName` (1 field). `fullName` should carry from registration `user_metadata`; VAT% (default `18`), company legal ID, and `payment_terms` belong in Settings or inside the first quote! |
| **2** | **Business Type / Specialty** (`סוג עסק` + `תחומי התמחות`) | Required `businessType` (6 radios) + optional `specialties` (6 chips). | **Mandatory (1 tap) + Optional Chips** | Low-friction 1-tap segmentation (`מתקין מצלמות / מתח נמוך / חברת אבטחה / אחר`) builds instant personalization and shapes recommended modules/templates without delaying launch. |
| **3** | **Team Size** (`גודל צוות`) | Optional 4 chips in `OnboardingForm`. | **Optional (1 tap)** | Takes 1 second on the same step as Business Type; helps tailor dashboard emphasis (solo quoting vs technician dispatch) and ethically surfaces `Pro` vs `Business` fit later. |
| **4** | **Working Model** (`דגש עבודה עיקרי`) | **Not currently captured** (though `SolutionsExplorer` segments by it). | **Optional / Combined with Step 1 (1 tap)** | Asking *"מה הדבר הראשון שחשוב לכם לסדר?"* (`הצעות מחיר מהירות` / `תיעוד אתרים ועבודות שטח` / `ניהול לקוחות וקריאות שירות`) creates immediate relevance on the first dashboard. |
| **5** | **Workspace Personalization** (`מיתוג בסיסי: צבע / תצוגת הצעה`) | Buried in `/app/settings/company` (logo upload + hex inputs). | **Skippable / Lightweight Live Preview in Step 2** | Instead of complex hex codes or CSV upload, let the user pick 1 of 4 brand swatch presets beside a **live preview of their first Quote header (`[שם העסק]`)** — peak Endowment Effect in 3 seconds! (Logo upload stays optional/deferred to Company Settings.) |
| **6** | **First Customer** (`לקוח ראשון`) | Step 4 of `OnboardingSoloSetup` (full form or skip). | **Skippable / Moved to Step 3 Choice or First Dashboard** | Many new users want to explore or test a quick quote first. Allowing a 1-field quick customer OR skipping straight to Dashboard prevents drop-off while keeping `"צרו לקוח ראשון"` #1 in Dashboard setup. |
| **7** | **First Job / Quote / Project** (`הצעה / עבודה ראשונה`) | Step 5 creates a blank empty quote and exits; `CSV catalog` sits right before it as Step 3! | **Move CSV to Deferred; Make First Action a Choice in Step 3 / Dashboard** | Deferring CSV catalog upload (`"העלו קטלוג כשנוח לכם"` inside `/app/catalog`) removes a massive mobile blocker. If `cctv_draft` exists from the marketing calculator, pre-offer `"פתיחת הצעת ה־CCTV שלכם"` as the #1 launch action! |

### 7.2 Proposed 3-Step Progressive Onboarding Flow (Saved Continuously via `onboarding_draft`)

- **Rule:** Maximum 3 concise steps on a unified step rail (`01 העסק שלכם` → `02 המרחב שלכם` → `03 הצעד הראשון`). Every step auto-saves to `profiles.onboarding_draft` so closing the tab never loses progress.

#### Step 1 — העסק וצורת העבודה (~20 seconds)
- **Fields:**
  - `שם העסק` (mandatory — single time!)
  - `תחום עיקרי` (mandatory 1-tap cards: מתקין מערכות אבטחה / מתח נמוך ורשתות / חברת אבטחה ומיגון / חשמלאי / אינטגרטור)
  - `גודל צוות` (optional single-row pills: `רק אני` · `2–5` · `6–15` · `15+`)
  - *(Note: `fullName` prefilled silently from `user_metadata` and only shown if missing)*
- **Exact Hebrew Copy:**
  - Kicker: `שלב 1 מתוך 3 · היכרות קצרה`
  - Headline: `איך נקרא העסק שלכם?`
  - Subcopy: `זה כל מה שנדרש כדי לפתוח סביבת עבודה פרטית ומסודרת.`
  - Primary CTA: `שמירה והמשך`

#### Step 2 — התאמה והבעלות על הסביבה (~15 seconds, Skippable defaults)
- **Fields / Controls:**
  - **Quick Goal (1-tap, optional):** `"מאיפה הכי דחוף לכם להתחיל?"` → `הצעות מחיר מהירות` / `סדר בלקוחות ואתרים` / `ניהול התקנות ושירות`
  - **Brand Accent Swatch (4 clean presets, pre-selected `#1c4e80`):** updates a **Live Quote Preview Card** right beside/above showing `[שם העסק] · הצעת מחיר לדוגמה · מע״מ 18%`.
  - *(No VAT input, no `[השלימו תנאי תשלום]`, no CSV upload blocking progress!)*
- **Exact Hebrew Copy:**
  - Kicker: `שלב 2 מתוך 3 · התאמת המרחב`
  - Headline: `המרחב של [שם העסק] כבר מקבל צורה`
  - Subcopy: `בחרו צבע מוביל למסמכים ומיקוד התחלתי — את הלוגו ותנאי התשלום אפשר לעדכן בכל רגע מההגדרות.`
  - Primary CTA: `פתיחת סביבת העבודה`

#### Step 3 — התחלה חכמה / כניסה לעבודה (~10 seconds, Instant Launch)
- Runs workspace creation (`POST /workspaces` idempotently), plays crisp `success` confirmation (`LottieAnimation name="success"` — already registered in `lottie-registry.ts`, currently missing from onboarding!), and offers **3 clean starting doors** (no forced form):
  1. **If `cctv_draft` exists:** Highlighted primary card: `"המשיכו את חישוב המצלמות שלכם להצעת מחיר"` (`X מצלמות · Y ימי שמירה`).
  2. **Otherwise primary:** `"יצירת הצעת מחיר ראשונה"` (with optional inline 1-line customer name so they don't leave empty-handed) OR `"הוספת לקוח ראשון"`.
  3. **Always visible secondary link:** `"כניסה ישר ללוח הבקרה של [שם העסק]"` (`skip`).
- **Exact Hebrew Copy:**
  - Headline: `סביבת העבודה של [שם העסק] מוכנה`
  - Subcopy (Free): `התחלתם במסלול Free — כולל עד 10 הצעות מחיר בחודש, 30 לקוחות ומחשבון CCTV מובנה.`
  - Subcopy (if `intended_plan_key` was `pro` or `business`): `הסביבה פתוחה בחינם עכשיו, והבחירה במסלול [Pro/Business] שמורה לכם לשליחת בקשה מההגדרות.`

---

## 8. First-Time Dashboard Blueprint (Phase 7)

### 8.1 Diagnosing the Current First-Run Problem
Right now, `OpsDashboard.tsx` shows a new user:
- `"הכול שקט כרגע"`, `0` open quotes, `₪0` pipeline, `0` overdue jobs
- Empty `ActiveWork` (`"אין עבודות פעילות להיום"`)
- Empty technician dispatch (`"אין היום עבודות משובצות לטכנאים · כל העבודות הפתוחות משובצות"` — misleading when there are zero jobs!)
- Small compact `ActivationCard` strip (`33%`), while richer existing components (`WorkspaceSetup.tsx` and `NextBestAction.tsx`) sit unused!

### 8.2 Progressive First-Run Architecture (Adapts & Retires Automatically)

Define an explicit state derived from existing data (`hasCustomer`, `hasQuote`, `hasSiteOrProject`, `onboarding_metadata.working_model`):
- **Phase A — New Workspace (`!hasCustomer || !hasQuote`):** Show **First-Run Guided Workspace** *instead of* `₪0` commercial metrics and empty technician dispatch cards.
- **Phase B — Early Active (`hasCustomer && hasQuote && totalQuotes < 3 && totalJobs === 0`):** Show real live KPIs/balance (`₪X` open quote!) alongside a slim, collapsible 1-line remaining milestone strip (`"הפכו הצעה לפרויקט או הוסיפו תיק אתר"`).
- **Phase C — Operational Steady State (`hasQuote && (totalQuotes >= 3 || totalJobs > 0 || setupDismissed)`):** **Retire all onboarding/setup cards completely** so returning operators never see stale checklist banners.

### 8.3 Component-by-Component First-Time Dashboard Specification

1. **Welcome & Workspace Identity Header (replaces `"הכול שקט כרגע"` + `₪0` balance during Phase A):**
   - Greeting: `"ברוכים הבאים, [שם פרטי] · המרחב של [שם העסק]"`
   - Plan & Identity Pill: `"סוג פעילות: [מתקין מערכות אבטחה] · מסלול Free (פעיל)"` (or if `intended_plan_key` = `pro`/`business`: subtle pill `"בחרתם לנסות את Pro — להגשת בקשת שדרוג →"`).
2. **Pre-Signup Continuity Card (Conditional — only if `cctv_draft` exists):**
   - Positioned at top: `"מפרט ה־CCTV שיצרתם שמור כאן ([N] מצלמות · [D] ימים) — לחצו לפתיחת הצעת מחיר עם הציוד המחושב"`.
3. **Interactive Progress Checklist (Activate & Enhance Existing `WorkspaceSetup.tsx`):**
   - Render 4 concrete milestones with live progress bar (`1 מתוך 4 הושלמו`):
     1. `סביבת העבודה של [שם העסק] נפתחה` (Done automatically — positive starting momentum!)
     2. `הוספת לקוח ראשון` (CTA: `"הוספת לקוח"` — opens streamlined drawer/form)
     3. `יצירת הצעת מחיר ראשונה` (CTA: `"פתיחת בונה ההצעות"` — pre-suggests CCTV wizard or quick lines)
     4. `השלמת לוגו ופרטי מסמך (אופציונלי)` (CTA: `"למיתוג העסק"` → `/app/settings/company`)
   - Auto-retires cleanly once customer + quote exist (or user clicks `"הסתר הדרכת הקמה"`).
4. **Single Primary Action Hero (Activate Existing `NextBestAction.tsx`):**
   - Surface the single clearest next step based on `working_model` chosen in Step 2 (e.g., if `sales`/`quotes` → `"צרו הצעת מחיר ראשונה עם קישור אישור ללקוח"`, if `service` → `"תעדו לקוח ואתר ראשון לקריאות שירות"`).
5. **Contextual Quick Actions (`DashboardQuickActions`):**
   - Keep max 4 visible primary chips on mobile (`הצעת מחיר`, `לקוח חדש`, `אתר חדש`, `קריאת שירות` — hiding secondary `ליד`/`משימה` inside `"עוד"`), ensuring zero `404`/permission confusion if user is a Viewer.
6. **Purposeful Empty States Across Modules (Replacing Generic Zero Messages):**
   - Do **not** render `"כל העבודות הפתוחות משובצות"` or `"הכול שקט כרגע"` when zero records exist.
   - Instead, each module empty state explains **what it unlocks + 1 action**:
     - **Quotes Empty:** `"כאן יופיעו הצעות המחיר שלכם, עם מעקב פתיחה של הלקוח ואישור בלחיצה. צרו את ההצעה הראשונה — זה לוקח כדקה."` + `[יצירת הצעת מחיר]`
     - **Customers Empty:** `"תיק לקוח מרכז אתרים, הצעות, פרויקטים וקריאות שירות במקום אחד. הוסיפו לקוח ראשון או תייבאו בהמשך."` + `[לקוח חדש]`
     - **Sites Empty:** `"תיק אתר שומר ציוד מותקן, כתובות IP, צילומים והיסטוריית טיפול — כדי שהצוות לא יחפש בוואטסאפ."` + `[פתיחת תיק אתר]` (or Pro/Business note if `sites.dossier` gated!)
     - **Service Calls Empty:** `"קריאות שירות מציגות תקלות פתוחות, דחיפות ושיוך ללקוח ולאתר. פתחו קריאה ראשונה או הפעילו מתיק לקוח."` + `[קריאת שירות חדשה]`
     - **Projects / Jobs Empty:** `"פרויקטים נפתחים אוטומטית מהצעת מחיר שאושרה — או ידנית לעבודות קיימות בשטח."` + `[פתיחת פרויקט]`
7. **Calm Feature Discovery & Ethical Upgrade Messaging:**
   - Show a compact `"יכולות מתקדמות לכשיוצאים לדרך"` card *below* the checklist only when relevant (e.g., if user picked `teamSize >= 2` during onboarding while on `Free`): `"כשתרצו לשבץ טכנאים בשטח ולנהל תיקי אתר מלאים — מסלול Business מוסיף 5 משתמשים וצ׳ק־ליסט עבודה"`. Never block first-run actions with upgrade popups!

---

## 9. UX Copy Recommendations (Phase 8)

Every `CURRENT` quote below was verified verbatim in `apps/web/src/i18n/he.ts`, `marketing-content.ts`, `HomePricingTeaser.tsx`, and `InteractivePricingExperience.tsx`.

### 9.1 Untranslated English & Mixed-Language Leaks in Hebrew UI

1. **Auth Create Account Kicker (`apps/web/src/i18n/he.ts:91`)**
   - **CURRENT:** `CREATE YOUR ACCOUNT`
   - **RECOMMENDED:** `פתיחת חשבון`
   - **REASON:** English uppercase SaaS boilerplate breaks RTL visual unity and feels unfinished to Hebrew-speaking business owners.

2. **Email Verification Kicker (`apps/web/src/i18n/he.ts:92`)**
   - **CURRENT:** `EMAIL VERIFICATION`
   - **RECOMMENDED:** `אימות כתובת דוא״ל`
   - **REASON:** Removes cold English technical header at a sensitive drop-off step.

3. **Access Granted Status (`apps/web/src/i18n/he.ts:69`)**
   - **CURRENT:** `ACCESS GRANTED`
   - **RECOMMENDED:** `התחברתם בהצלחה`
   - **REASON:** Sounds like sci-fi/cyber jargon rather than a trustworthy B2B operations tool.

4. **Password Strength Labels (`apps/web/src/i18n/he.ts:74-77`)**
   - **CURRENT:** `Weak` / `Fair` / `Strong` / `Excellent`
   - **RECOMMENDED:** `חלשה` / `בינונית` / `טובה` / `חזקה מאוד`
   - **REASON:** Inline validation feedback during registration must be 100% readable in Hebrew.

5. **Dashboard & Operations Kickers (`apps/web/src/i18n/he.ts:169, 172, 4019, 4041, 4073-4081`)**
   - **CURRENT:** `TODAY`, `SITE OPERATIONS`, `USAGE`, `EXPERIENCE`, `SECURITY`, `Operational`, `Enforced`, `Authentication`, `Authorization / RBAC`, `Tenant Isolation`, `API Security`
   - **RECOMMENDED:** `היום בשטח`, `תפעול אתרים`, `שימוש ומכסות`, `התקדמות`, `אבטחת מידע`, `פעיל`, `נאכף`, `אימות זהות`, `הרשאות ותפקידים`, `בידוד סביבות לקוח`, `אבטחת ממשק (API)`
   - **REASON:** Eliminates developer jargon and keeps the entire workspace crisp, authoritative Hebrew.

6. **Auth Visual Product Flow Keys (`apps/web/src/components/auth/AuthProductFlow.tsx`)**
   - **CURRENT:** `LEAD` / `SITE` / `PROJECT` / `SYSTEM` / `SERVICE`
   - **RECOMMENDED:** `פנייה` / `אתר` / `פרויקט` / `מערכת` / `שירות`
   - **REASON:** Visitors comparing tools on mobile shouldn't have to decode mixed English labels inside a Hebrew RTL sidebar.

### 9.2 Confusing Product Identity, Internal Jargon & Dissonance

7. **Login Screen Description (`apps/web/src/i18n/he.ts:63`)**
   - **CURRENT:** `כניסה למערכת לניהול מערכות אבטחה ושירות. משמרות וכוח אדם מנוהלים ב־Workforce Intelligence.`
   - **RECOMMENDED:** `כניסה לסביבת העבודה של SITE SECURE — ניהול לקוחות, הצעות מחיר, התקנות וקריאות שירות.`
   - **REASON:** Mentioning an unrelated separate product (`Workforce Intelligence`) right on the primary login card confuses installers and dilutes brand focus.

8. **Login Secondary Registration CTA (`apps/web/src/i18n/he.ts:65`)**
   - **CURRENT:** `הצטרפו לפיילוט`
   - **RECOMMENDED:** `פתיחת חשבון חינם`
   - **REASON:** Aligns with header `"התחילו בחינם"` and removes the impression that signup requires special beta approval.

9. **Onboarding Ready Description (`apps/web/src/i18n/he.ts:111-112`)**
   - **CURRENT:** `עכשיו אפשר להתחיל לנהל את העבודה שלכם ממקום אחד. הגישה לתוכנית ניתנה תהליכית — אין חיוב ואין ספק תשלום במערכת.`
   - **RECOMMENDED:** `סביבת העבודה שלכם פתוחה ופעילה במסלול Free, ללא חיוב וללא כרטיס אשראי. אפשר להתחיל מהצעת מחיר או מהוספת לקוח ראשון.`
   - **REASON:** Translates `"תהליכית"` / `"ספק תשלום"` internal architecture phrasing into reassuring user-facing value.

10. **Billing Process Status & Provider Note (`apps/web/src/i18n/he.ts:2456, 2458-2459, 4018`)**
    - **CURRENT:** `פעיל תהליכית · לא מחויב` / `אין ספק תשלום במערכת. סטטוס active בשרת משמעו גישה שניתנה בתהליך, לא תשלום שבוצע.` / `מכסות לפי תוכנית הגישה של הסביבה — פעיל תהליכית, לא מנוי בתשלום.`
    - **RECOMMENDED:** `מסלול פעיל · ללא חיוב אוטומטי` / `הסביבה פועלת במסלול שנבחר ללא חיוב בכרטיס אשראי. לשינוי חבילה או הוספת משתמשים ניתן לשלוח בקשה כאן וצוות התמיכה יעדכן את הסביבה.` / `מעקב ניצול לפי מסלול העבודה הנוכחי של הסביבה.`
    - **REASON:** Exposing `"סטטוס active בשרת"` sounds like debugging text rather than a polished SaaS billing center, while still remaining 100% honest that no automated payment occurs.

11. **Home Ready Placeholder Text (`apps/web/src/i18n/he.ts:151-152`)**
    - **CURRENT:** `סביבת העבודה פעילה` / `מודולי הניהול יתווספו בשלב הבא. אין כאן לוח בקרה זמני.`
    - **RECOMMENDED:** `סביבת העבודה פעילה ומוכנה לעבודה — בחרו פעולה מהירה או פתחו את לוח הבקרה.`
    - **REASON:** Avoids telling users `"מודולי הניהול יתווספו בשלב הבא"` when modules are already live!

### 9.3 Friction, Empty States & Pricing Conversion Copy

12. **Launch Price Action Framing (`HomePricingTeaser.tsx`, `InteractivePricingExperience.tsx`)**
    - **CURRENT:** `חוסכים ₪30 בחודש · נעלו את מחיר ההשקה`
    - **RECOMMENDED:** `מחיר השקה: ₪99 לחודש במקום ₪129 (חיסכון של ₪30 בחודש)`
    - **REASON:** Honest, transparent, avoids implying instant card lock-in before checkout exists (`PAYMENT_PROCESSING_ENABLED = false`).

13. **Paid Plan Intent Notice on Register (`apps/web/src/routes/register.tsx:154`)**
    - **CURRENT:** `בחרתם מסלול Pro. החשבון וסביבת העבודה נפתחים כברירת מחדל בחינם (Free); לאחר ההקמה ניתן להגיש בקשת מעבר מסלול מההגדרות — ונציג יחזור אליכם להשלמת ההצטרפות.`
    - **RECOMMENDED:** `בחרתם להתחיל עם Pro. נפתח לכם כעת סביבה בחינם תוך דקה, ונשמור את הבחירה ב־Pro כדי שתוכלו להפעיל אותה בקליק מההגדרות כשתרצו.`
    - **REASON:** Keeps 100% transparency while framing Free opening as a fast benefit rather than an administrative caveat.

14. **Onboarding Payment Terms Default (`apps/web/src/components/OnboardingSoloSetup.tsx`)**
    - **CURRENT:** `"[השלימו כאן את תנאי התשלום שלכם]"` (blocks continuing until manually edited)
    - **RECOMMENDED:** Defer mandatory edit; pre-seed workspace default with `"תנאי תשלום: שוטף + 30 / בהתאם למוסכם בהצעה (ניתן לעריכה בכל הצעה)"`
    - **REASON:** Eliminates an unnecessary legal writing chore during first-minute onboarding.

15. **First-Time Dashboard Quiet / Dispatch Copy (`apps/web/src/i18n/he.ts:182-183` & `OpsDashboard.tsx`)**
    - **CURRENT:** `הכול שקט כרגע` / `אין כרגע פריטים שדורשים טיפול` + `אין היום עבודות משובצות לטכנאים · כל העבודות הפתוחות משובצות`
    - **RECOMMENDED:** When zero quotes/customers exist, replace with: `הסביבה מוכנה להתנעה — 3 צעדים ראשונים והעסק בתנועה` (and hide technician dispatch empty box until at least 1 job or technician exists). Keep `"הכול שקט כרגע"` strictly for active workspaces that actually resolved all open items!
    - **REASON:** Prevents nonsensical reassurance (`"כל העבודות הפתוחות משובצות"`) on a completely blank workspace.

---

## 10. UI & Visual Hierarchy Recommendations (Phase 9)

1. **Visual Hierarchy & Contrast:**
   - Preserve SITE SECURE's clean enterprise visual DNA (`#f7f9fb` surface, `#ffffff` elevated cards, `#1c4e80` / `#1d4ed8` primary actions, sharp `tabular-nums` for `₪` and counters).
   - Establish a single focal action per screen: on first-time dashboard, visually elevate the `WorkspaceSetup` + `NextBestAction` zone over zeroed metric widgets; on `/pricing`, elevate the single active recommended plan card.
2. **Cards & Density:**
   - Replace the narrow `max-w-[420px]` card bottleneck during Onboarding Step 2 (`live quote preview`) with a responsive two-column container on desktop (`form` + `live preview` side-by-side, `max-w-[760px]`) collapsing cleanly to a stacked card on mobile (`≤768px`).
3. **Typography (`apps/web/src/styles.css` vs `docs/design/mobile-guidelines.md`):**
   - **Critical Fix:** Update `/app` mobile root/body & form inputs at `@media (max-width: 768px)` from `14px` to **`≥17px`** (`1.0625rem`, matching `.mkt-root` in `marketing-enterprise.css`) while keeping compact tabular badges readable (`13–14px` minimum for secondary metadata only). Prevents automatic Safari/iOS zoom on input focus and makes field technician screens effortless to read outdoors.
4. **Buttons & Touch Targets (`docs/design/mobile-guidelines.md`):**
   - Enforce `min-height: 48px` on all primary/secondary buttons, select pills, and accordion triggers on mobile (`≤768px`), including `OnboardingForm` specialty chips, `HomePricingTeaser` buttons, and `SupportPanel` controls.
5. **Navigation & Mobile Bottom Bar (`apps/web/src/lib/app-nav.ts`):**
   - **Critical Fix:** `bottomNav()` currently slices to **5** tabs (`בית · לקוחות · עבודה · משימות · עוד`). Reduce to **4 tabs** (`בית · לקוחות · הצעות/עבודה · עוד`) strictly complying with `docs/design/mobile-guidelines.md` ("ניווט תחתון קבוע — עד 4 לשוניות"). Put `משימות`, `לידים`, `דוחות`, and `הגדרות` inside the `"עוד"` mobile drawer.
6. **Bottom Sheets for Mobile Dialogs:**
   - Ensure `BillingUpgradeDialog.tsx`, `QuoteShareDialog.tsx`, and quick-create modals render as anchored bottom sheets (`rounded-t-2xl`, drag/close handle, sticky footer CTA, `max-h-[90dvh]`) below `768px` instead of cramped centered dialogs.
7. **Animation Discipline (`prefers-reduced-motion` compliant):**
   - Remove the double `AuthLaunchScreen` delay (`login.tsx` / `onboarding.tsx` → `routes/app/route.tsx`) so authenticated entry feels crisp and immediate rather than artificially padded.
   - Actually wire the existing `success` Lottie (`lottie-registry.ts`, 64–72px, single play, non-blocking) on Workspace Creation completion in Onboarding Step 3 so the documented Lottie usage matches reality.
   - Keep `DemoDashboard` counter transitions and `.mkt-reveal` subtle (`≤220ms`, `ease-out`, zero bounce/autoplay distraction).
8. **Upgrade Prompts & Quota Discovery:**
   - Replace silent omissions (e.g., hidden WhatsApp button in `QuoteShareDialog.tsx`) and passive click-to-fail 409 buttons (`QuoteAlternativesBar.tsx`) with subtle, respectful `"PRO"` / `"BUSINESS"` capability tags + one-click preview explanation opening prefilled `BillingUpgradeDialog`.
   - Keep `UsageThresholdBanner` calm (`border-border bg-surface` at 80–99%, soft warning tint only at 100% — never flashing red banners).
9. **Progress Indicators:**
   - Unify `AuthStepRail` across `/register` → `/verify-email` → `/onboarding` Step 1–3 so the user experiences a single continuous 3-step or 4-step journey rather than step counters resetting to `1` halfway through!

---

## 11. Ethical Conversion Optimization (Phase 10)

All conversion mechanisms follow strict anti-dark-pattern standards: **no fake timers, no invented discounts, no hidden billing, no manipulative guilt copy, and no invasive fingerprinting/tracking.**

| Proposed Improvement | Target User Behavior | Why It Works (Ethically) | Measurement Signal | Privacy-Safe Measurement Method |
|---|---|---|---|---|
| **Cross-tab `cctv_draft` preservation** | Users from `/tools/cctv-storage` completing their first quote post-signup | Preserves real work the user already invested time in (Endowment + Loss Aversion) | `% of CCTV-originated signups who create a quote with system lines within 24h` | First-party `marketing-analytics.ts` event (`cctv_signup_bridge`) + quote metadata flag (`created_from_cctv_draft`) |
| **Unified 3-Step Onboarding (defer VAT/terms/CSV)** | Finishing workspace setup without dropping at Step 4/5 | Eliminates administrative overload & duplicate fields (Paradox of Choice) | `Onboarding completion rate` & `Median onboarding duration` | Server timestamps (`profiles.created_at` → `workspaces.onboarding_completed_at`) |
| **Live Quote Header Preview in Onboarding Step 2** | Personalizing workspace & feeling ownership | Visualizes *their* business identity immediately (Endowment Effect) | `% of users clicking first action from Step 3 or Dashboard within 10 min` | First-party milestone timestamp (`first_customer_at`, `first_quote_at`) |
| **3-Card Pricing + Segment Anchor Toggle + Calculator default `0`** | Selecting the right self-serve plan (`Free` vs `Pro` vs `Business`) without sticker shock | Reduces decision paralysis & avoids inflated default seat pricing (Rule of Three + Anchoring) | `Pricing → Register CTR` & `intended_plan_key distribution (Free/Pro/Business)` | Consent-gated `trackMarketingEvent` (`pricing_segment_select`, `plan_cta_click`) + server `onboarding_metadata.intended_plan_key` |
| **Single Consistent `"התחילו בחינם"` CTA + No Pilot Jargon** | Clicking primary signup CTA from Landing & Login | Removes fear of surprise charges or waitlists (Power of Free) | `Landing → Register start rate` | First-party page transition / `signup_start` event (zero third-party ad pixels needed) |
| **Real Screenshots in `#how` + Outcome Framing** | Understanding real workflow before creating account | Concrete visual proof builds B2B confidence (Perceived Value + Framing) | `Landing → Register conversion` & scroll engagement to `#pricing`/`#register` | Consent-gated `trackMarketingEvent` (`how_step_view`) |
| **Active `WorkspaceSetup` + `NextBestAction` First-Run Dashboard** | Creating first customer and first quote in session 1 | Replaces intimidating `₪0` emptiness with 1 obvious next step | `First Customer Rate`, `First Quote Rate`, `Time to First Value (TTFV)` | Existing PostgreSQL creation timestamps (`workspaces.created_at` vs `customers.created_at` / `quotes.created_at`) |
| **Prefilled `BillingUpgradeDialog` + Inline `planQuotaNotice` Links** | Submitting a clear upgrade request when hitting Free limits or wanting Pro/Business features | Captures natural expansion intent at the exact moment value is proven | `Quota-hit → Upgrade request rate` & `Intended Pro/Business → Upgrade request rate` | Server count of `billing_upgrade_requests` linked to workspace age & quota usage |

---

## 12. Metrics (Phase 11 / Section 12)

### 12.1 Core Funnel KPIs & Measurement Architecture (Minimal, Non-Invasive)

| Metric | Operational Definition | Current Readiness in Codebase | Target Instrumentation (Privacy-Safe) |
|---|---|---|---|
| **Landing → Register Conversion** | Unique sessions starting `/register` from `/` ÷ landing visits | `trackMarketingEvent("signup_start")` exists (`marketing-analytics.ts`, gated by `CookieConsentBanner`) | Aggregate daily funnel count via consented analytics; store non-PII `source_path` already in `signup-intent.ts` |
| **Pricing → Register Conversion** | Clicks on plan CTAs reaching `/register?plan=...` ÷ `/pricing` visits | Partial (`cta_click` exists; `intended_plan_key` captured in `user_metadata`) | Log `pricing_plan_cta_click` (plan_key only) + correlate with `onboarding_metadata.intended_plan_key` |
| **Registration Completion** | Completed `signUp` calls ÷ `/register` form submissions | Auth logs in Supabase; client `signup_complete` not explicitly tracked | Count verified/created `profiles` rows vs lightweight client funnel step drop-off |
| **Email Verification Completion** | Users reaching authenticated `/onboarding` ÷ newly registered users | Derivable in Supabase (`auth.users.email_confirmed_at`) | Aggregate SQL query over `auth.users` (`email_confirmed_at IS NOT NULL`) — zero client tracking needed! |
| **Onboarding Completion Rate** | Workspaces with `onboarding_completed_at IS NOT NULL` ÷ created workspaces (and ÷ verified users) | **Already exists!** (`workspaces.onboarding_completed_at` added in Phase 0!) | Direct SQL cohort report by `created_at` week & `business_type` |
| **First Customer Created (D0 / D7)** | Workspaces with ≥1 `customers` row within 24h / 7d of workspace creation | **Already exists!** (`customers.created_at`) | Direct SQL cohort report (`MIN(customers.created_at) - workspaces.created_at`) |
| **First Quote / Project / Service Call Created** | Workspaces with ≥1 `quotes` / `projects` / `service_calls` row within 7d | **Already exists!** (`quotes.created_at`, `projects.created_at`, `service_calls.created_at`) | Direct SQL cohort report + flag whether first quote originated from `cctv_draft` |
| **Time to First Value (TTFV)** | Median minutes from `auth.users.created_at` to first quote **sent** (`quotes.sent_at`) or first customer+quote drafted | **Already exists!** (`quotes.created_at`, `quote_events` sent/viewed/approved) | Server-side SQL percentile (`PERCENTILE_CONT(0.5)`) — zero tracking scripts required |
| **Free → Paid (Upgrade Request & Activation)** | Workspaces submitting `billing_upgrade_requests` or moving off `free` plan ÷ active `free` workspaces | **Already exists!** (`billing_upgrade_requests` table + subscription audit log) | Track trigger source (`billing_page` / `quota_hit` / `feature_preview` / `post_signup_intent`) |
| **Retention (D7 / D30 Workspace Activity)** | Active workspaces creating/updating quotes, customers, jobs, or service calls in Week 2 / Week 4 | **Already exists!** (`audit_logs` / core entity `updated_at`) | Weekly active workspaces (WAW) query by business type and plan tier |

**Ethical Guardrail:** Do **not** install session-replay recorders (Hotjar/FullStory), cross-site ad pixels, or unconsented local trackers. Nearly every activation, TTFV, and retention metric can already be computed accurately from first-party database timestamps in Supabase/PostgreSQL!

---

## 13. Prioritized Implementation Roadmap (Phase 11 / Section 13)

> **Reminder:** Nothing below has been implemented. This roadmap sequences changes cleanly without rebuilding backend/DB/authz architecture.

### P0 — Critical Flow, State Continuity, Truth & Mobile Spec Compliance

| ID | Task | Files / Components Likely Affected | Dependencies | Risk | Est. Complexity | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **P0-1** | **Fix cross-tab CCTV draft recovery** (fall back from `sessionStorage` to `localStorage` `ss.signup-intent.v1` and/or `onboarding_draft`) | `apps/web/src/lib/public-cctv-draft.ts`, `apps/web/src/lib/signup-intent.ts`, `apps/web/src/components/quotes/QuoteBuilder.tsx`, `apps/web/src/components/quotes/cpq/SystemBuilderDrawer.tsx` | None | Low | Low | Calculator input filled on `/` or `/tools/cctv-storage` survives opening email verification link in a fresh browser tab and pre-populates `SystemBuilderDrawer` on first quote. |
| **P0-2** | **Persist & prefill `intended_plan_key` + profile contact details into Billing Upgrade UX** | `apps/web/src/components/OnboardingSoloSetup.tsx`, `apps/web/src/routes/onboarding.tsx`, `apps/web/src/components/billing/BillingUpgradeDialog.tsx`, `apps/web/src/routes/app/settings/billing.tsx` | `workspaces.onboarding_metadata` (already exists!) | Low | Low | User selecting `Business` + `2` seats before signup sees `Business` + `2` seats + their name/email prefilled when opening `BillingUpgradeDialog` inside `/app/settings/billing` or dashboard reminder. |
| **P0-3** | **Eliminate duplicate `fullName` prompt & double `AuthLaunchScreen` delay; isolate `/invite/` from stale `signup-intent`** | `apps/web/src/routes/register.tsx`, `apps/web/src/routes/onboarding.tsx`, `apps/web/src/components/OnboardingForm.tsx`, `apps/web/src/routes/app/route.tsx`, `apps/web/src/routes/verify-email.tsx` | Supabase `user_metadata.full_name` | Medium (auth routing regression check) | Medium | Registering with email verification never asks for `fullName` twice; `/verify-email` shows inline email input if `?email=` missing; invited employees don't see upgrade intent copy; `AuthLaunchScreen` plays at most once per entry. |
| **P0-4** | **Enforce mandatory mobile guidelines: max 4 bottom nav tabs + `≥17px` mobile body/input typography** | `apps/web/src/lib/app-nav.ts` (`bottomNav()`), `apps/web/src/components/AppBottomNav.tsx`, `apps/web/src/styles.css` | `docs/design/mobile-guidelines.md` | Medium (nav reorganization for `משימות`) | Low | At `390px` viewport: bottom bar has ≤4 tabs (`48px+` touch targets); all `/app` inputs and primary reading text compute to `≥17px`; zero horizontal overflow; `משימות` remains cleanly reachable in `"עוד"`. |
| **P0-5** | **Wire `planQuotaNotice` upgrade CTA across all quota-limited screens & fix `LoginForm` product copy** | `apps/web/src/components/quotes/QuoteBuilder.tsx`, `apps/web/src/routes/app/customers/index.tsx`, `SiteDossier.tsx`, `FieldJob.tsx`, `NewLeadSheet.tsx`, `apps/web/src/components/LoginForm.tsx`, `apps/web/src/i18n/he.ts` | None | Low | Low | Hitting 10 quotes/mo or 30 clients renders both plain-Hebrew explanation and working `"צפייה במסלולים"` / upgrade action; Login page no longer mentions `Workforce Intelligence` or `"הצטרפו לפיילוט"`. |

### P1 — Conversion, Pricing Clarity, 3-Step Onboarding & First-Run Dashboard

| ID | Task | Files / Components Likely Affected | Dependencies | Risk | Est. Complexity | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **P1-1** | **Compress onboarding to 3 progressive steps + live document preview + defer VAT/payment terms/CSV** | `apps/web/src/components/OnboardingForm.tsx`, `apps/web/src/components/OnboardingSoloSetup.tsx`, `apps/web/src/components/auth/AuthStepRail.tsx`, `apps/web/src/routes/onboarding.tsx`, `apps/web/src/lib/onboarding-solo.ts` | Workspace settings seed API | Medium (must keep `onboarding_completed_at` & idempotency intact) | Medium–High | User completes onboarding in ≤3 steps without hitting duplicate `businessName`, forced `[תנאי תשלום]` brackets, or CSV upload; `LottieAnimation name="success"` plays non-blockingly on workspace readiness; `catalog` CSV upload remains accessible in `/app/catalog`. |
| **P1-2** | **Activate First-Run Dashboard (`WorkspaceSetup` + `NextBestAction` + hide `₪0`/empty dispatch noise + retirement logic)** | `apps/web/src/components/dashboard/OpsDashboard.tsx`, `DashboardCommandHero.tsx`, `WorkspaceSetup.tsx`, `NextBestAction.tsx`, `ActivationCard.tsx`, `apps/web/src/i18n/he.ts` | P0-1 (`cctv_draft`) | Low–Medium | Medium | Brand-new workspace sees business-personalized welcome, 4-item setup checklist, single primary next action (and saved `cctv_draft` banner if present), no `"כל העבודות הפתוחות משובצות"`, and auto-retires setup panel once customer + quote exist. |
| **P1-3** | **Restructure Pricing Presentation (3 self-serve tiers + Enterprise bar + segment toggle + `SeatCalculator` default `0` + honest launch copy)** | `apps/web/src/components/public/marketing/enterprise/HomePricingTeaser.tsx`, `InteractivePricingExperience.tsx`, `SeatCalculator.tsx`, `packages/authz/src/public-pricing.ts` | Product sign-off on Open Question #1 & #2 | Low | Medium | `Free / Pro / Business` render cleanly as 3 self-serve cards; `Enterprise` sits as a full-width strip underneath; single tier highlighted per selected segment; `SeatCalculator` starts at `0` extra seats; launch price copy drops `"נעלו"`. |
| **P1-4** | **Upgrade Landing Page `#hero`, `#how` real screenshots, `#problem` outcome framing & unified CTA copy** | `apps/web/src/components/public/marketing/enterprise/EnterpriseHome.tsx`, `HomeHowItWorks.tsx`, `marketing-content.ts`, `MarketingHeader.tsx`, `public/landing-v2/*.webp` | Refreshed screenshots for quote/dossier/field | Low | Medium | Primary CTA everywhere uses `"התחילו בחינם"`; `#how` displays real SITE SECURE screenshots (with clear `"דוגמה"` badge); zero unshipped feature claims. |

### P2 — Design System Polish, Copy Cleanup & Ethical Upgrade Discovery

| ID | Task | Files / Components Likely Affected | Dependencies | Risk | Est. Complexity | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **P2-1** | **Full Hebrew-only UI audit cleanup (strip remaining English kickers & internal server jargon)** | `apps/web/src/i18n/he.ts`, `apps/web/src/components/auth/AuthProductFlow.tsx`, `BillingHonestyNote.tsx` | None | Low (check any tests asserting keys/strings) | Low | Zero English uppercase kickers (`CREATE YOUR ACCOUNT`, `EMAIL VERIFICATION`, `ACCESS GRANTED`, `USAGE`, `SECURITY`, `TODAY`, etc.) or `Weak/Fair/Strong` appear on Hebrew screens; billing status reads cleanly without internal server terminology. |
| **P2-2** | **Ethical feature discovery on gated Pro/Business capabilities (`QuoteShareDialog`, `QuoteAlternativesBar`, `ServiceReminders`)** | `apps/web/src/components/quotes/QuoteShareDialog.tsx`, `QuoteAlternativesBar.tsx`, `apps/web/src/components/billing/BillingUpgradeDialog.tsx` | P0-2 | Low | Low–Medium | Free workspaces see WhatsApp share & Quote Alternatives clearly marked as Pro capabilities with outcome explanation and direct prefilled upgrade trigger — no silent disappearances and no unexplained 409 error traps. |
| **P2-3** | **Mobile bottom-sheet normalization (`BillingUpgradeDialog`, `QuoteShareDialog`) & module empty-state polish** | `BillingUpgradeDialog.tsx`, `QuoteShareDialog.tsx`, `apps/web/src/styles.css`, empty state components | P0-4 | Low | Medium | Modals slide as bottom sheets on `<768px` with accessible close/focus trap and `48px` actions; module empty states explain value + 1 primary CTA. |
| **P2-4** | **Archive/remove unused legacy `SiteSecureLanding.tsx` (after confirming zero imports)** | `apps/web/src/components/public/marketing/SiteSecureLanding.tsx`, `apps/web/src/i18n/site-secure-marketing-he.ts` | Asset migration to `HomeHowItWorks` | Low | Low | No dead marketing component drifts out of sync with active `EnterpriseHome.tsx`. |

### P3 — Advanced Optimization, Measurement & Post-PayPlus Activation

| ID | Task | Files / Components Likely Affected | Dependencies | Risk | Est. Complexity | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **P3-1** | **Privacy-safe funnel & SQL cohort dashboard (TTFV, onboarding completion, CCTV bridge, D7/D30 retention)** | `apps/web/src/lib/marketing-analytics.ts`, `apps/api/app/routers/admin.py` (or SQL queries / admin view) | `CookieConsentBanner` rules | Low | Medium | Platform operators see real aggregate conversion & TTFV metrics from DB timestamps and consented marketing events without invasive client tracking. |
| **P3-2** | **Controlled A/B test on Landing Hero framing & Pricing segment default (`Free` vs `Pro` focus)** | `EnterpriseHome.tsx`, `InteractivePricingExperience.tsx` | P1-3, P1-4, P3-1 | Low | Medium | Clean experiment flag measuring Visitor → Verified Signup → First Quote without modifying pricing truth. |
| **P3-3** | **Seamless self-serve PayPlus checkout + true annual option (if approved)** | `BillingUpgradeDialog.tsx`, `settings/billing.tsx`, `packages/authz/catalog.json`, backend PayPlus webhook | `Docs/billing/PAYPLUS_PLAN.md` implementation | High (financial webhooks) | High | Instant upgrade activation upon payment confirmation, itemized Morning invoices, automated `locked_monthly_ils_before_vat`, and clear 1-click cancellation policy. |

---

## 14. Acceptance Criteria (Master Verification Checklist)

1. **Zero Dark Patterns & 100% Product Honesty:**
   - Every feature shown on `/`, `/product`, `/pricing`, and inside upgrade prompts exists in `packages/authz/catalog.json` and the live app — no fake timers, no invented testimonials, no unbuilt PayPlus/AI/Portal claims presented as live.
2. **Continuous Signup & Cross-Tab State Integrity:**
   - Starting from `/tools/cctv-storage` or `#tools` → `/register?plan=pro` → `/verify-email` → clicking link in a new tab → `/onboarding` → `/app/dashboard` preserves `plan_key`, `extra_seats`, `fullName`, and `cctv_draft` cleanly without double-asking fields.
3. **Onboarding Speed & Endowment:**
   - A new business owner reaches `/app/dashboard` in ≤3 steps with their business name and brand accent live, zero forced bracketed legal forms, and zero desktop CSV blockers.
4. **Adaptive First-Time Dashboard:**
   - First-time owner sees workspace identity, 4-step checklist (`WorkspaceSetup`), single next best action (`NextBestAction`), and helpful empty states — and onboarding UI retires automatically once first customer + first quote are created.
5. **Pricing & Upgrade Continuity:**
   - `Free / Pro / Business` sit cleanly in a 3-column grid with `Enterprise` anchored beneath; `SeatCalculator` starts at `0` extra seats; `BillingUpgradeDialog` prefills `intended_plan_key` & user contact; quota errors always include a working upgrade CTA.
6. **Hebrew-First & Mobile Compliance (`docs/design/mobile-guidelines.md`):**
   - Zero untranslated English UI strings on Hebrew user screens; `≤4` bottom nav tabs in `/app`; `≥17px` body/input typography on `≤768px` (`390px`); `≥48px` touch targets; zero horizontal overflow; `prefers-reduced-motion` respected on every CSS/Lottie transition.

---

## 15. Risks and Dependencies

| Risk / Dependency | Impact | Mitigation |
|---|---|---|
| **`PAYMENT_PROCESSING_ENABLED = false` (`Docs/billing/PAYPLUS_PLAN.md`)** | Self-serve upgrades remain manual requests until PayPlus ships; aggressive upgrade CTAs without clarity can frustrate users expecting instant checkout. | Maintain explicit, calm expectation copy in `BillingUpgradeDialog` ("שליחת בקשה להפעלת מסלול — ללא חיוב מיידי") and prefill all fields so submission takes 1 click. |
| **3-Tier Visual Grouping vs 4-Tier `catalog.json`** | Putting `Business` alongside `Pro` in 3 self-serve cards still requires visitors to distinguish `Pro` (office/quoting) from `Business` (field technicians). | Segment toggle (`עובד לבד` vs `צוות טכנאים`) makes the boundary intuitive in 2 seconds without altering backend entitlements. |
| **Mobile `17px` Font Bump inside Dense `/app` Forms & Tables** | Raising `body` from `14px` to `17px` at `≤768px` can cause wrapping in tight table headers or status badges. | Scope `17px` to mobile body prose, form inputs, buttons, and labels while keeping structured numeric badges/table metadata cleanly styled at `13–14px` and converting cramped tables to mobile cards. |
| **Supabase Email Confirmation Cross-Origin / Multi-Tab Edge Cases** | Users opening verification email on their phone after registering on desktop won't share `localStorage`. | Persist `intended_plan_key`, `intended_extra_seats`, and `cctv_draft` inside `supabase.auth.signUp({ options: { data } })` `user_metadata` (and sync to `profiles.onboarding_draft` immediately on first authenticated load), making intent cross-device safe! |
| **Modifying `he.ts` Strings Breaking Existing Tests** | Existing Vitest/Playwright tests might assert specific strings (`he.ts`). | Inspect `apps/web` test suite assertions before applying P0/P2 string updates. |

---

## 16. Open Questions (For Product Owner Sign-Off Before P1/P2 Implementation)

1. **Canonical Tier Structure (`3 vs 4 plans`):** Should `catalog.json` keep all **4** plans (`free`, `pro`, `business`, `enterprise`) with our recommended UI layout (3 self-serve cards + `Enterprise` banner below), or is there an intent to consolidate `pro` and `business` at the pricing/entitlement level in a future round?
2. **Launch Pricing Policy While Payments Are Manual (`pro_launch_active: true`):** Should new signups who intend to join `Pro` (₪99) during this pre-PayPlus phase explicitly receive the ₪99 rate (`locked_monthly_ils_before_vat = 99`) when an admin activates them, so we can state that policy transparently in `BillingUpgradeDialog`?
3. **Target Primary Buyer Emphasis (`Solo/Small` vs `Team/Field`):** On `/` and `/pricing`, should the default highlighted anchor emphasize **Solo/Growing Quoting (`Pro` ₪99)** for widest top-of-funnel velocity, or **Team Field Operations (`Business` ₪349)** for higher ARPU?
4. **Workforce Intelligence Separation:** Confirmed in `LoginForm.tsx` (`he.ts:63`) — should the reference to `Workforce Intelligence` be completely removed from the main SITE SECURE login copy (keeping Workforce strictly inside `/platform` for multi-product orgs)?
5. **Free Tier Navigation Visibility:** On `Free` workspaces (where `field.technicians`, `field.dispatch`, `jobs.checklist`, `sites.dossier` are disabled), should `טכנאים` / `שיבוץ` stay hidden from navigation (clean Paradox of Choice reduction) or appear with subtle discovery badges on relevant screens (e.g., inside `SiteDossier` / `QuoteShareDialog`)?
6. **Legacy `SiteSecureLanding.tsx` & `/landing-v2/*.webp`:** Can we reuse/update `/landing-v2/*.webp` screenshots inside `HomeHowItWorks.tsx` and retire the unrouted `SiteSecureLanding.tsx` file once migrated?
