# SITE SECURE — Complete Product, UI/UX & User Flow Blueprint

**Status:** Audit & Blueprint Only (No Code Changes Applied)  
**Target Branch Observed:** `ss-quote-core-s1-s2` (Local Workspace; Cloud DB Tip remains `20261117200000`)  
**Audit Method:** Direct static inspection of source code (`apps/*`, `packages/*`), 140 Supabase migrations (`supabase/migrations/*`), configuration files (`vercel.json`, `render.yaml`, `supabase/config.toml`), and existing tests (`apps/web/tests/*`, `apps/api/tests/*`).  
**Companion Mandatory Standards:** [`docs/design/mobile-guidelines.md`](../docs/design/mobile-guidelines.md), [`Docs/SITE_SECURE_MASTER_BRIEF.md`](./SITE_SECURE_MASTER_BRIEF.md), [`Docs/billing/PAYPLUS_PLAN.md`](./billing/PAYPLUS_PLAN.md), [`Docs/ops/PENDING_CLOUD_MIGRATIONS.md`](./ops/PENDING_CLOUD_MIGRATIONS.md).

---

## Table of Contents

- [A. Executive Summary](#a-executive-summary)
- [B. Existing Architecture](#b-existing-architecture)
- [C. Current Feature Inventory](#c-current-feature-inventory)
- [D. Existing Pricing & Subscription Architecture](#d-existing-pricing--subscription-architecture)
- [E. Current UI/UX Assessment](#e-current-uiux-assessment)
- [F. Proposed Design Direction](#f-proposed-design-direction)
- [G. Landing Page Blueprint](#g-landing-page-blueprint)
- [H. Authentication Blueprint](#h-authentication-blueprint)
- [I. Onboarding Blueprint](#i-onboarding-blueprint)
- [J. Pricing & Billing Integration](#j-pricing--billing-integration)
- [K. Complete User Journey](#k-complete-user-journey)
- [L. Routing & State Matrix](#l-routing--state-matrix)
- [M. First-Time Dashboard](#m-first-time-dashboard)
- [N. SITE SECURE Feature Architecture](#n-site-secure-feature-architecture)
- [O. Responsive Strategy](#o-responsive-strategy)
- [P. Animation & Interaction Strategy](#p-animation--interaction-strategy)
- [Q. Security & Reliability](#q-security--reliability)
- [R. Testing Plan](#r-testing-plan)
- [S. Implementation Roadmap](#s-implementation-roadmap)
- [T. Priority Matrix](#t-priority-matrix)
- [U. Questions / Unknowns](#u-questions--unknowns)

---

## A. Executive Summary

### Overall Assessment

**SITE SECURE** has a genuinely strong operational and engineering core—specifically its multi-tenant PostgreSQL + RLS isolation, server-authoritative financial engine (`apps/api/app/pricing.py`), deterministic CCTV engineering & sizing calculator (`packages/cctv-sizing`, `apps/api/app/cctv_recommend/`), Hebrew RTL PDF generator (`fpdf2` + `uharfbuzz`), and complete Quote → Public Approval → Project → Field Job → Signature → Handover → Site Dossier → Service/Warranty workflow.

However, the **top-of-funnel, cross-surface cohesion, and UX architecture** lag far behind the core business engine. Today, the platform feels like four partially stitched surfaces rather than a single polished SaaS product:

1. **Disconnected Funnel & Lost Plan Intent:** Selecting a plan on `/pricing` stores `ss_preferred_plan` in `sessionStorage` (`InteractivePricingExperience.tsx`) that nothing reads; `/register?plan=pro` displays only a static banner and drops `?plan=` on redirect to `/verify-email` or `/login`; `create_workspace` ignores `body.plan_key` and hardcodes `free`; and `sanitizeNextPath` discards all non-invite `?next=` URLs.
2. **Fragile, Incomplete Onboarding:** Onboarding (`routes/onboarding.tsx` + `OnboardingForm.tsx` + `OnboardingSoloSetup.tsx`) skips profile if `full_name` came from signup, creates the workspace immediately with only `name` + a single `businessType` radio, then puts a 5-step setup wizard in ephemeral `sessionStorage` (`"ss-solo-onboarding"`) with **no server persistence**, **no back button**, **no skip options**, duplicate business/VAT inputs, and none of the business profile, specialties, team size, work types, workspace preferences, or plan recommendation steps. Closing the tab redirects the user straight into an almost-empty dashboard.
3. **Pricing & Metering Drift Between Source of Truth, DB, and UI:** While `packages/authz/catalog.json` defines the canonical 4-tier commercial matrix (`free`, `pro`, `business`, `enterprise`), three concrete bugs exist in live enforcement/display:
   - `apps/api/app/routers/team.py` (`/usage`) counts **all-time** quotes (`fetch_quotes_count` without `since_iso`), whereas `quotes.py` enforces **monthly** quotes (`quotes_quota_since_iso()`).
   - `apps/api/app/authz/usage.py` (`seat_meters`) computes legacy `seats_operator` / `seats_field` (`0` = `unlimited: true`) and **ignores `subscriptions.extra_seats`**, causing `/app/settings/users` to mark `technician` seats as unlimited on Free/Pro until the backend `evaluate_seat_limit` rejects the invite with HTTP 409.
   - DB migration `20261122160000` cloned `business` rows in `plan_features` onto `pro`, diverging from `catalog.json` (`pro` only has core CRM/Quotes/Projects/Service features, not `fleet`/`ssp`/`inventory`), which affects `my_workspace_entitlements` RPC results.
4. **Fragmented Design System & CSS Technical Debt:** Four overlapping styling paradigms exist (`--mkt-*` in `marketing-enterprise.css`, `--color-*` in `packages/design-system/tokens.css`, `.auth-premium`, and `.ops-*` inside a **30,490-line** monolithic `apps/web/src/styles.css`). Additionally, `bottomNav()` in `app-nav.ts` renders up to **5 tabs**, violating `docs/design/mobile-guidelines.md` (max 4 primary tabs), and `/app` runs an artificial 720ms `authLaunchSequence` timer on every workspace boot.
5. **AI & Payment Honesty:** There is **zero generative AI / LLM integration** anywhere in the codebase (`"ai"` is only a boolean feature key on `enterprise`). Marketing and product architecture must strictly distinguish today's **deterministic engineering calculation engine** from future **SENTINEL AI** capabilities. Similarly, **no payment processor exists** (`PAYMENT_PROCESSING_ENABLED = false`; PayPlus is design-only).

---

## B. Existing Architecture

### 1. Monorepo Structure (`package.json`)

| Workspace / Directory | Role | Runtime / Stack |
|---|---|---|
| `apps/web` (`@site-secure/web`) | Primary SPA: marketing site, auth, onboarding, CRM/CPQ/Field ops, SSP web wrapper, Fleet wrapper, Customer Portal, Platform Admin | React 19, Vite 6, TypeScript 5.7, Tailwind CSS v4, TanStack Router (161 route files), TanStack Query v5, Zod, Lucide, ApexCharts, Lottie (`lottie-light`), `pdfjs-dist` |
| `apps/api` | REST API, RBAC/entitlements enforcement, deterministic CCTV recommender, `fpdf2` Hebrew PDF rendering, CSV import/export, Supabase PostgREST proxy | FastAPI (`0.7.0`), Pydantic v2, `httpx`, `fpdf2` + `uharfbuzz`, `openpyxl`, `uvicorn` |
| `apps/ssp` (`@aegis/ssp`) | Standalone Security Guard / Patrol / Forms app (shares logic/nav patterns with `/app/ssp/*`) | React + Vite + TanStack Router |
| `apps/WorkForce` (`@aegis/workforce`) | Standalone Workforce scheduling/compliance app (linked externally via `workforceAppUrlWithSession`) | React + Vite |
| `packages/authz` | Shared RBAC roles, permissions, feature keys, plan limits, capabilities, commercial pricing (`catalog.json`) | JSON + TypeScript (`src/public-pricing.ts`) + Python (`apps/api/app/authz/`) |
| `packages/cctv-sizing` | Deterministic CCTV storage, bitrate, HDD packing, NVR channel sizing engine | TypeScript + Python port (`apps/api/app/cctv_sizing/`) |
| `packages/api-client` | Typed API client wrapping FastAPI endpoints (`createApiClient`) | TypeScript |
| `packages/design-system` | Tailwind v4 `@theme` design tokens (`src/tokens.css`) | CSS |
| `packages/ui` | Reusable primitive components (`Button`, `Input`, `Select`, `Textarea`, `Modal`, `Drawer`, `Dropdown`, `Table`, `Tabs`, `Status`, `Badge`, `EmptyState`, `ErrorState`, `Skeleton`, `ToastViewport`, `Tooltip`, `ActivityRow`, `ProgressList`) | React + Tailwind + Lucide |
| `packages/types` | Shared TS types | TypeScript |
| `supabase/` | Local Supabase config (`site-secure-v2`), **140 migration files**, rollback SQL files (`supabase/rollbacks/`) | PostgreSQL 15 + GoTrue + PostgREST + Storage |

### 2. Frontend Architecture (`apps/web`)

- **Routing (`apps/web/src/routes/` — 161 files):**
  - **Public / Marketing:** `/`, `/product`, `/solutions`, `/solutions/{technicians,installation-companies,security-companies,enterprise}`, `/pricing`, `/tools/cctv-storage`, `/about`, `/contact`, `/knowledge`, `/knowledge/$slug`, `/legal`, `/legal/$slug`.
  - **Public Outbound Links:** `/q/$token`, `/public/quotes/$token`, `/h/$token`, `/public/handover/$token`, `/ssp/$token`.
  - **Auth & Onboarding:** `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/onboarding`, `/invite/$token`.
  - **Multi-Product Hub:** `/platform` (launcher for `site_secure`, `ssp`, `fleet`, `workforce`).
  - **Core App (`/app/*` — 105 files):** `/app/dashboard`, `/app/today`, `/app/attention`, `/app/analytics`, `/app/tasks`, `/app/customers`, `/app/customers/$customerId`, `/app/leads`, `/app/leads/$leadId`, `/app/quotes`, `/app/quotes/new`, `/app/quotes/$quoteId`, `/app/quotes/$quoteId/preview`, `/app/catalog`, `/app/projects`, `/app/projects/$projectId`, `/app/jobs`, `/app/jobs/$jobId`, `/app/sites`, `/app/sites/$siteId`, `/app/sites/$siteId_/assets/$assetId`, `/app/service`, `/app/warranties`, `/app/warranties/$warrantyId`, `/app/knowledge`, `/app/settings/*` (19 files), plus `/app/ssp/*`, `/app/fleet/*`, `/app/workforce/*`, and redirected `/app/platform-path/*`.
  - **Customer Portal (`/portal/*` — 10 files):** `/portal`, `/portal/login`, `/portal/choose`, `/portal/invite/$token`, `/portal/quotes`, `/portal/installations`, `/portal/sites/$siteId`, `/portal/service`, `/portal/warranties`.
  - **Field Unit Kiosk (`/unit`):** Token/code-authenticated guard unit portal (`unit-session.ts`).
  - **Platform Admin (`/admin/*` — 9 files):** `/admin`, `/admin/organizations`, `/admin/users`, `/admin/invitations`, `/admin/billing-requests`, `/admin/beta`, `/admin/badges`, `/admin/flags`, `/admin/feedback`, `/admin/audit`, `/admin/archive`.
  - **Dev-only:** `/dev/ui` (redirects to `/login` when `!import.meta.env.DEV`).
- **Session & Data Fetching:** `SessionProvider` (`apps/web/src/lib/session.tsx`) listens to `supabase.auth.onAuthStateChange`, hydrates `GET /api/v1/auth/session`, stores active workspace preference via `PUT /api/v1/me/active-workspace`, clears TanStack Query caches on workspace switch/sign-out (`clearWorkspaceScopedCaches()`), and uses `remember-device.ts` (`localStorage` vs `sessionStorage` for Supabase JWT persistence).

### 3. Backend Architecture (`apps/api`)

- **Routers (`apps/api/app/routers/` — 48 files):**
  - **44 mounted** in `apps/api/app/main.py`: `health`, `auth`, `platform_home`, `workspaces`, `workspace_settings`, `workspace_products`, `feedback`, `telemetry`, `admin`, `billing`, `team`, `customers`, `customer_portal`, `portal_otp`, `sites`, `systems`, `search`, `jobs`, `ops_modules`, `notifications`, `quotes`, `quote_cpq`, `system_designs`, `catalog`, `catalog_import`, `cctv`, `public_quotes`, `public_marketing`, `public_handover`, `documents`, `dashboard`, `fleet`, `fleet_ops`, `fleet_reports`, `ssp_*` (7 routers), `public_ssp*` (3 routers), `workforce`.
  - **Unmounted / Helper:** `ipam.py` and `connections.py` exist in `routers/` (with DB migrations `20260928103052` and `20260928104509`), intentionally **not** mounted in `main.py`; `fleet_shared.py` is a shared helper.
- **Auth & Multi-Tenancy Pattern:**
  - User JWT flows from browser → FastAPI `user_client` (executes PostgREST queries under the user's Supabase JWT so **PostgreSQL RLS** enforces tenant & assigned-scope isolation) AND FastAPI `authorize()` (`authz/engine.py`) + `require_capability()` (`authz/capabilities.py`) + `evaluate_*_limit()` (`authz/limits.py`) enforce workspace role grants, capabilities, and quotas.
  - Service role (`service_client`) is reserved for admin ops, public quote/handover/marketing endpoints, OTP verification, and atomic RPCs.
- **Middleware:** Request ID tracking (`X-Request-Id`), validation secret redaction (`password`, `token`, `secret`), and **in-memory** per-IP rate limiting (`1200 req/60s` in dev/test, `120 req/60s` in prod; public marketing has separate in-memory buckets `10–30 req/60s`).

### 4. Database & Cloud Topology

- **Local vs Cloud Sync Status (`Docs/ops/PENDING_CLOUD_MIGRATIONS.md`):**
  - Web hosted on **Vercel** (`vercel.json` builds via `scripts/vercel-build.mjs`, SPA rewrite + `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `noindex` headers on `/login`, `/register`, `/onboarding`, `/app/*`, `/admin/*`).
  - API hosted on **Render** (`render.yaml`, Docker container in Frankfurt, free plan).
  - DB on **Supabase** (`rhxqqudlngimhplvndmz` cloud; `site-secure-v2` local Docker). Cloud DB tip is **`20261117200000`**; **13 newer local migrations (`20261122*`–`20261125*`)** exist locally and are awaiting explicit deployment approval (11 documented in `PENDING_CLOUD_MIGRATIONS.md` plus `20261122205000_portal_otp_sessions.sql` and `20261122230000_portal_site_grants_service_call_docs.sql`).

---

## C. Current Feature Inventory

Status legend:
- **Fully implemented** — Working end-to-end (DB + API + UI + Tests)
- **Partially implemented** — Core exists, but meaningful gaps remain in flow, completeness, or cross-layer parity
- **UI-only / mock** — Visual surface or synthetic data only; no real persistence/backend
- **Backend implemented / UI incomplete** — DB/API built, UI hidden, unmounted, or missing controls
- **Planned / not implemented** — Documented in briefs/plans/flags only
- **Missing entirely** — Neither backend nor frontend exists
- **Broken / needs investigation** — Confirmed bug, contract mismatch, or baseline failure

| Domain / Capability | Status | Evidence in Codebase | Notes & Gaps |
|---|---|---|---|
| **Marketing Landing Page (`/`)** | **Partially implemented** | `EnterpriseHome.tsx`, `DemoDashboard.tsx`, `HomeHowItWorks.tsx`, `PlatformExplorer.tsx`, `SolutionsExplorer.tsx`, `HomePricingTeaser.tsx`, `HomeSecurity.tsx`, `LandingCctvHeroCalc.tsx`, `marketing-enterprise.css` | Live & interactive; lacks premium custom visual mockups/motion hierarchy, misses dedicated Mobile Experience & AI/Intelligence showcase sections, uses native `<details>` FAQ and basic CSS grid layout. |
| **Marketing Subpages (`/product`, `/solutions/*`, `/about`, `/contact`, `/knowledge`, `/legal/*`)** | **Partially implemented** | `apps/web/src/routes/{product,about,contact,knowledge/*,legal/*,solutions/*}.tsx`, `legal-he.ts`, `knowledge-articles.ts` | Legal documents carry `"טיוטה – ממתין לבדיקה משפטית"` with `[להשלמה]` placeholders; Vercel Analytics reported returning HTTP 400 in production (`STATE_OF_PRODUCT.md`). |
| **Public Pricing Page (`/pricing`)** | **Partially implemented** | `PublicPricingPage.tsx`, `InteractivePricingExperience.tsx`, `public-pricing.ts`, `GET /api/v1/public/pricing` | Single source of truth (`catalog.json`) works; PlanFinder + extra-seat slider work; **broken handoff** into `/register` and onboarding (`ss_preferred_plan` never consumed). |
| **Public CCTV Storage Calculator (`/tools/cctv-storage`)** | **Fully implemented** | `PublicCctvStorageTool.tsx`, `LandingCctvHeroCalc.tsx`, `POST /api/v1/public/tools/cctv-storage/calculate` | Real deterministic engine + rate limit; draft handoff test `public-cctv-draft-handoff.test.ts` exists (verify handoff across login/onboarding). |
| **Beta Lead Intake Form (Landing + Contact)** | **Fully implemented** | `POST /api/v1/public/beta-signups`, `marketing_beta_signups` table (`20261122191000`), `routes/admin/beta.tsx` | Working DB + API + Admin queue UI. |
| **Signup (`/register`)** | **Partially implemented** | `routes/register.tsx`, `RegisterForm.tsx`, `PasswordStrength.tsx` | Has fullName, email, password, confirm, strength meter. **Missing:** Terms & Privacy acceptance checkbox, server/client handling of Supabase obfuscated existing-email signup (`identities.length === 0`), OAuth options, plan preservation into verification/onboarding. |
| **Login (`/login`) & Unit Login** | **Partially implemented** | `routes/login.tsx`, `LoginForm.tsx`, `remember-device.ts`, `auth-routes.ts` | Password login + SSP Unit code login + Remember-me + show/hide password work. **Missing:** OAuth; `sanitizeNextPath` drops all `?next=` destinations except `/invite/*` & `/portal/invite/*`; artificial 720ms boot delay. |
| **Email Verification (`/verify-email`)** | **Partially implemented** | `routes/verify-email.tsx`, `VerifyEmailPanel.tsx`, `auth-redirect.ts` | Resend works (`supabase.auth.resend`). **Missing:** Auto-detection/polling when verified in another tab, preservation of `plan` / `next` in `signupVerifyRedirectUrl()` (hardcodes `/login`), local `enable_confirmations = false` bypasses real test coverage locally. |
| **Password Recovery & Reset** | **Fully implemented** | `routes/forgot-password.tsx`, `routes/reset-password.tsx`, `LottieAnimation` (`sentEmail`) | Works end-to-end via Supabase `resetPasswordForEmail` + `updateUser({ password })` + signOut. |
| **Dynamic Business Onboarding (`/onboarding`)** | **Broken / needs investigation** + **Partially implemented** | `routes/onboarding.tsx`, `OnboardingForm.tsx`, `OnboardingSoloSetup.tsx`, `lib/onboarding-solo.ts` | Creates workspace (`create_workspace`), patches `business_type` & VAT; 5-step solo setup stored **only in `sessionStorage`**, resets step on refresh, traps users (no Back button, no Skip on payment terms/customer/quote), duplicates business name/VAT inputs, lacks specialties multi-select, team size, work types, full business profile, workspace preferences, or plan selection. |
| **Workspace Creation & Multi-Tenancy** | **Fully implemented** (core) / **Partially implemented** (self-serve plans) | `routers/workspaces.py`, `20261122160000` `create_workspace` RPC, `workspace_memberships`, `profiles.last_workspace_id`, `WorkspaceSwitcher.tsx` | Strict RLS + membership + `last_workspace_id` switching works. `create_workspace` hardcodes `free` and silently ignores `body.plan_key`; no idempotency key on workspace create (double-submit or retry risk). |
| **Role-Adaptive Dashboard & Activation** | **Partially implemented** | `routes/app/dashboard.tsx`, `OpsDashboard.tsx`, `TodayHome.tsx`, `ActivationCard.tsx`, `WorkspaceSetup.tsx`, `lib/activation.ts` | Live attention queues, Today board, Ops Board (managers), Business Chart, Usage Threshold Banner, and 2-step activation (`customer` → `quote`). **Gaps:** Checklist is non-dismissible, lacks Catalog / Company Profile / Project / Team Invite steps, no guided empty-state preview when data = 0. |
| **Quotes / CPQ / CCTV Wizard / Public Approval / PDF** | **Fully implemented** | `routers/quotes.py`, `quote_cpq.py`, `cctv.py`, `public_quotes.py`, `quote_pdf.py`, `QuoteBuilder.tsx`, `SystemBuilderDrawer.tsx`, `QuoteQuickAdd.tsx` | Search/recent items (B1), office profitability & low-margin warning (B2), up to 3 alternatives + compare PDF + auto-generate alternatives (B3), camera placements by location → checklist & assets (B4), view tracking & 3-day follow-up + WhatsApp share (B5), up to 10 site photos (B6), workspace terms defaults (B7), e-signature approval. *(Verify Chrome manual QA & remaining QuoteBuilder lint/minor warnings).* |
| **Customers, Contacts, Leads & Conversion** | **Fully implemented** | `routers/customers.py`, `ops_modules.py`, `routes/app/customers/*`, `routes/app/leads/*` | CRM list/detail, contacts, notes, CSV import (up to 2,000 rows), leads pipeline + conversion to customer/quote. |
| **Sites, Site Dossier, Systems, Equipment & Handover** | **Fully implemented** | `routers/sites.py`, `systems.py`, `public_handover.py`, `SiteDossier.tsx`, `AssetDetail.tsx` | Site hierarchy, systems, equipment/assets with location notes, timeline history, photos/documents, customer-branded handover certificate (`/h/$token`, `/public/handover/$token`). |
| **Projects, Field Jobs, Checklists & Signatures** | **Fully implemented** | `routers/jobs.py`, `quote_approve_provision.py`, `routes/app/projects/*`, `routes/app/jobs/*`, `TodayHome.tsx` | Quote approval provisions project + `awaiting_dispatch` job; technician Today view, status transitions, location-linked checklists, customer signature pad, offline banner notice (no offline mutation queue). |
| **Service Calls, Warranties & Service Reminders** | **Fully implemented** (API+UI) / **Partially implemented** (automated email/WA trigger) | `routers/ops_modules.py`, `warranty_reminders.py`, `20261122200000`, `routes/app/service/*`, `routes/app/warranties/*` | Service calls → linked jobs, warranties studio, 60/14-day warranty reminder deduplication & dashboard attention surfaced (`service.reminders` capability). Outbound automatic cron/SMS/WA dispatch requires external scheduler/provider. |
| **Catalog & CSV Import** | **Fully implemented** | `routers/catalog.py`, `catalog_import.py`, `routes/app/catalog.tsx` | Product categories, pricing/cost gating, CSV import wizard, starter catalog + annual maintenance template. |
| **Settings, RBAC Matrix, Company Profile & PDF Studio** | **Fully implemented** | `routers/workspace_settings.py`, `team.py`, `routes/app/settings/*` (19 routes) | Custom workspace roles (Pro+), member invites + seat gating, company branding + signed logo upload + live PDF preview, PDF document templates, labor hourly rate, numbering, audit log (`audit_logs`). *(Note `/app/settings/plan` redirects to `/app/settings/billing`).* |
| **Billing & Upgrade Requests** | **Partially implemented** | `routers/billing.py`, `admin.py`, `settings/billing.tsx`, `BillingUpgradeDialog.tsx`, `BillingHonestyNote.tsx`, `admin/billing-requests.tsx` | Beta manual allocation + audit (`subscription_allocation_log`) + upgrade intake form (`billing_upgrade_requests`) work. **Missing:** Self-serve checkout, webhooks, invoices, payment failure recovery, trial countdown, self-serve cancel/downgrade. |
| **Payment Processing (PayPlus + Morning Invoices)** | **Planned / not implemented** | `Docs/billing/PAYPLUS_PLAN.md`, `lib/billing-honesty.ts` (`PAYMENT_PROCESSING_ENABLED = false`), `0044_company_document_system.sql` | Schema foundation (`accounting_documents`) & design doc exist; zero PayPlus/Morning runtime code. |
| **Customer Portal (`/portal/*` + OTP)** | **Backend implemented / UI partial** | `routers/customer_portal.py`, `portal_otp.py` (mounted in `main.py`), `routes/portal/*` (10 files), `20261122205000`, `20261122230000` | Contrary to older Nov 13/22 docs, `customer_portal` & `portal_otp` ARE now mounted in `main.py`, with portal routes/OTP tests; excluded from current commercial launch scope per Master Brief §9, needs full E2E verification before GA. |
| **Site Network IPAM & Asset Connections Topology** | **Backend implemented / UI disabled** | `routers/ipam.py`, `connections.py` (NOT mounted in `main.py`), `20260928103052`, `20260928104509`, `asset-detail-unmounted-ipam.test.tsx` | DB tables and routers exist, intentionally unmounted; tests enforce frontend does not call them. |
| **SSP (Security Guard Ops), Fleet, WorkForce** | **Fully implemented** (separate products) | `apps/ssp`, `apps/WorkForce`, `routes/app/{ssp,fleet,workforce}/*`, `routers/{ssp_*,fleet*,workforce}.py` | Multi-product Aegis ecosystem gated by feature flags (`ssp`, `fleet`, `workforce`) and `PlatformHome`. |
| **AI / LLM Capabilities (`ai` feature flag)** | **Missing entirely** | `packages/authz/catalog.json` (`"ai"` on `enterprise` only), `test_entitlements_live.py` | Only an entitlement flag and `he.settingsProductsAi` label exist; zero OpenAI/Anthropic/LLM calls or routes. Current intelligence is **100% deterministic engineering logic** (`cctv_recommend` / `cctv_sizing`). |
| **Inventory / Stock Management (`inventory` flag)** | **Missing / Catalog-only** | `packages/authz/catalog.json` (`"inventory"` on `business`/`enterprise`) | Feature flag exists, `fleet_vehicle_equipment` exists for Fleet vans, but **no** general warehouse stock/serial/PO/min-stock module exists for Site Secure. |
| **Vercel Analytics / Product Telemetry** | **Broken / needs investigation** | `VercelAnalytics.tsx`, `routers/telemetry.py`, `Docs/STATE_OF_PRODUCT.md` | `STATE_OF_PRODUCT.md` documents Vercel Analytics returning HTTP 400 in production; activation analytics comments in `lib/activation.ts` confirm real client event pipeline does not exist yet. |
| **Mobile App (Expo) & Offline Sync Queue** | **Planned / not implemented** | `docs/design/mobile-guidelines.md`, `TodayHome.tsx` (`useOnlineStatus`), `Docs/SITE_SECURE_MASTER_BRIEF.md` | Web responsive PWA/browser works with offline detection banner; native Expo app and local offline mutation queue are not built. |

---

## D. Existing Pricing & Subscription Architecture

### 1. Canonical Source of Truth

- **Primary Config:** `packages/authz/catalog.json`
- **Frontend Consumers:** `packages/authz/src/public-pricing.ts` → `apps/web/src/lib/public-pricing.ts` (`InteractivePricingExperience.tsx`, `HomePricingTeaser.tsx`, `BillingUpgradeDialog.tsx`, `app/platform-path/plans.tsx`)
- **Backend Consumers:** `apps/api/app/authz/{catalog,pricing,limits,capabilities,usage}.py`, `apps/api/app/public_pricing.py`
- **Database Mirror Tables:** `public.plans`, `public.plan_features`, `public.plan_limits`, `public.plan_capabilities`, `public.capabilities`, `public.subscriptions`, `public.workspace_feature_overrides`, `public.billing_upgrade_requests`, `public.subscription_allocation_log` (`20261122160000`, `20261122170000`, `20261122190000`, `20261122190500`, `20261125140000`, `20261125141000`)

> **Rule Compliance:** All future pricing UI, onboarding recommendations, signup flows, and paywalls **must** read exclusively from `packages/authz/catalog.json` (via `public-pricing.ts` / `authz/pricing.py`) and database `subscriptions`. Do **not** create a second pricing config or hardcode prices.

### 2. Verified Plan Matrix (Exact Values from `packages/authz/catalog.json` + `20261122170000`)

| Attribute | `free` *(legacy `solo` alias)* | `pro` | `business` | `enterprise` |
|---|---|---|---|---|
| **Display Name** | Free | Pro | Business | Enterprise |
| **Monthly Price (before VAT)** | **₪0** | **₪129** *(Launch active: **₪99**)* | **₪349** | Custom (`null` — בהתאמה אישית) |
| **Annual Billing** | Not active (`@deprecated` in `public-pricing.ts`) | Not active | Not active | Custom |
| **Included Members (`max_members`)** | **1** | **2** | **5** | Unlimited (`0`) |
| **Extra Seats Allowed (`allows_extra_seats`)** | `false` | `true` | `true` | N/A |
| **Extra Seat Tier Pricing (before VAT)** | — | 1–2: **₪49** · 3–4: **₪39** · 5–9: **₪29** · 10+: **₪24** /seat | Same tiered schedule (`extra_seat_tiers`) | Custom |
| **Technicians Limit (`max_technicians`)** | `0` *(blocked via `field.technicians: false`)* | `0` *(blocked via `field.technicians: false`)* | Unlimited within `max_members + extra_seats` (`field.technicians: true`, `max_technicians: 0`) | Unlimited (`field.technicians: true`) |
| **Storage (`storage_gb`)** | **1 GB** | **10 GB** | **50 GB** | Unlimited (`0`) |
| **Monthly Quotes (`quota_quotes`)** | **10 / month** | Unlimited (`0`) | Unlimited (`0`) | Unlimited (`0`) |
| **Clients Limit (`quota_clients`)** | **30** | **150** | Unlimited (`0`) | Unlimited (`0`) |
| **Enabled Commercial Capabilities (10 keys)** | None (`all false`) | `quotes.alternatives`, `branding.custom_handover`, `comms.whatsapp`, `quotes.sales_tracking` | **All 10** *(Pro 4 + `field.technicians`, `field.dispatch`, `jobs.checklist`, `sites.dossier`, `service.reminders`, `quotes.profitability`)* | **All 10** |
| **Features (`catalog.json`)** | `core`, `crm`, `sales`, `catalog`, `quotes`, `projects`, `service`, `settings` | Same as `free` + `team`, `audit` | Same as `pro` + `inventory`, `fleet`, `ssp`, `workforce`, `finance`, `reports`, `automation`, `api` | Same as `business` + `accounting_documents`, `ai`, `branches` |

*Note on VAT & Billing Mode:* `billing_public.vat_note_he` states `"המחירים אינם כוללים מע״מ."`; `currency` is `"ILS"`; there is **no free trial** mechanism configured in DB/API (workspaces begin on `free` or receive manual beta overrides via `admin.py`).

### 3. Subscription Statuses & Billing Mechanics

- **DB `subscriptions` columns (`0008` + `20261125140000`):** `plan_key`, `status` (`trialing`, `active`, `past_due`, `canceled`, `manual`), `source` (e.g. `admin_override`), `override_expires_at`, `override_reason`, `current_period_end`, `extra_seats`, `locked_price_ils_before_vat`.
- **Current Enforcement (`authz/engine.py`, `limits.py`, `capabilities.py`):**
  - `ACTIVE_SUBSCRIPTION_STATUSES` in RLS (`0041`): `('trialing', 'active', 'manual')`.
  - No payment gateway, checkout session, webhook processor, automatic renewal, dunning, or self-serve cancellation/downgrade exists yet.
  - Upgrades work exclusively via `POST /api/v1/workspaces/{id}/billing/upgrade-requests` (`billing_upgrade_requests` table) → manual outreach → Platform Admin `PATCH /api/v1/admin/organizations/{id}/subscription` → logged in `subscription_allocation_log`.

### 4. Critical Pricing / Metering Inconsistencies Found

| # | Area | Exact Discrepancy | Impact |
|---|---|---|---|
| **1** | **Frontend → Onboarding** | `InteractivePricingExperience.tsx:255` writes `sessionStorage.setItem("ss_preferred_plan", planKey)` (never read); `/register?plan=...` excludes `enterprise`, ignores `?plan=` in `VerifyEmailPanel` redirect; `workspaces.py:185` + `create_workspace` SQL RPC reject/ignore non-`free` `plan_key`. | User selecting Pro/Business on `/pricing` lands on Free with zero memory of their intent and no automatic upgrade request or checkout path. |
| **2** | **`/usage` Quotes Count vs Enforcement** | `quotes.py:1605,2496` passes `since_iso=quotes_quota_since_iso()` (start of current UTC month). `team.py:225` calls `fetch_quotes_count(client, workspace_key)` **without** `since_iso`. | `/app/settings/billing` and Dashboard `UsageSnapshot` display **all-time** quotes against the monthly limit (`10` on Free), misleading users into thinking they hit their monthly cap. |
| **3** | **Seat Meters vs Seat Enforcement** | `limits.py:63-136` enforces `max_members + extra_seats` and `field.technicians`. `usage.py:219-243` (`seat_meters`) still reads legacy `seats_operator` & `seats_field` (`0` = `unlimited: true`!), ignoring `extra_seats`. | On Free/Pro, `users.tsx:95` evaluates `seats_field` as `unlimited`, letting users fill & submit a technician invite only to hit a 409 error; on Pro/Business with `extra_seats > 0`, seat ring/bar under-reports actual purchased capacity. |
| **4** | **`plan_features` DB vs `catalog.json` Drift** | Migration `20261122160000:50-56` copied `business` `plan_features` to `pro` (`fleet`, `ssp`, `workforce`, `inventory`, etc.), whereas `catalog.json` omits those features from `pro`. Meanwhile `my_workspace_entitlements` RPC (`0041`) reads DB `plan_features`. | A `pro` workspace provisioned in DB receives `business`-level `features[]` from `GET /auth/session` (unless explicitly overridden off), unlocking UI nav/routes that `catalog.json` intends for `business`! |
| **5** | **Capability 409 Handling** | `lib/plan-quota.ts` translates `PLAN_LIMIT_REACHED` by `resource`, omitting `resource === "capability"` (returns generic fallback instead of rich upgrade prompt linking capability → target plan). | Suboptimal contextual upgrade prompt when blocked by `quotes.alternatives`, `field.technicians`, `branding.custom_handover`, etc. |
| **6** | **Backend `GET /api/v1/public/pricing` vs Frontend `public-pricing.ts` Payload Drift** | `packages/authz/src/public-pricing.ts` removed annual math (`@deprecated`, `annual_bonus_months: 0`) and exposes `pro_launch_active`, `extra_seat_tiers`, `display_monthly_ils_before_vat`, `regular_monthly_ils_before_vat`, and `allows_extra_seats`. Meanwhile `apps/api/app/public_pricing.py:33-67` still returns `annual_bonus_months: 2` and `annual_monthly_ils_before_vat` while omitting `pro_launch_active`, `extra_seat_tiers`, and launch price fields. | Any future API consumer or mobile/onboarding view reading `/api/v1/public/pricing` receives outdated annual fields instead of `₪99` launch pricing and tiered seat pricing! |
| **7** | **Annual vs Monthly Copy** | `Docs/SITE_SECURE_MASTER_BRIEF.md` mentioned annual toggle ("שנתי = חודשיים מתנה"), while live `catalog.json`, `public-pricing.ts` (`@deprecated`), and `InteractivePricingExperience.tsx` explicitly moved to **monthly-only pricing** (`"מוצג מחיר חודשי בלבד"`). | Must confirm with product owner whether monthly-only remains permanent before adding/omitting an annual toggle in redesign. |

---

## E. Current UI/UX Assessment

### What Works Well

- **High-Trust Auth Visual Tone:** `.auth-shell` / `.auth-premium` (`#070b12` canvas, crisp typography, password strength indicator, keyboard-accessible inputs, `AuthBrandPanel` product flow) projects technical authority.
- **Role-Adaptive Ops Architecture:** Separating Manager/Owner (`OpsDashboard`), Observer (`ObserveDashboard`), and Field Technician (`TodayHome`) prevents field technicians from drowning in financial KPIs.
- **Honest Micro-Copy:** Explicit prevention of fake payment claims (`BillingHonestyNote.tsx`), fake WhatsApp delivery receipts (`QuoteSentHonesty.tsx`), and fake testimonials.
- **Lottie Discipline:** `lottie_light` SVG renderer with `IntersectionObserver` pause-when-hidden and `prefers-reduced-motion` static frame fallback (`LottieAnimation.tsx`).

### Major UI/UX Gaps & Technical Debt

1. **Four Disconnected CSS/Token Universes & 30.5k-Line CSS Monolith:**
   - `packages/design-system/src/tokens.css` defines `--color-*` + unused `--color-premium-canvas` (`#f6f5f3`).
   - `apps/web/src/styles/marketing-enterprise.css` (2,310 lines) defines completely separate `--mkt-*` variables (`#080e1b`, `#2563eb`, `12px`/`16px` radii vs `6px`/`8px` in `tokens.css`).
   - `apps/web/src/styles.css` is **30,490 lines** combining Tailwind v4 imports with 20+ chronological override layers (`Dashboard V3`, `Phase 1B.1`, `Phase 1B.2.1`, `Phase 1B.4.2`, `Quote Builder Kai desktop polish`, `Guided workspace P0`, `Guided V1`, `Overview: no hero card`, `Reduce bordered-panel dependence`, `Dashboard zoning polish`) plus `.platform-home`, `.auth-*`, `.ops-*`, `.field-*`, `.ss-*`, `.mcc-*`, `.public-*` — making style changes brittle without modular extraction.
2. **Marketing Site Lacks Visual Depth & Differentiation:**
   - Currently relies heavily on plain white/slate text cards (`.mkt-card`) and code-drawn mock bars (`DemoDashboard`, `PlatformExplorer`). Missing: authentic interactive product visual showcase (quote alternatives, field checklist/signature, site dossier), mobile technician showcase section, intelligent/AI capabilities showcase (honestly framed), subtle architectural/network canvas backdrop, and animated workflow transitions.
3. **Mobile Guidelines Non-Compliance (`docs/design/mobile-guidelines.md`):**
   - `app-nav.ts:545-566` (`bottomNav()`) outputs up to **5 tabs** (`בית · לקוחות · עבודה · משימות · עוד`), directly violating guideline #5 ("עד 4 לשוניות").
   - Core desktop modules (`QuoteBuilder`, `SiteDossier`, `Settings` 19 sub-routes) remain dense on `390px` viewports compared to `TodayHome` and `MobileMoreSheet`.
4. **Forced Launch Screen Lag (`apps/web/src/routes/app/route.tsx:48-58`):**
   - `authLaunchSequence({ workspaceMs: 380, readyMs: 340 })` adds an artificial **720ms+ blocking splash screen** on every fresh mount of `/app`, `/login`, `/register`, and `/onboarding` even when session & workspace data are already resolved.
5. **Broken Onboarding Continuation & UX Traps:**
   - `OnboardingSoloSetup` stores step state in component memory (`useState`) and active flag in `sessionStorage`, asks for business name & VAT again right after workspace creation, cannot go backwards, and offers no "Skip for now" on payment terms, customer, or quote steps.
6. **Fragmented Settings Navigation:**
   - 19 routes under `/app/settings/*` (`general`, `company`, `billing`, `billing/usage`, `plan` [redirect], `users`, `roles`, `quotes`, `pdf-templates`, `numbering`, `sites`, `system`, `products`, `notifications`, `profile`, `security`, `audit`) create cognitive overload for small 1–5 person businesses.

---

## F. Proposed Design Direction

Unify marketing, auth/onboarding, and core application under **one shared semantic token layer** extending `packages/design-system/src/tokens.css` (do not discard working `@site-secure/ui` components):

### 1. Color Palette & Surface Hierarchy

| Surface Context | Token Role | Recommended Value (Aligned to Existing Brand) | Notes |
|---|---|---|---|
| **Marketing / Auth Dark Canvas** | `bg-0` / Deep Navy | `#070b12` – `#080e1b` | Unifies `.auth-root` (`#070b12`) and `.mkt-bg` (`#080e1b`) into a single deep security-navy canvas. |
| **Dark Elevated Surface / Card** | `bg-1` / `bg-2` | `#0d131d` / `#131c2b` | Replaces ad-hoc `#111827` / `#17243a` hardcoded hexes in `marketing-enterprise.css`. |
| **App Light Canvas & Surfaces** | `bg-0` / `bg-1` / `bg-2` | `#eef1f5` / `#ffffff` / `#f8fafc` | Keeps existing high-legibility operational contrast for outdoor/office viewing. |
| **App Dark Mode (Graphite)** | `.dark` | `#0b0d10` / `#11151a` / `#171c22` | Already defined in `tokens.css:103-133`; retain. |
| **Primary Brand Accent** | `action` | `#0b6bcb` (App/Auth) · `#2563eb` / `#3b82f6` (Marketing dark highlight) | Standardize hover/focus/glow derivatives in `tokens.css` so CTAs match across `/` → `/register` → `/app`. |
| **Semantic Status Colors** | `success` / `warning` / `danger` / `info` / `tech` / `analytics` | Keep `tokens.css` (`#067647`, `#b54708`, `#b42318`, `#0b6bcb`, `#0e7490`, `#6d5ae8`) | Preserves WCAG AA contrast across light & dark modes. |

### 2. Typography & Scale (`Heebo` + `Inter` + `JetBrains Mono`)

- **UI & Marketing Body (Mobile/Desktop):** `16px–17px` base in forms/inputs/marketing copy (`docs/design/mobile-guidelines.md` mandates `≥ 17px` body/input font size on ≤768px to avoid iOS zoom and improve outdoor readability); `14px` compact table cells on desktop only (`≥1024px`).
- **Display & Headings:**
  - Marketing H1: `clamp(2.25rem, 3.8vw + 1rem, 3.75rem)`, weight `800`, line-height `1.1`, tracking `-0.03em`.
  - Section H2: `clamp(1.5rem, 1.5vw + 1rem, 2.25rem)`, weight `750`, line-height `1.2`.
  - App Page Title (`PageHeader`): `1.5rem–1.75rem`, weight `700`.
- **Tabular / Technical Metadata:** `.ltr-meta` (`Inter` / `JetBrains Mono`, `dir="ltr"`, `font-variant-numeric: tabular-nums`) mandatory for phone numbers, SKUs, currency (`₪`), timestamps, quote numbers, and IP/MAC strings.

### 3. Spacing, Radii & Elevation

- **Spacing Scale:** Keep Tailwind 4px base (`--spacing: 4px`), standardized section rhythm (`48px` mobile / `80–96px` desktop on marketing; `16px–24px` card padding in app).
- **Border Radius Standardization:**
  - Controls / Inputs / Standard Buttons: `8px`–`10px` (unifying `--radius-control: 6px` and `12px` marketing inputs).
  - Cards / Panels: `12px`–`16px` (`--radius-panel` / `--radius-comfortable`).
  - Marketing Showcase Containers & Modals / Sheets: `16px`–`20px`; Pill CTAs: `999px` (`--radius-pill`).
- **Shadows:** Flat hairline border (`1px solid var(--color-border)`) + crisp 1px top highlight (`--shadow-card`) inside dense operational views; soft ambient elevation (`--shadow-popover`) reserved exclusively for modals, bottom sheets, dropdowns, and marketing product frames.

### 4. Component Reuse & Standardization Strategy (`packages/ui`)

| Component | Current Status | Action Needed |
|---|---|---|
| `Button` (`primary`, `secondary`, `ghost`, `danger`, `pill`) | Strong, accessible, loading state + `min-h-11` (`44px`) | Bump mobile/touch CTA default height or comfort variant to `min-h-12` (`48px`) to satisfy `mobile-guidelines.md`; eliminate raw `<button className="mkt-btn">` duplication where appropriate or wrap cleanly. |
| `Input`, `Select`, `Textarea`, `FieldShell` | Supports `default` & `comfortable` appearances | Enforce `text-[17px]` on mobile (`<768px`) globally inside `FieldShell` / `Input` / `Select`. |
| `Modal` & `Drawer` | Native `<dialog>` + Portal Drawer | Extend `packages/ui` with a shared **`BottomSheet`** primitive (currently only `MobileNavSheet` exists in `apps/web` for nav) so mobile actions (`QuoteQuickAdd`, `BillingUpgradeDialog`, confirmations) convert seamlessly to bottom sheets at `≤768px`. |
| `Table` | Basic HTML table styling | Add responsive `stackOnMobile` / card-list pattern so admin & billing/quote tables don't break `390px` viewports. |
| `EmptyState`, `ErrorState`, `Skeleton`, `ToastViewport` | Good primitives, underused across routes | Replace ad-hoc `<p>{he.loading}</p>` / custom empty divs (e.g., `service/index.tsx`, `admin/billing-requests.tsx`, `analytics.tsx`) with standardized `Skeleton` and actionable `EmptyState` components. |
| `CommandPalette`, `AppBottomNav`, `MobileMoreSheet` | Works well; `bottomNav` has 5 items | Reduce `bottomNav()` to **4 primary slots** per role (`היום/לוח בקרה` · `הצעות/עבודות` · `לקוחות` · `עוד`), moving `משימות` into `עוד` / Command Center quick nav. |

---

## G. Landing Page Blueprint

**Target Audience:** Security camera installers, alarm & access-control technicians, intercom/network/low-voltage integrators, and installation company owners in Israel.  
**Design Rules:** RTL-first Hebrew, deep navy (`#080e1b`) alternating with crisp high-contrast light/slate sections, interactive live UI previews, zero invented customers/testimonials/metrics, pricing wired to `packages/authz/catalog.json`.

### 12-Section Structure

| # | Section | Purpose | Content & Truth Constraint | UI Structure | Recommended Interaction | Animation Idea | Primary / Secondary CTA | Responsive Behavior |
|---|---|---|---|---|---|---|---|---|
| **1** | **Hero** | Communicate immediate value proposition in <5s & drive signup/exploration | Kicker: `SITE SECURE`; H1: "מהסיור באתר ועד תעודת המסירה, הכל במקום אחד ובעברית"; Subtitle covering CCTV planning, quotes, field work & site dossiers | Asymmetric 2-col RTL split (`text` start, interactive `Command + Quote` UI stage end) over deep navy atmospheric grid | Live KPI switcher & mode pill (`סיור → הצעה → שטח`) inside hero UI preview | Subtle animated SVG network/grid pulse behind stage; smooth GPU fade-up on mount; zero 3D bloat | Primary: `התחילו בחינם` (`/register?plan=free`) · Secondary: `ראו איך זה עובד` (`#workflow`) | Desktop 2-col 50/50; Tablet stacked centered; Mobile (`390px`) single-col, CTA full-width `48px+`, compact interactive stage |
| **2** | **Problem / Pain Points** | Mirror daily chaos of installers & create urgency | 4 concrete field/office pains: scattered Excel quotes, field photos lost in WhatsApp, finished jobs forgotten before billing, zero site history on service calls | 2×2 or 4-card contrast grid with before/after status chips | Clicking/tapping a pain card reveals how SITE SECURE eliminates that exact bottleneck | Staggered `IntersectionObserver` scroll reveal (`translateY(16px)` → `0`, `100ms` stagger) | Subtle anchor link to `#solution` | Desktop 4-col/2×2; Mobile horizontal snap-strip or compact vertical stack |
| **3** | **Product Solution** | Position SITE SECURE as one unified vertical OS instead of generic CRM | Core promise: built specifically for security/low-voltage workflows (Hebrew, ILS, VAT, NVR/PoE, Handover, Site Dossier) | Clean light section with split narrative + architectural flow ribbon | Toggle between roles (`בעל עסק` / `מנהל עבודה` / `טכנאי שטח`) updating what each persona gets | Smooth cross-fade state transition when switching persona view | `גלו את המודולים` (`#modules`) | Desktop split; Mobile segmented pill selector (`48px` tap targets) |
| **4** | **Main Modules** | Present live capabilities honestly without marketing fluff | 6–8 core modules (`לידים ופניות`, `תכנון ובונה הצעות`, `פרויקטים והתקנות`, `טכנאים וצ'קליסט`, `תיק אתר ואחריות`, `קריאות שירות ותזכורות`) — clearly tagging Business+ items (`טכנאים`, `שיבוץ`, `תזכורות שירות`) | Interactive Bento / Explorer grid (`PlatformExplorer` upgraded with Lucide icons & real module cards) | Tab/card selection dynamically updates right-hand live mock detail stage | Shared indicator slide + micro-hover elevation (`translateY(-2px)`) | Deep link to `/product#<module>` or `/pricing` | Desktop 2-col explorer; Mobile accordion or scrollable pill tabs + stacked stage |
| **5** | **Product Showcase** | Prove product maturity visually without fake stock photos | 4 interactive tabs showcasing **real product workflows**: (1) אשף CCTV & חישוב NVR/PoE/HDD, (2) חלופות "ועד בית" (בסיסי/מומלץ/מתקדם) + וואטסאפ, (3) צ'קליסט לפי מיקום וחתימת לקוח, (4) תעודת מסירה במותג המתקין ותיק אתר | Full-width dark-navy interactive "app frame" with tab bar + live sub-preview + integrated CCTV quick-storage preview | Users click through tabs, toggle quote alternatives, or adjust camera count/days slider | Smooth height/opacity tab transition (`240ms cubic-bezier`) + animated chart/progress bars | `נסו את מחשבון האחסון המלא` (`/tools/cctv-storage`) / `פתחו הצעה ראשונה` (`/register`) | Desktop wide frame; Mobile compact tabs + simplified interactive preview card |
| **6** | **Workflow Visualization** | Show end-to-end continuity (no re-typing data) | 6–9 stage linear lifecycle (`ביקור וסיור` → `תכנון CCTV` → `הצעה עם חלופות` → `אישור וחתימה` → `פרויקט ועבודה` → `צ'קליסט ומסירה` → `תיק אתר ושירות`) | Interactive connected timeline (`HomeHowItWorks` evolved into visual step-connector + live artifact preview card) | Click any step or use Next/Prev; step displays exact data inherited from previous step (e.g. camera placements → checklist → installed equipment) | Animated progress rail line connecting nodes left/right in RTL | `התחילו את התהליך בחינם` (`/register`) | Desktop horizontal step rail; Tablet 3×2 grid; Mobile swipeable/stepped card with `48px` Next/Prev controls |
| **7** | **Mobile Experience** | Highlight that technicians actually love using it on roofs & ladders | Field technician reality: Today screen (`היום`), one-tap job status, camera capture (`capture="environment"`), location checklists, digital signature, offline status notice | Dark-navy split: RTL Hebrew phone frame mockup on one side + 4 scannable field capabilities on the other | Interactive phone preview toggle (`רשימת היום` / `צ'קליסט מצלמות` / `חתימה ומסירה`) | Subtle parallax/float entrance on device frame (disabled under `prefers-reduced-motion`) | `פתרונות לטכנאים וחברות` (`/solutions/technicians`) | Desktop 2-col; Mobile phone preview centered (`max-width: 280px`) above capability list |
| **8** | **AI & Smart Engineering Capabilities** | Showcase technical edge **with strict honesty** | **Available Today (Deterministic Engineering Engine):** automatic bitrate, HDD TB packing, NVR channel tiering, PoE wattage budgeting, 3-tier quote alternatives generation, low-margin warning, and automatic 60/14-day warranty reminders. **Roadmap (`SENTINEL AI`):** smart site notes summarization & predictive quoting (clearly labeled *"מתוכנן / בפיתוח"* — zero false AI claims) | Split light/dark showcase contrasting live deterministic inputs/outputs vs clearly badged upcoming SENTINEL layer | Interactive "live engineering calculation" mini-simulator showing real `cctv-sizing` math (`8 מצלמות 4MP · 14 ימים → HDD + NVR + PoE`) | Animated calculation readout numbers (`requestAnimationFrame` count-up, instant under reduced motion) | `למחשבון ה-CCTV המלא` (`/tools/cctv-storage`) | Desktop 2-col; Mobile vertical stack with crisp sliders (`min-height: 44px`) |
| **9** | **Pricing** | Convert high-intent visitors using exact canonical pricing | Direct embed of `catalog.json` plans (`Free ₪0`, `Pro ₪129 / ₪99 השקה`, `Business ₪349`, `Enterprise`), VAT-excluded note, extra-seat tier calculator, optional Plan Finder | 4-card grid + compact summary + link to full `/pricing` comparison matrix | Plan selection updates active details + extra seat slider; clicking CTA carries **`?plan=<key>`** to `/register?plan=...` (or `/contact?topic=enterprise`) | Card border glow + smooth highlight on active plan | Per-plan CTA (`התחילו בחינם` / `התחילו ב-Pro` / `התחילו ב-Business` / `דברו איתנו`) + `להשוואה המלאה` (`/pricing`) | Desktop 4-col; Tablet 2×2; Mobile 1-col stack (Featured Pro/Business clear without crowding) |
| **10** | **FAQ** | Remove final sales, security, billing & onboarding objections | 8 verified questions: tenant isolation, no credit card required on Free, mobile field support, multi-technician plan (`Business`), Hebrew/ILS/VAT, manual beta upgrade / PayPlus transparency, cancellation, data export/import | Accessible accordion (`<button aria-expanded>` replacing bare `<details>` for smoother animation & focus styles) | Single or multi-open accordion with smooth height transition | Rotating chevron (`180deg`, `200ms`) + smooth panel reveal | Contextual link inside answers (`/legal/security`, `/pricing`) | Single column max-width `768px` across all viewports; `48px+` tap rows |
| **11** | **Final CTA** | Capture both self-serve signups & guided demo leads | Headline: "מוכנים לסדר מהסיור ועד המסירה?" Left: instant Free account CTA + demo path; Right: existing `DemoRequestForm` wired to `POST /api/v1/public/beta-signups` | Deep navy split banner (`CTAs` + `Lead Form` card) | Inline validation + instant confirmation status without page reload | Subtle glow aura behind primary CTA button | Primary: `פתיחת חשבון חינם` (`/register`) · Secondary: `תיאום הדגמה` (form submit) | Desktop 2-col; Mobile single column with generous `17px` form inputs |
| **12** | **Footer** | Legal compliance, secondary navigation, Aegis Spectra identity | Existing `MarketingFooter` links (`מוצר`, `פתרונות`, `מחירון`, `מחשבון אחסון`, `אודות`, `צור קשר`, `מרכז ידע`, `תנאי שימוש`, `פרטיות`, `ביטול`, `נגישות`, `אבטחת מידע`), honest `[להשלמה]` completion tracked for company registration details | 4-column dark footer matching `#070b12` | Clean keyboard navigation + WhatsApp/contact link when configured | Minimal hover underline/color transitions | `/register` & legal links | Desktop 4-col; Tablet 2×2; Mobile stacked links (`≥44px` spacing) |

---

## H. Authentication Blueprint

### 1. Current Gaps & Fixes Needed

| Area | Current Implementation (`apps/web`) | Required Upgrade |
|---|---|---|
| **Signup (`/register`)** | `RegisterForm.tsx` validates `fullName`, `email`, `password`, `confirm` + `PasswordStrength`; displays static banner for `?plan=`. **No Terms & Privacy checkbox.** **Does not detect Supabase's silent obfuscated response when registering an existing email** (if `enable_confirmations = true`, Supabase returns `{ user: { identities: [] }, session: null }` with no error!). | 1. Add mandatory **Terms & Privacy acceptance checkbox** (`תנאי השימוש ומדיניות הפרטיות`, linking in new tab to `/legal/terms` and `/legal/privacy`) — store consent timestamp/version in `user_metadata` and/or `profiles`.<br>2. Detect `data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0` → show clear Hebrew inline guidance (`"כבר קיים חשבון עם כתובת זו — התחברו או אפסו סיסמה"`) with direct `/login` link preserving `?plan` & `?next`.<br>3. Accept `?plan=free|pro|business|enterprise` (if `enterprise` arrives at `/register`, either redirect cleanly to `/contact?topic=enterprise` or save intent & guide).<br>4. Persist `intent = { plan, next, source }` both in URL search params and durable auth-intent storage (`localStorage` TTL 24h + `user_metadata.intended_plan`) so email verification links **never** lose it. |
| **Login (`/login`)** | Supports Email+Password, SSP Unit Code, Remember-me (`remember-device.ts`), Show/Hide password (`PasswordField`), Forgot Password link. | 1. Preserve `?plan=` and `?next=` when toggling between `/login` and `/register`.<br>2. Expand `sanitizeNextPath` in `auth-routes.ts` carefully: allow whitelisted internal app/onboarding/pricing paths (never `//` or external URLs) alongside `/invite/<token>` and `/portal/invite/<token>`.<br>3. Eliminate artificial `720ms` sleep in `authLaunchSequence` (`app/route.tsx`, `login.tsx`, `register.tsx`); render workspace immediately when `session` is hydrated (show skeleton only while real network call is pending). |
| **Email Verification (`/verify-email`)** | Displays target email, offers Resend button (`supabase.auth.resend`), links back to `/login`. | 1. Build `signupVerifyRedirectUrl({ next, plan })` pointing to `/auth/callback` or `/login?next=...&plan=...` (whitelisted in Supabase `Redirect URLs` wildcard/paths).<br>2. Add `onAuthStateChange` / focus listener on `/verify-email` so if the user verifies in another browser tab, the open `/verify-email` tab detects active session and routes automatically into `/onboarding` (preserving `plan`).<br>3. Add "שינוי כתובת אימייל" / "חזרה להרשמה" clarity and 60s resend cooldown countdown matching Supabase rate limits. |
| **Password Recovery (`/forgot-password` & `/reset-password`)** | Works well; `reset-password` signs out after update and routes to `/login`. | Preserve `next` / show `"הסיסמה עודכנה בהצלחה"` confirmation banner (`?msg=...`) on `/login` after redirect so user understands why they are signing in again. |
| **OAuth (Google / Microsoft)** | **Not configured** in `supabase/config.toml` or `apps/web/src`. | Keep **out of scope until explicitly approved** (listed in Section U). If enabled later, plug into `/auth/callback` route which enforces `landingPathForSession()` → `/onboarding` for first-time OAuth users (where `full_name` may come from provider metadata). |

### 2. Plan Intent Persistence Contract (`Pricing → Register → Verify → Onboarding → Workspace`)

To guarantee zero loss of commercial intent across refreshes, email verification links, tab switches, or login redirects:
1. **Capture on Pricing / Landing (`InteractivePricingExperience` / `HomePricingTeaser`):** Validate `plan ∈ {free, pro, business, enterprise}` and optional `seats` integer against `catalog.json`. Route `enterprise` to `/contact?topic=enterprise` (or save intent + offer contact); route `{free, pro, business}` to `/register?plan=<key>&seats=<n>`.
2. **Persist Across Unauthenticated Auth Steps:** Write a compact, TTL-bound (24h) `ss_signup_intent = { plan_key, extra_seats, source_path, cctv_draft_present, updated_at }` into `localStorage` (survives opening verification link in a new browser tab, unlike `sessionStorage`!) **and** keep `?plan=<key>&seats=<n>` in URL query params across `/register` ↔ `/login` ↔ `/verify-email` AND embedded in `signupVerifyRedirectUrl({ next, plan, seats })` + Supabase `options.data.intended_plan_key`.
3. **Hydrate Server-Side on Session Start:** Once authenticated, `/onboarding` (and `/api/v1/me/onboarding-draft`) merges `user_metadata.intended_plan_key` + query param + local intent into `profiles.onboarding_draft.intended_plan_key` on the server — and preserves `public_cctv_draft` (`ss.public-cctv-sizing-draft` in `lib/public-cctv-draft.ts`) so the user's first quote can pre-populate right after onboarding!
4. **Enforce Server Authority on Workspace Creation:** Client plan intent **never** grants paid entitlements directly (`workspaces.py` keeps server authority). Instead, Step 7 reads `intended_plan_key`, highlights the plan + tailored recommendation from `catalog.json`, creates the workspace on `free` (while PayPlus is inactive) alongside a pre-filled `billing_upgrade_requests` record, or routes to PayPlus Checkout in the future billing phase.

### 3. Auth Routing Decision Rules (Post-Authentication)

After any successful login, email verification callback, or registration with immediate session:
1. Check `session_error` / `ACCOUNT_INACTIVE` → sign out & show error on `/login`.
2. Check **invitations first**: if valid `next` matches `/invite/<token>` or `/portal/invite/<token>` → route to `next` immediately so invited users join the existing team instead of accidentally creating a second workspace!
3. Check **portal-only hybrid accounts**: if user has Portal access and no workspace (`!has_workspace && has_portal`) → `/portal`; if both → `/portal/choose`. (Uses `resolveAuthDestination` / portal session detection).
4. Check **onboarding state** (server-authoritative — see Section I):
   - No workspace (`!has_workspace`) → `/onboarding` (preserving `plan`).
   - Has workspace where `onboarding_status !== 'completed'` AND user is `owner` → `/onboarding` (resumes at exact saved step!).
   - Wait: invited members (`technician`, `sales`, `manager`, `administrator`, `viewer`) join an **already configured workspace** → they bypass business setup onboarding and enter `/app/today` (field) or `/app/dashboard` (office), or `/platform` if multi-workspace/non-Site-Secure.

---

## I. Onboarding Blueprint

### 1. Business Goals & Principles

- Replace the current split (`OnboardingForm` + `sessionStorage`-locked `OnboardingSoloSetup`) with a **single unified, server-persisted, resumable, back-navigable 8-step wizard** on `/onboarding`.
- Support **one-click mobile completion** (48px touch targets, ≥17px inputs, progressive disclosure, skip optional configuration without trapping the user).
- Store real business configuration directly into `workspaces`, `workspace_settings`, and an explicit onboarding state record.

### 2. Proposed 8-Step Flow & Data Mapping

| Step | Title & Purpose | Fields & Controls | Mandatory vs Optional | How It Influences Product / Workspace |
|---|---|---|---|---|
| **1. Welcome** | **ברוכים הבאים ל-SITE SECURE** — Set expectations ("התאמה אישית של סביבת העבודה תיקח כ־2 דקות"), confirm user name if missing from signup/OAuth | Summary cards of what will be set up; `full_name` input **only if** `profile.full_name` is empty | `full_name` mandatory if empty; step itself is 1-tap `מתחילים` | Ensures personal greeting in `DashboardCommandHero` and accurate audit identity; eliminates redundant profile screen when signup already captured `full_name`. |
| **2. Business Specialties** | **תחומי הפעילות שלכם** — Multi-select specialty chips (`תחומי התמחות`) | Multi-select toggle cards: מצלמות אבטחה (CCTV), מערכות אזעקה, בקרת כניסה, אינטרקום, תקשורת ורשתות, מתח נמוך, בית חכם, גילוי אש, מולטימדיה, אחר (`other_text`) | **Mandatory:** ≥ 1 selection | Persisted in `workspace_settings.onboarding.specialties` (and primary mapping to `workspaces.business_type` for backward compatibility). Pre-selects relevant starter catalog items / quote templates & activates CCTV quick-wizard emphasis when CCTV is selected. |
| **3. Business Size** | **גודל העסק והצוות** — Determine current team size & immediate invite need | Single-select cards: `עצמאי (טכנאי יחיד)`, `2–3 עובדים`, `4–10 עובדים`, `11–25 עובדים`, `25+ עובדים`; plus numeric stepper: *"כמה משתמשים צפויים להתחבר בחודש הקרוב?"* (`1–50+`) | **Mandatory:** size band; initial seats count defaults from band (editable) | Feeds **Step 7 Plan Recommendation** directly (e.g., `1` → Free/Pro; `2` → Pro; `3–5` → Business; `6+` → Business + extra seats or Enterprise) and shapes First-Time Dashboard checklist (hides "Invite team" priority for solo operators unless toggled). |
| **4. Work Type** | **אופי העבודה השוטפת** — Identify commercial & field mix | Multi-select cards: `התקנות ופרויקטים קטנים`, `שירות, תיקונים וקריאות`, `פרויקטים גדולים ומכרזים`, `מכירת ציוד`, `חוזי תחזוקה ושירות שנתי` | **Mandatory:** ≥ 1 selection | Stored in `workspace_settings.onboarding.work_types`. Tailors initial dashboard quick-actions/checklist priority (e.g., Maintenance contracts highlights warranty/service reminders; Large projects surfaces Site Dossier + Project pipeline; Equipment sales highlights Catalog). |
| **5. Business Profile** | **פרטי העסק למסמכים והצעות מחיר** — Eliminate duplicate VAT/name entry from old setup | `business_name` (Workspace & commercial display name), `phone` (business phone, `dir="ltr"`), `business_email` (`dir="ltr"`), `country` (`IL` default), `city`, `address` (optional), `logo` uploader (optional — uses existing `POST /company-profile/logo-upload` signed URL or deferred), `business_number` / ח.פ. (optional) | **Mandatory:** `business_name`, `phone` (or `business_email`), `country`.<br>**Optional (skippable):** `city`, `address`, `logo`, `business_number` | Creates/updates `workspaces` (`name`, `country_code`) and `workspace_settings.branding` (`displayName`, `phone`, `email`, `city`, `addressLine1`, logo). **Only creates the workspace cleanly here or atomically at Step 5/6** (see State Architecture below) so empty orphan workspaces are avoided! |
| **6. Workspace Preferences** | **העדפות עבודה ומסמכים** | `language` (`he` / RTL locked or future `en`), `currency` (`ILS ₪`), `timezone` (`Asia/Jerusalem` default selectable), `vat_percent` (`18%` default), `date_format` (`DD/MM/YYYY`), `units` (`metric` — meters/TB), `payment_terms` (optional quick preset chips e.g. `שוטף + 30`, `מקדמה 40% + יתרה במסירה`, or skip — **fixes the old `paymentTermsReady` bracket trap!**) | **Mandatory:** `language`, `currency`, `timezone`, `vat_percent` (all pre-filled with Israeli defaults so user confirms in 1 tap).<br>**Optional:** `payment_terms`, `date_format` | Updates `workspaces` (`timezone`, `vat_percent`, `country_code`) and `workspace_settings` (`localization`, `taxes`, `quotes.payment_terms`). |
| **7. Plan Selection & Confirmation** | **בחירת מסלול** — Connect pricing funnel with business reality | Pulls live plans from `packages/authz/catalog.json` (`Free`, `Pro`, `Business`, `Enterprise`). Highlights 1 recommended badge (*"מומלץ לפי הנתונים שהזנת"*) derived transparently from Step 2–4 (e.g., team size > 2 or field technicians/maintenance → `Business`; 1–2 users wanting quote alternatives/WhatsApp → `Pro`; Solo starter → `Free`), **never locking out other plans**. If user entered via `/register?plan=pro`, pre-selects `pro` (with note if team size exceeds Pro). Shows honest Beta / No-Checkout notice (`BillingHonestyNote` semantics) until PayPlus ships. | **Mandatory:** explicit confirmation of selected plan (`free` initializes immediately; `pro`/`business`/`enterprise` records `billing_upgrade_requests` + `intended_plan_key`, starts workspace on `free` with clear status until admin activation or future PayPlus checkout) | Preserves selected plan (`intended_plan_key`), calculates estimated extra seats (`BillingUpgradeRequestIn`), prevents broken promises of instant paid activation without payment. |
| **8. Setup Complete & Initialization** | **הכל מוכן!** — Finalize workspace & transition cleanly to First-Time Dashboard | Summary of configured workspace name, active plan, defaults (VAT/Currency), seeded starter catalog/templates confirmation, optional one-click **"התחילו בהצעה ראשונה"** or **"כניסה ללוח הבקרה"** (`LottieAnimation name="success"`) | Completion action | Calls `POST /api/v1/workspaces/{id}/onboarding/complete`, verifies server state, transitions cleanly into `/app/dashboard?welcome=1`. |

### 3. Onboarding Data & State Architecture (Server-Authoritative)

**Do NOT store onboarding progress in `sessionStorage`.** Instead, extend the existing backend safely:

1. **Where to Store State:**
   - **Pre-Workspace Draft (Steps 1–4, before workspace exists OR in `profiles`):**
     Add a JSONB column `profiles.onboarding_draft` (with `updated_at`, `intended_plan_key`, `step_key`, `payload`: `{ specialties, team_size, initial_users, work_types, business_profile, preferences }`). Because `profiles` is already keyed to `auth.uid()` with strict self-RLS (`0003_profiles.sql`), a user who registers on desktop, verifies email on mobile, and resumes onboarding keeps 100% of their progress.
   - **Workspace-Level Completion (Steps 5–8):**
     Add `workspaces.onboarding_completed_at timestamptz NULL` and `workspaces.onboarding_metadata jsonb NOT NULL DEFAULT '{}'::jsonb` (or store structured onboarding data in `workspace_settings` + `workspaces.onboarding_completed_at` — checking existing workspaces created prior to this feature should treat legacy workspaces with `created_at < migration` OR existing `quotes/customers` as `completed` via backfill so **existing users are never forced back into onboarding**!).
2. **Preventing Duplicate Workspace Creation:**
   - Support an **idempotency key** (`onboarding_workspace_nonce` / `Idempotency-Key` header via existing `public.idempotency_keys` table `0022_audit.sql`) on `POST /api/v1/workspaces` (or `POST /api/v1/onboarding/initialize-workspace`).
   - Additionally, if the authenticated user already has an incomplete owned workspace (`onboarding_completed_at IS NULL`) and submits Step 5 again after pressing "Back", **update (`PATCH`) that workspace** instead of calling `create_workspace` a second time!
   - Keep `create_workspace` RPC atomic (`workspaces` + `workspace_settings` + `workspace_counters` + `workspace_memberships` + `subscriptions` + `seed_workspace_defaults`). Move `seed_workspace_roles` & `seed_workspace_pdf_templates` and optional starter catalog seeding into the initialization endpoint so Step 8 completes with deterministic readiness.
3. **Navigation, Resumability & Backwards Steps:**
   - `GET /api/v1/auth/session` (`apps/api/app/routers/auth.py`) extends `ProfileOut` + `MembershipOut` to return `onboarding: { status: "not_started" | "in_progress" | "completed", current_step, intended_plan, draft }` and per-membership `onboarding_completed: boolean`.
   - Every step transition (`הבא` / `הקודם` / `שמור והמשך אחר כך`) persists via `PATCH /api/v1/me/onboarding-draft` (Steps 1–4 before workspace exists) or `PATCH /api/v1/workspaces/{id}/onboarding` (Steps 5–8 after workspace exists).
   - **Idempotent Workspace Initialization:** `POST /api/v1/workspaces` (or `POST /api/v1/onboarding/initialize-workspace`) accepts an optional `Idempotency-Key` header backed by existing `public.idempotency_keys` (`0022_audit.sql`) **and** checks if the owner already holds an incomplete workspace (`onboarding_completed_at IS NULL`); double-clicking or going Back to Step 5 patches the same workspace instead of creating a duplicate.
   - **Back navigation** works freely across Steps 1–7 (even after workspace creation at Step 5, going back to Steps 2–4 updates `onboarding_metadata` and recalculates Step 7 recommendation).
4. **Server-Side Enforcement:**
   - Backend API enforces step validation with Pydantic schemas (e.g., valid `specialties`, `team_size`, `vat_percent` `0..100`).
   - `POST /api/v1/workspaces/{id}/onboarding/complete` verifies required fields exist (`workspace.name >= 2 chars`, `business_type`/`specialties`, `vat_percent`, `timezone`, caller is `owner`) before stamping `onboarding_completed_at = now()`, recording audit event `workspace.onboarding_completed`, and optionally submitting `billing_upgrade_requests` if user selected Pro/Business/Enterprise (while PayPlus is off).
   - `AppLayout` (`/app/route.tsx`) checks `membership.onboarding_completed` (for `owner` only): if incomplete, redirects to `/onboarding`. Existing workspaces are backfilled as completed (`onboarding_completed_at = created_at`) so zero existing accounts are locked out.

---

## J. Pricing & Billing Integration

### 1. Fixing Existing Source-of-Truth Parity First

Before building new pricing/onboarding UI, unify the existing system without creating any parallel pricing engine:
1. **Sync `plan_features` in DB with `packages/authz/catalog.json`:** Reconcile `20261122160000` so `pro` DB `plan_features` matches `catalog.json` (`core`, `crm`, `sales`, `catalog`, `quotes`, `projects`, `service`, `settings`, `team`, `audit` — NOT `fleet`/`ssp`/`inventory`), ensuring `my_workspace_entitlements` RPC and API `authz` agree 100%.
2. **Sync `GET /api/v1/public/pricing` (`apps/api/app/public_pricing.py`) with `public-pricing.ts`:** Remove stale `annual_bonus_months: 2` / `annual_monthly_ils_before_vat` mismatch and emit the exact canonical `pro_launch_active`, `extra_seat_tiers`, `display_monthly_ils_before_vat`, `regular_monthly_ils_before_vat`, and `allows_extra_seats` fields from `catalog.json`.
3. **Fix `/usage` Endpoint Metering (`apps/api/app/routers/team.py` & `authz/usage.py`):**
   - Pass `since_iso=quotes_quota_since_iso()` in `team.py:225` so Free plan monthly quote meter (`10/month`) matches `quotes.py` enforcement.
   - Update `usage.py` (`seat_meters`) to reflect the locked `limits.py` seat model (`max_members + extra_seats`, and report `field.technicians = false` accurately rather than labeling `seats_field=0` as `unlimited: true`!).
4. **Update `plan-quota.ts`:** Handle `resource === "capability"` and `upgrade_required: true` cleanly with contextual Hebrew explanations naming the required plan (`Pro` or `Business`) and linking directly to `/app/settings/billing`.

### 2. End-to-End Integration Strategy (Beta Now → PayPlus Later)

| Phase | Behavior When Visitor Chooses Paid Plan (`Pro` / `Business` / `Enterprise`) | Behavior Inside App (`/app/settings/billing`) |
|---|---|---|
| **Current Phase (No Payment Gateway — `PAYMENT_PROCESSING_ENABLED = false`)** | Choice is preserved through Signup → Verification → Onboarding Step 7. Onboarding transparently displays: *"החשבון נפתח על מסלול Free ללא עלות. בקשת השדרוג למסלול [Pro/Business] תישלח אוטומטית לצוות שלנו / או נסו את הבטא"*, and creates a pre-filled `billing_upgrade_requests` row (capturing `target_plan_key`, `requested_extra_seats` from Step 3, `estimated_monthly_ils_before_vat`, and contact phone/email from Step 5). | `/app/settings/billing` displays live plan, accurate meters (monthly quotes, clients, storage, member seats including `extra_seats`, technician capability status), pending upgrade request banner if submitted, and Upgrade button opening `BillingUpgradeDialog`. |
| **Future PayPlus + Morning Phase (`Docs/billing/PAYPLUS_PLAN.md`)** | Step 7 Plan Selection routes directly to `POST /api/v1/workspaces/{id}/billing/checkout` (PayPlus Hosted/J5 session), returning to `/onboarding?checkout=success` (or `/app/billing/callback`) which polls until verified PayPlus webhook updates `subscriptions.status = 'active'` and `source = 'billing'`. | Self-serve plan switch (upgrade/downgrade), extra-seat quantity adjustment, payment method update via PayPlus management session, Morning tax invoices list (`billing_invoices`), and self-serve cancellation with period-end grace. |

---

## K. Complete User Journey

```
[1. LANDING PAGE (/)]
  Visitor discovers value prop, interactive demo, CCTV sizing, solutions
       │
       ├──► [2. FEATURE DISCOVERY (/product, /solutions/*, /tools/cctv-storage)]
       │         Optional CCTV calculation saved to draft
       │
       ▼
[3. PRICING / PLAN SELECTION (/pricing or #pricing)]
  Visitor compares Free / Pro / Business / Enterprise, uses Plan Finder / Seat Calc
  Selects plan (?plan=pro&seats=3) ──► [Enterprise → /contact?topic=enterprise]
       │
       ▼
[4. SIGNUP OR LOGIN (/register?plan=pro&seats=3 | /login)]
  Enters Full Name, Email, Password + Accepts Terms & Privacy
  (Existing email detected cleanly → guided to /login preserving plan & next)
  Auth intent persisted in URL + durable store
       │
       ├─── If Email Verification Required (Production GoTrue) ───┐
       ▼                                                          ▼
[5. EMAIL VERIFICATION (/verify-email?email=...&plan=pro)]   [Immediate Session]
  User clicks link in inbox (redirects back with plan/next)        │
  OR active tab detects verification via session/auth listener     │
       └──────────────────────────┬────────────────────────────────┘
                                  ▼
[6. DYNAMIC BUSINESS ONBOARDING (/onboarding)]
  Step 1: Welcome (confirms name if needed)
  Step 2: Business Specialties (multi-select: CCTV, Alarm, Access, Intercom, etc.)
  Step 3: Business Size + Expected Team Users
  Step 4: Work Types (multi-select: Installations, Service, Projects, Sales, Contracts)
  Step 5: Business Profile (Name, Phone, Email, City/Address, Logo) ──► [Idempotent Workspace Init]
  Step 6: Workspace Preferences (Language/RTL, Currency ILS, TZ, VAT%, Date, Quick Terms)
  Step 7: Plan Confirmation (Canonical catalog + tailored recommendation + pre-selected ?plan)
       │
       ├─── Current Beta (No PayPlus) ──► Starts on Free + submits Upgrade Intent if Pro/Business
       └─── Future PayPlus Enabled    ──► PayPlus Checkout ──► Webhook Activates Subscription
       ▼
[7. STEP 8 — WORKSPACE INITIALIZATION & SETUP COMPLETE]
  Server marks onboarding_completed_at, seeds workspace roles/PDF template/starter defaults
  Clean success transition (no artificial 720ms sleep)
       │
       ▼
[8. FIRST-TIME DASHBOARD (/app/dashboard?welcome=1)]
  DashboardCommandHero + Non-intrusive Interactive Setup Checklist (6 real items)
  + Role-appropriate empty state guidance + CCTV quick-start if tool draft exists
       │
       ▼
[9. NORMAL DAILY PRODUCT USAGE]
  Leads → Site Survey / CCTV Wizard → Quotes (with Alternatives) → Client Approval
  → Project & Field Job Dispatch → Checklist & Signature → Handover PDF → Site Dossier & Service
```

---

## L. Routing & State Matrix

| # | User State | Expected Destination | Required Data | Permissions | Available Actions | Error Handling | Redirect Behavior |
|---|---|---|---|---|---|---|---|
| **1** | **Anonymous visitor** | `/` (or requested public page) | None | Public marketing endpoints only | Browse marketing, run CCTV calc, submit demo/beta form, open login/register | Inline form validation; rate-limit 429 Hebrew message | Accessing `/app/*`, `/onboarding`, `/admin/*`, `/platform` → `/login?next=<safe_next>` |
| **2** | **Visitor on pricing page** | `/pricing` | Public `catalog.json` (static + `GET /public/pricing`) | Public | Compare plans, run Plan Finder, adjust seat slider | Fallback to bundled `catalog.json` if API unreachable | None (stays on `/pricing`) |
| **3** | **Visitor who selected a plan (`Pro` / `Business`)** | `/register?plan=<key>&seats=<n>` (or `/contact?topic=enterprise`) | Validated `plan` in `{free,pro,business}`, optional `seats` | Public | Complete signup or switch to `/login?plan=<key>` | Unknown `plan` param silently dropped/normalized to default view | Persists `plan` + `seats` across `/register` ↔ `/login` ↔ `/verify-email` ↔ `/onboarding` |
| **4** | **New user registering** | `/register` → `/verify-email` or `/onboarding` | `fullName`, `email`, `password`, `termsAccepted=true` | Anonymous Supabase signup | Submit form, switch to login, read legal docs in new tab | Weak password inline; obfuscated duplicate email (`identities=[]`) shows `"כבר קיים חשבון"` + Login CTA | With session → `/invite/...` (if `next`) or `/onboarding`; without session → `/verify-email` |
| **5** | **User awaiting email verification** | `/verify-email` | `email` param, pending Supabase user | Unauthenticated | Resend verification email (60s cooldown), return to `/login` | Rate-limit 429 Hebrew message; missing email prompts back to `/register` | Once verified in current/other tab → `/onboarding` (or `next`), preserving `plan` |
| **6** | **Verified user without workspace** | `/onboarding` (Step 1) | Authenticated JWT, `has_workspace === false` | `patchMe`, `createWorkspace`, draft APIs | Complete onboarding or accept pending workspace invite | If `/auth/session` fails (503) → `AuthHydrateError` with Retry & Sign Out | Accessing `/app/*` or `/platform` → `/onboarding` |
| **7** | **User with incomplete onboarding** | `/onboarding` (resumed at `current_step`) | Authenticated JWT, owned workspace with `onboarding_completed_at IS NULL` | Owner of draft workspace | Navigate Back/Next, save draft, complete setup | Partial workspace state detected & resumed rather than creating duplicate workspace | Accessing `/app/*` as owner with incomplete onboarding → `/onboarding` |
| **8** | **User who abandoned onboarding & returns later** | `/onboarding` (auto-resumed) | Server-persisted `profiles.onboarding_draft` / `workspace.onboarding_completed_at` | Same user across any device/browser | Continue from exact saved step or restart optional steps | Stale draft >30 days validates plan/catalog still exists | Auto-routed from `/login` via `landingPathForSession` → `/onboarding` |
| **9** | **User with completed onboarding** | `/app/dashboard` (or `/app/today` for technician; `/platform` for multi-workspace/admin) | `has_workspace === true`, `onboarding_completed_at IS NOT NULL` | Workspace role grants + plan features | Full product usage per role | API/network errors show retryable `ErrorState` | Accessing `/onboarding` → `/app/dashboard` (or `/app/today`) |
| **10** | **User with active subscription (`active` / `manual`)** | `/app/*` | `subscriptions.status IN ('active','manual')` | Role permissions + plan `features` + `plan_capabilities` | Full access to entitled modules & quotas | Capability/quota exceeded → contextual 409/403 modal with Upgrade CTA | Normal routing |
| **11** | **User with no subscription row / missing status** | `/app/*` (conservative fallback) or `/login` error | `my_workspace_entitlements` falls back to `free` / `active` (`0041`) — or fail-closed `features=[]` on RPC error | Conservative `free` or fail-closed empty features | Read/retry session; platform admin repair if broken | `EntitlementRevokeBridge` catches 403 `FEATURE_NOT_INCLUDED` and redirects to `/platform` if current product unavailable | If RPC fails, UI stays locked & shows retry |
| **12** | **User on Free plan** | `/app/dashboard` | `plan_key === 'free'` | Owner/admin only (1 member, 0 technicians, 10 quotes/mo, 30 clients, 1GB) | Core quotes (quick CCTV), customers, projects, handover (SITE SECURE branded) | Exceeding 10 quotes/mo or 30 clients or adding technician → 409 `PLAN_LIMIT_REACHED` + Upgrade prompt | Clicking Upgrade → `/app/settings/billing` |
| **13** | **User on Trial (`trialing`)** *(Future/Admin-set)* | `/app/dashboard` with subtle trial countdown badge | `subscriptions.status === 'trialing'`, `current_period_end` | Same as `active` for trial `plan_key` | Use trial capabilities; convert to paid early | Countdown warning at ≤3 days before expiry | Normal routing; non-blocking banner links to `/app/settings/billing` |
| **14** | **User with expired trial** *(Target behavior)* | `/app/dashboard` (downgraded to `free` entitlements OR restricted read-only gate) | `status === 'trialing' && current_period_end < now()` | Read access to existing data; creation blocked above Free limits or gated behind plan prompt | Export data, upgrade to paid plan, or continue on Free if within limits | Clear Hebrew banner explaining trial ended — **never delete user data** | Redirect billing actions to `/app/settings/billing` |
| **15** | **User with canceled subscription (`canceled`)** | `/app/settings/billing` (or read-only app banner) | `subscriptions.status === 'canceled'` | Read-only existing records (when beyond Free) + Billing access for Owner | Reactivate / request upgrade / download historical data | `subscriptionAccessKind` shows `inactive`; writes blocked per grace/read-only policy | Non-billing mutations blocked with clear reactivation CTA |
| **16** | **User whose payment failed (`past_due`)** *(Future PayPlus)* | `/app/*` with urgent warning banner + billing CTA | `subscriptions.status === 'past_due'` | Grace period preserves reads/writes briefly; post-grace downgrades writes | Update payment method / contact billing | Top persistent `past_due` alert for Owner/Admin only (hidden from Technicians) | Owner clicking Fix Billing → `/app/settings/billing` |
| **17** | **User whose plan limits have been reached** | Current screen (in-context block) | 409 `PLAN_LIMIT_REACHED` (`resource`, `current`, `limit`) | Can still view/edit/archive existing records; cannot add new above cap | Archive/clean records (where applicable) or click "שדרג תוכנית" | `planQuotaMessage(err)` renders exact Hebrew counter + Upgrade link | Opens `/app/settings/billing` or `BillingUpgradeDialog` |
| **18** | **Existing user logging in** | `/app/dashboard` / `/app/today` / `/platform` / `/onboarding` (if incomplete) / `next` | Valid credentials, hydrated `/auth/session` | Per workspace role | Immediate entry to primary work queue | Invalid creds → Hebrew error; `banned` → `accountInactive` + signout | Uses `landingPathForSession()` |
| **19** | **Existing user attempting signup** | `/register` (blocked with helpful redirect) | Email already registered in `auth.users` | Unauthenticated | Click `"התחברו לחשבון הקיים"` or `"שכחתי סיסמה"` | Handles both explicit `"User already registered"` and Supabase obfuscated `identities: []` | One-click link to `/login?email=...&plan=...&next=...` |

---

## M. First-Time Dashboard

### Coexistence With Existing Dashboard

The current dashboard (`OpsDashboard.tsx` + `ActivationCard.tsx` + `WorkspaceSetup.tsx` + `UsageThresholdBanner.tsx`) already derives activation dynamically from live counts (`customerCount`, `quoteCount`) — **do not break this architecture or introduce fake sample data**. Instead, upgrade the new-user experience inside the existing `isSparseWorkbench` / `ActivationCard` / `WorkspaceSetup` slots:

### 1. Upgraded First-Time Setup Checklist (`SetupChecklistCard`)

Replaces the 2-step `ActivationCard` / `WorkspaceSetup` gap with a clean, **non-intrusive**, collapsible checklist card shown when `onboarding_completed_at` is recent and checklist items remain (only to `owner` / `administrator` / `manager` — **never** shown to `technician` or `viewer`):

| # | Checklist Item | Real Live Completion Signal | Direct Action Link | Visibility Rule |
|---|---|---|---|---|
| 1 | **השלמת פרטי העסק והמיתוג** *(לוגו, כתובת, ח.פ.)* | `branding.legalName` or `branding.phone` + `branding.addressLine1` or `logoAssetId` present (fetched in workspace profile / settings) | `/app/settings/company` | Always shown if skipped during Onboarding Step 5 |
| 2 | **הוספת מוצרים לקטלוג** *(או ייבוא CSV)* | `catalog_count > 0` (from `/usage` or lightweight count) | `/app/catalog` | Always shown (unless starter catalog seeded) |
| 3 | **הוספת לקוח ראשון** | `customerCount > 0` (`quota_clients.current > 0`) | `/app/customers?new=1` (or quick modal) | Always shown for CRM roles |
| 4 | **יצירת הצעת מחיר ראשונה** | `quoteCount > 0` (`summary` total > 0) | `/app/quotes/new` | Primary highlighted step; auto-loads CCTV tool draft if present |
| 5 | **פתיחת פרויקט ראשון** *(אופציונלי / אחרי הצעה)* | `projects_count > 0` (or `jobs_open > 0`) | `/app/projects` or from approved quote | Shown when `work_types` includes Installations/Projects |
| 6 | **הזמנת חבר צוות / טכנאי** | `active_members + pending_invites > 1` | `/app/settings/users` | Shown **only** if `team_size !== 'solo'` AND `max_members > 1` (never nudges Free solo users into a dead-end 409!) |

### 2. Lifecycle & Dismissal Rules

- **Dynamic Live Updates:** Every item updates automatically on React Query invalidation when a customer, quote, catalog item, or branding profile is saved.
- **Dismissible (`הסתר רשימת התחלה`):** Stored in `workspace_settings` or `profiles` preference (`dismissed_first_run_checklist: true`) so owners who prefer an empty dashboard aren't nagged forever, with a tiny subtle button in Settings/Help to re-open if desired.
- **Auto-Transition:** Once core activation milestones (Customer + Quote + Profile) are complete, the checklist collapses into a brief celebratory badge and seamlessly gives full screen priority to `CommandStatus` (Attention), `ActiveWork` (Today), `OpsBoardCard`, `QuotePipeline`, and `RecentQuotes`.
- **Empty State Previews:** When `Attention`, `ActiveWork`, or `QuotePipeline` have zero rows during Day 1, show concise, single-action Hebrew empty cards (e.g., *"עדיין אין הצעות פתוחות — צרו הצעה ראשונה תוך דקות"* + CTA) rather than blank whitespace or misleading `0` alerts.

---

## N. SITE SECURE Feature Architecture

**Core Rule:** Do **not** create duplicate Customers, Projects, Quotes, Service Calls, Inventory, or Reports systems. Map the 9 branded capability layers onto the existing schema and module tree:

| Branded Layer | Conceptual Purpose | What Already Exists in Codebase | Integration Placement (Nav vs Contextual) | Feasibility Status |
|---|---|---|---|---|
| **COMMAND** | Operations command center | `OpsDashboard.tsx`, `ObserveDashboard`, `DashboardCommandHero.tsx`, `/app/dashboard`, `/app/attention` | **Standalone Primary Nav (`לוח בקרה`)** — already the workspace root | **Feasible & Live Now** — refine first-run checklist & attention filtering |
| **RECON** | Site survey & field documentation | Quote Wizard `cameraPlacements` (B4), Site photos (`documents` kind=`photo`, up to 10/quote in B6), `leads.requirements` / `property_notes` / `address_text`, `/tools/cctv-storage` | **Contextual Action inside Leads, Sites & Quote Builder** (`סיור באתר / תיעוד מצלמות`); avoid splitting into a separate app | **Mostly Live Now** — add structured mobile "Site Survey Mode" on `/app/leads/$leadId` & `/app/sites/$siteId` feeding directly into `QuoteBuilder` & `CctvRequirementsWorkspace` |
| **SENTINEL** | AI analysis & recommendations | **Deterministic engine exists:** `cctv_recommend` (NVR/HDD/PoE/cable/labor recommendations + 3-tier alternatives), B2 low-margin alerts, B5 3-day quote follow-up, `warranty_reminders`. **LLM AI missing.** | **Contextual Intelligence Panels** inside CCTV Wizard (`המלצת מערכת`), Quote Builder (`בדיקת רווחיות ומעקב`), and Leads/Site Dossier | **Split:** Deterministic recommendations live now; true LLM/Vision SENTINEL (**Deferred / Needs Infra**: LLM provider key, PII scrubbing, prompt audit, token metering on `enterprise`/add-on) |
| **DOSSIER** | Customer & site information hub | `SiteDossier.tsx` (`/app/sites/$siteId` with 8 tabs: overview, systems, equipment, service, quotes, documents, history, field), `/app/customers/$customerId`, `public_handover.py` | **Standalone Primary Nav (`לקוחות` & `תיקי אתר`)** — already live! | **Live Now** — polish mobile tabs into bottom-sheet/segmented view; keep `ipam`/`connections` hidden until ready |
| **DISPATCH** | Technician scheduling & assignment | `TodayHome.tsx` (`/app/today`), `OpsBoardCard.tsx`, `/app/jobs`, `/app/tasks` (Calendar), `quote_approve_provision.py` (`awaiting_dispatch`) | **Existing Nav (`היום` / `עבודות` / `יומן משימות`)** — unify scheduling view for Business+ | **Live Now (Basic) / Partial Calendar** — upgrade `/app/tasks` + `OpsBoard` with drag/slot dispatch board without duplicating `jobs` table |
| **DEPOT** | Inventory & equipment | `catalog` (`products`, `product_categories`), `equipment` (site-installed assets), `fleet_vehicle_equipment` (Fleet vans). **No warehouse stock ledger.** | **Phase 1:** Contextual inside `Catalog` (`/app/catalog`) & `Jobs` (`/app/jobs`). **Phase 2:** Standalone tab under Operations when warehouse inventory ships | **Needs Infrastructure** — requires `stock_locations`, `stock_movements`, `purchase_orders`, technician van stock decrement on job completion |
| **SIGNAL** | Smart alerts | `NotificationBell.tsx` (`routers/notifications.py`), `warranty_reminders.py` (60/14-day), `attention-queue.ts` (overdue jobs, viewed quotes >3 days, expiring quotes, open leads) | **Topbar Notification Bell + `COMMAND` Attention Queue** (contextual across app, NOT a separate module) | **Live Now (In-App)** — extend with email/WhatsApp/push dispatch triggers later (`outbound_messages`) |
| **BLACKBOX** | Activity & audit log | `audit_logs` table (`0022`), `write_audit` helper, `/app/settings/audit`, `SiteDossier` `history` tab, `quote_events`, `subscription_allocation_log` | **Settings (`יומן ביקורת`) + Contextual History Tab** inside Sites, Quotes, Customers, Admin | **Live Now** — improve Hebrew translation coverage (`audit-action-he.ts`) & filtering/export |
| **ORACLE** | Business intelligence | `/app/analytics` (`AnalyticsWorkspace.tsx`, `CommercialPulseChart.tsx`, `dashboard.py` `business_chart`), CSV exports (`csv_export.py`) | **Existing Nav (`אנליטיקה`)** for Manager/Owner | **Partially Live** — currently quote-conversion focused; expand with technician utilization, job profitability, recurring contract revenue, and close-rate cohorts using existing DB tables |

---

## O. Responsive Strategy

Must pass visual + functional verification at **`390px` (Mobile)**, **`768px` (Tablet)**, and **`1440px` (Desktop)** per `docs/design/mobile-guidelines.md`.

### Breakpoint Rules

| Surface | Mobile (`≤ 767px`, tested at `390px`) | Tablet (`768px – 1023px`) | Desktop / Laptop (`≥ 1024px`, tested at `1440px`) |
|---|---|---|---|
| **Marketing Website** | Single-col stack; full-screen mobile menu portal; sticky bottom CTA bar only if not overlapping `SupportPanel` FAB; interactive showcase switches to swipe/tab cards; pricing comparison table switches to `.mkt-ip-stack` cards; `≥17px` form inputs; `48px+` buttons. | 2-col feature/pricing grids; tablet nav condensed links; interactive demos full width; horizontal scroll inside framed comparison table. | Centered `1120px–1200px` container; 2-col hero + live interactive showcase; 4-col pricing grid + side-by-side comparison table; sticky topbar (`64px`). |
| **Auth & Onboarding** | Full-screen dark canvas (`AuthBrandPanel` hidden, compact brand header shown); `AuthStepRail` compact progress bar; all inputs `17px+`, `min-h-12` (`48px`); sticky bottom Next/Back bar with `safe-area-inset-bottom`. | Single-column centered card (`max-width: 520px`) with generous padding; step rail horizontal. | Split layout (`lg:flex`): `45%–50%` form column + `50%–55%` `AuthBrandPanel` / live preview rail for onboarding (showing real-time workspace preview as user configures!). |
| **Core App Shell** | **Strict 4-tab `AppBottomNav`** (`היום/לוח בקרה` · `הצעות` (or `עבודות` for tech) · `לקוחות` · `עוד` → `MobileMoreSheet`). Bottom padding clears bottom nav + iOS safe area. Bottom sheets (`Drawer`/sheet) instead of centered modals for quick forms, item picker, filters, and confirmations. | Collapsible/compact sidebar (`ops-sidebar`) OR tablet drawer; 2-col dashboard cards; ensure quote KPI amounts don't overflow (`dashboard-tablet-breakpoint.test.tsx` baseline fix!). | Persistent RTL sidebar (`240px` expanded / `64px` collapsed, auto-collapses on `/app/quotes/$quoteId`); Topbar with `Ctrl+K` Command Palette, Workspace Switcher, Notification Bell, System Status. |
| **Tables & Complex Modules (`QuoteBuilder`, `SiteDossier`, `Settings`)** | **Never shrink desktop tables.** Transform data tables into single-column action cards (Identity + Status badge + 1 primary CTA); `QuoteBuilder` stages use stepper pills + bottom sheet item adder; `SiteDossier` 8 tabs scroll cleanly or collapse into dropdown/sheet picker; `100%` RTL logical CSS (`inset-inline-*`, `margin-inline-*`, `padding-inline-*`). | Split list/detail (like `service/index.tsx`) stacks cleanly below `900px` or allows slide-over detail sheet. | Multi-pane workbench: e.g., `QuoteBuilder` main line canvas + sticky `QuoteSummaryAside`; Settings vertical sub-nav rail + panel. |

---

## P. Animation & Interaction Strategy

### 1. Stack Recommendation (Based on Existing Dependencies)

- **Keep & Extend Today's Proven Stack (Zero-bloat approach):**
  1. **`lottie-web/build/player/lottie_light` + `LottieAnimation.tsx`:** Already installed (`5.13.0`), lazy-loaded, SVG-rendered, viewport-paused via `IntersectionObserver`, and `prefers-reduced-motion` aware. Use for key milestone moments (Security scan, Email sent, Onboarding/Quote success, Offline reconnect).
  2. **CSS Transitions, Keyframes & Tokenized Motion (`tokens.css`):** Already defines `--motion-press: 200ms`, `--motion-nav: 440ms`, `--motion-enter: 420ms`, `--ease-out-cubic`, and global `@media (prefers-reduced-motion: reduce)`. Ideal for button presses, bottom-nav sliding puck (`translate3d`), tab transitions, accordions, and hover elevation.
  3. **`IntersectionObserver` (`useLandingReveal.ts`):** Upgrade slightly to support staggered child delays (`--reveal-index`) on marketing sections with `once: true`.
  4. **Optional Addition (Only for Marketing / Onboarding if richer interactive transitions needed):** If complex shared-layout transitions (`layoutId` tab underlines, multi-step onboarding slide direction, hero SVG path drawing) exceed clean CSS, **`motion` (formerly Framer Motion v11/12) lazy-loaded strictly in public/onboarding chunks** (~18–25KB gzipped with `LazyMotion` + `domAnimation`) — **or** avoid adding any package if CSS + Web Animations API + existing `lottie_light` covers all needs cleanly. *(Requires user approval before installing any package — see Section U).*

### 2. Purposeful Motion Map

| Surface | Motion Pattern | Technical Rule & Performance Guardrail |
|---|---|---|
| **Hero Background** | Subtle radial aura drift & faint geometric grid highlight behind product showcase | Pure CSS `transform` / `opacity` only (zero `<canvas>` 3D/WebGL heavy shaders); disabled on `prefers-reduced-motion`. |
| **Product Showcase Tabs & Workflow Steps** | Smooth horizontal RTL slide/cross-fade between step panels & animated active indicator bar | Animate only `opacity` and `transform: translateX(...)` (RTL direction-aware); reserve fixed `min-height` to prevent CLS (`Cumulative Layout Shift`). |
| **KPI Numbers & Engineering Outputs** | Smooth ease-out count-up when entering viewport or changing CCTV slider (`DemoDashboard` pattern) | `requestAnimationFrame` capped at `500–700ms`; instant snap when `prefers-reduced-motion: reduce`. |
| **Scroll Reveals** | Gentle upward reveal (`12px` → `0`, `420ms ease-out-cubic`) per section/card group | `IntersectionObserver` unobserves immediately after first reveal; elements already in initial viewport reveal immediately on mount (no blank hero flicker). |
| **Auth & Onboarding Transitions** | Step rail progress fill + smooth forward/back step slide + `LottieAnimation` (`success`, `sentEmail`) + validation shake (`ss-auth-shake`) | Remove artificial 720ms `authLaunchSequence` delay in `/app/route.tsx`; use real loading skeletons/spinners during actual network calls only. |
| **Micro-Interactions** | Button tactile press (`scale(0.97)` on active), hover border illumination, `AppBottomNav` sliding puck (`translate3d`), skeleton shimmer | Strictly GPU-composited properties; zero layout-thrashing animations (`width`/`height`/`top`/`left` avoided except controlled CSS grid/max-height accordions). |

---

## Q. Security & Reliability

### Verified Strengths Already in Codebase
- `FORCE ROW LEVEL SECURITY` on tenant tables + `ss_lock_function_grants_and_role_escalation.sql` (`20261113120000`) preventing self-role promotion and anonymous RPC execution.
- `pricing.py:recalculate()` calculates all money server-side; `quote_signature.py` & `system_designs` apply tokens use HMAC verification.
- `main.py:_redact_validation_errors` strips passwords/secrets/tokens from 400 validation payloads.
- `auth-routes.ts:sanitizeNextPath` blocks open redirects (`//`, `://`).

### Identified Risks & Required Mitigations

| Risk | Severity | Evidence | Mitigation Plan |
|---|---|---|---|
| **1. `plan_features` DB vs `catalog.json` Divergence** | **High** | `20261122160000` cloned `business` features onto `pro`; `my_workspace_entitlements` reads DB `plan_features` | Write additive migration syncing `plan_features` (`pro`) to `catalog.json` + add automated parity test comparing DB tables vs `catalog.json`. |
| **2. Seat & Monthly Quote Metering Drift** | **High** | `team.py:225` omits `since_iso`; `usage.py:seat_meters` ignores `extra_seats` and marks `seats_field=0` as `unlimited` | Align `team.py` & `usage.py` directly with `quotes_quota_since_iso()` and `evaluate_seat_limit()` (`max_members + extra_seats` + `field.technicians`). |
| **3. Duplicate Workspace Creation & Ephemeral Onboarding State** | **High** | `onboarding.tsx` creates workspace at Step 2 then keeps remaining 5 steps in `sessionStorage`; no `Idempotency-Key` on `POST /workspaces` | Persist onboarding draft & completion server-side (`profiles.onboarding_draft` + `workspaces.onboarding_completed_at`); enforce `Idempotency-Key` + single-draft-workspace update rule. |
| **4. Missing Signup Legal Consent Record & Obfuscated Duplicate Email** | **Medium-High** | `RegisterForm.tsx` has no Terms/Privacy checkbox; Supabase returns `{ user: { identities: [] }, session: null }` silently when confirmations are on | Require explicit `terms_accepted` check before `signUp()`, record timestamp/version in metadata/profile, and explicitly check `identities.length === 0`. |
| **5. Frontend-Only Route Checks / Plan Intent Manipulation** | **Medium** | `?plan=pro` or `sessionStorage` could be tampered with if trusted blindly by UI | Keep server-authoritative rule: `subscriptions.plan_key` is **never** writable by normal client requests; onboarding `?plan=` only pre-selects UI / creates `billing_upgrade_requests` (or server-verified PayPlus checkout later). |
| **6. In-Memory Rate Limiter & CORS Wildcard Methods** | **Medium** | `main.py` & `public_marketing.py` use Python `dict`/`deque` in-memory buckets (`120 req/60s` prod), `allow_methods=["*"]` | Document single-worker vs multi-worker behavior (Move rate-limit state to Redis/Upstash or Postgres/edge WAF before horizontal scaling on Render). |
| **7. Unmounted Routers (`ipam.py`, `connections.py`) & Large Bundles** | **Low-Medium** | Routers present on disk (unmounted in `main.py`); `styles.css` (30.5k lines) + `apexcharts` + `pdfjs-dist` | Keep `ipam.py`/`connections.py` unmounted until ready; code-split `ApexCharts` and `pdfjs-dist` strictly inside authenticated/preview lazy chunks; split `styles.css` cleanly by domain. |
| **8. Mobile / Animation Performance** | **Low-Medium** | Multi-layer backdrop/blur or unthrottled scroll listeners could drop frames on low-end Android field phones | Avoid `backdrop-filter: blur(...)` over large scrolling lists on mobile; use `transform`/`opacity` only; lazy-load Lottie JSON chunks on intersection. |

---

## R. Testing Plan

### 1. Fix Existing Test & Static Baselines First
- Inspect and resolve the **8 failing Vitest tests** reported in `Docs/LAUNCH_READINESS.md` (`tests/attention-dash3.test.tsx` [6], `tests/dashboard-tablet-breakpoint.test.tsx` [1], `src/lib/admin-ops-center.test.ts` [1]), as well as any remaining `tsc --noEmit` (20 reported in Nov 13 audit) and `eslint` errors so CI gates start from **0 red tests**.
- Add **catalog-vs-DB parity test** in `apps/api/tests/` asserting `packages/authz/catalog.json` matches SQL migrations for `plans`, `plan_features`, `plan_limits`, and `plan_capabilities`.

### 2. Required End-to-End & Integration Scenarios

| Flow Category | Critical Test Scenarios |
|---|---|
| **Marketing & Pricing** | 1. Hero/Module/Showcase/Workflow tabs keyboard + touch navigation (`390`, `768`, `1440px`), RTL layout with zero horizontal overflow.<br>2. CCTV public calculator rate limit (429), calculation accuracy, and draft preservation into `/register` → `/onboarding` → first quote.<br>3. `/pricing` plan finder + extra seat slider math matches `catalog.json` and `monthly_total_ils()` in Python.<br>4. Selecting `Pro` / `Business` passes `?plan=...` cleanly to `/register`; selecting `Enterprise` routes to `/contact?topic=enterprise`.<br>5. Beta signup form (`POST /public/beta-signups`) inserts row and appears in `/admin/beta`. |
| **Authentication** | 6. Signup requires Terms checkbox; weak password feedback; duplicate email handles both local error and GoTrue obfuscated `identities: []`.<br>7. Signup with confirmation required preserves `?plan` + `?next` through `/verify-email` redirect link & cross-tab polling.<br>8. Login remember-me (`localStorage` vs `sessionStorage`), show/hide password, invalid/banned errors, unit code login.<br>9. Password reset email → `/reset-password` → signout → `/login` status banner.<br>10. Invite acceptance (`/invite/<token>`) for unauthenticated visitor → login/register → returns directly to `/invite/<token>`, skips onboarding, lands on `/app/today` or `/app/dashboard`. |
| **Dynamic Onboarding** | 11. Complete 8-step walkthrough (`Welcome` → `Specialties` → `Size` → `Work Types` → `Profile` → `Preferences` → `Plan Selection` → `Complete`) persists to DB after every step.<br>12. Abandon onboarding at Step 3 or Step 6, sign out / switch browser, sign back in → auto-resumes at saved step.<br>13. Back navigation after Step 5 updates workspace instead of creating duplicate workspace (idempotency test!).<br>14. Selecting `Pro`/`Business` on Step 7 sets Free workspace + submits pre-filled `billing_upgrade_requests` visible in `/admin/billing-requests`.<br>15. Security test: User B cannot read/patch User A's `onboarding_draft` or complete another workspace's onboarding. |
| **First-Time Dashboard & Permissions** | 16. New owner sees First-Time Checklist reflecting real counts (`0/6` → updates dynamically as Customer, Quote, Profile, Catalog are added; dismissible; hides `Invite team` if solo).<br>17. Existing/legacy workspaces are never trapped back in `/onboarding`.<br>18. Invited `technician` lands on `/app/today` without onboarding or financial cards. |
| **Subscription & Quota Edge Cases** | 19. Free monthly quote limit: creating 10 quotes in current month vs older archived/previous-month quotes matches `/usage` display accurately.<br>20. Seat quota: Free/Pro invite UI disables `technician` with clear upgrade message; Business with `extra_seats=2` reflects `5+2=7` seats in `/usage` & `evaluate_seat_limit`.<br>21. `canceled` / `past_due` / `capability` 409/403 states render Hebrew upgrade/reactivation guidance without exposing stack traces or fake checkout confirmation. |
| **Mobile & Accessibility** | 22. Browser checks at `390×844`, `768×1024`, `1440×900` verifying: `bottomNav` ≤ 4 items, all tap targets ≥ 48×48px, input font-size ≥ 17px on mobile, `prefers-reduced-motion` freezes Lottie & CSS transitions, zero untranslated English labels in customer/user UI. |

---

## S. Implementation Roadmap

*(Aligned execution sequence: **01 Fix the journey -> 02 Unify the design system -> 03 Redesign the marketing experience -> 04 Rebuild signup & authentication UX -> 05 Create persistent smart onboarding -> 06 Build first-time user activation -> 07 Test the complete journey**. Zero duplicate modules; existing core engine extended in place.)*

### Phase 0 · CRITICAL — Flow Architecture, Plan Persistence & Pricing Parity
- **Objectives:** Fix the logical backbone of the user journey and establish 100% parity between `catalog.json`, DB `plan_features`, `/usage` meters, and session/onboarding/workspace state **before** redesigning UI layers.
- **Scope:**
  - **Pricing & Metering Parity:** Migration + rollback syncing `pro` `plan_features` in DB to `catalog.json`; align `apps/api/app/public_pricing.py` with `public-pricing.ts`; fix `team.py` monthly quotes count (`quotes_quota_since_iso()`) and `usage.py` `extra_seats` / `field.technicians` seat reporting; update `lib/plan-quota.ts` for `capability` errors.
  - **Plan Intent Persistence:** Propagate validated `plan` + `seats` + `next` across `/pricing` -> `/register` -> `/verify-email` -> `/login` -> `/onboarding` (URL params + 24h `localStorage` + `user_metadata.intended_plan_key`).
  - **Server-Authoritative Onboarding & Idempotent Workspace Schema:** Migration (+ rollback) adding `profiles.onboarding_draft jsonb`, `workspaces.onboarding_completed_at timestamptz` (backfilled for existing workspaces), `workspaces.onboarding_metadata jsonb`; add `Idempotency-Key` support (`public.idempotency_keys`) + draft-workspace update guard on `POST /api/v1/workspaces`; add `PATCH /api/v1/me/onboarding-draft` & `POST /api/v1/workspaces/{id}/onboarding/complete`; extend `GET /api/v1/auth/session` with onboarding status and `landingPathForSession()` routing guards (new vs existing vs invited user).
- **Affected Files:** `supabase/migrations/*`, `supabase/rollbacks/*`, `apps/api/app/routers/{auth,workspaces,team,public_pricing}.py`, `apps/api/app/authz/usage.py`, `apps/web/src/lib/{auth-routes,auth-redirect,plan-quota,session}.ts[x]`.
- **Dependencies:** Owner confirmation on open policy items in Section U (trial vs Free, monthly-only).
- **Risks:** Locking out legacy/existing workspaces if backfill isn't verified; changing `my_workspace_entitlements` RPC behavior mid-flight.
- **Acceptance Criteria:** `catalog.json` == DB parity test passes; `/usage` matches `quotes.py` and `limits.py` 100%; `?plan=pro` survives registration + verification; double-clicking workspace creation never creates duplicates; existing workspaces remain unaffected.

### Phase 1 — Unified Design System
- **Objectives:** Consolidate the 4 overlapping CSS systems into one semantic token foundation, satisfy `docs/design/mobile-guidelines.md`, and prepare modular CSS extraction without rewriting working `@site-secure/ui` primitives.
- **Scope:**
  - Extend `packages/design-system/src/tokens.css` (unify dark navy canvas `#070b12`–`#080e1b`, primary accent blue, standardized `8/12/16px` radii, motion tokens, RTL logical utilities; retire `--mkt-*` duplication and unused `--color-premium-canvas`).
  - Add reusable `BottomSheet` in `packages/ui`, enforce `17px` mobile inputs (`FieldShell`/`Input`/`Select`) and `48px` (`min-h-12`) touch targets, fix `bottomNav()` in `app-nav.ts` from 5 tabs → **4 primary tabs**.
  - Begin systematic extraction out of 30,490-line `apps/web/src/styles.css` into domain layers (`auth.css`, `ops.css`, `marketing.css`) and define shared CSS + `lottie_light` motion helpers.
- **Affected Files:** `packages/design-system/src/tokens.css`, `packages/ui/src/*`, `apps/web/src/lib/app-nav.ts`, `apps/web/src/styles.css`, `apps/web/src/styles/*.css`.
- **Dependencies:** Phase 0; confirmation of 4-tab `bottomNav` choice & animation package decision.
- **Risks:** CSS cascade/specificity regressions while splitting `styles.css`; nav snapshot tests expecting old 5-tab list.
- **Acceptance Criteria:** `bottomNav` ≤ 4 tabs across all roles; `≥48px` targets & `≥17px` mobile inputs verified at `390px`; light/dark/RTL consistency across `@site-secure/ui`.

### Phase 2 — Marketing Website Redesign
- **Objectives:** Deliver a cohesive, conversion-oriented 12-section landing experience (`EnterpriseHome`) + Motion Layer + connected `/pricing` and `/tools/cctv-storage` funnel while preserving existing interactive calculators and honesty rules.
- **Scope:**
  - Build the 12-section Landing Page (Hero, Pain, Solution, Modules Explorer, 4-tab Product Showcase, Connected Workflow Visualization, Mobile Technician Showcase, Honest Smart-Engineering vs future SENTINEL AI section, Canonical Pricing Embed, Animated FAQ Accordion, Final CTA + Demo Lead Form, Footer).
  - Ensure every pricing card & Plan Finder CTA passes `?plan=<key>&seats=<n>` cleanly; route `Enterprise` to `/contact?topic=enterprise`; verify `public_cctv_draft` preservation; investigate/fix Vercel Analytics 400 (`VercelAnalytics.tsx`).
- **Affected Files:** `apps/web/src/components/public/marketing/enterprise/*`, `apps/web/src/styles/marketing-enterprise.css`, `apps/web/src/components/VercelAnalytics.tsx`, `apps/web/tests/public.test.tsx`.
- **Dependencies:** Phase 0 (pricing parity) & Phase 1 (unified tokens + motion layer).
- **Risks:** Mobile CLS / heavy animation jank on low-end phones; any over-promising on unbuilt AI features.
- **Acceptance Criteria:** Zero invented stats/testimonials or false AI claims; `?plan` preserved on every CTA; responsive sign-off at `390 / 768 / 1440px`.

### Phase 3 — Authentication Experience
- **Objectives:** Deliver seamless, high-trust Signup, Login, Email Verification, Password Recovery, and Redirect handling with zero lost context and zero artificial 720ms boot lag.
- **Scope:**
  - Add mandatory Terms & Privacy consent checkbox to `RegisterForm.tsx`; detect Supabase obfuscated duplicate email (`identities.length === 0`) with direct `/login` handoff preserving `plan` & `next`.
  - Add cross-tab verification polling + countdown resend UX on `/verify-email`; preserve `?plan` and safe `?next` across all auth transitions and recovery messages.
  - Remove artificial `720ms` `authLaunchSequence` timer in `app/route.tsx`, `login.tsx`, `register.tsx`, `onboarding.tsx` (skeletons only during real API hydration).
- **Affected Files:** `apps/web/src/routes/{register,login,verify-email,forgot-password,reset-password,app/route}.tsx`, `apps/web/src/components/RegisterForm.tsx`, `apps/web/src/lib/{auth-routes,auth-redirect,auth-launch}.ts`.
- **Dependencies:** Phase 0 & Phase 1.
- **Risks:** Open-redirect edge cases in `sanitizeNextPath`; breaking `/invite/<token>` or SSP `/unit` kiosk login.
- **Acceptance Criteria:** Auth scenarios 6–10 pass; `?plan=pro` survives email confirmation across tabs; invites bypass onboarding directly into workspace; instant login transition.

### Phase 4 — Smart Onboarding
- **Objectives:** Replace ephemeral `OnboardingSoloSetup` (`sessionStorage`) with the persistent, resumable, back-navigable 8-step Smart Onboarding wizard.
- **Scope:**
  - Implement all 8 steps (`Welcome` → `Business Specialties` → `Business Size & Expected Team` → `Work Types` → `Business Profile & Logo` → `Workspace Preferences & Quick Terms` → `Plan Selection & Tailored Recommendation` → `Setup Complete`).
  - Wire live desktop workspace preview alongside mobile sticky bottom `48px` Next/Back bar; allow optional skips without trapping; connect Step 7 cleanly to `billing_upgrade_requests` (Beta) while staying PayPlus-ready; retire `lib/onboarding-solo.ts`.
- **Affected Files:** `packages/api-client`, `apps/web/src/routes/onboarding.tsx`, `apps/web/src/components/onboarding/*`, remove `apps/web/src/lib/onboarding-solo.ts`.
- **Dependencies:** Phase 0 (server onboarding APIs + idempotent workspace create) & Phase 1 & Phase 3.
- **Risks:** Creating duplicate workspaces on browser back/retry; edge cases when switching accounts mid-onboarding.
- **Acceptance Criteria:** Onboarding scenarios 11–15 pass across refresh, logout/login, cross-browser resume, and double-click idempotency tests.

### Phase 5 — First-Time Dashboard, Billing Cohesion & Feature Layering
- **Objectives:** Turn Day-1 entry into guided activation without cluttering active teams, unify billing states & Settings IA, and layer branded concepts onto existing core modules without creating duplicates.
- **Scope:**
  - **First-Time Dashboard:** Upgrade `ActivationCard` / `WorkspaceSetup` into a dynamic, dismissible 6-item checklist (`Company Profile`, `Catalog`, `First Customer`, `First Quote`, `First Project`, `Invite Team` when non-solo/non-Free) with concise Hebrew empty states and automatic CCTV tool draft handoff (`public_cctv_draft`) into the first quote.
  - **Billing & Settings Cohesion:** Connect Onboarding Step 7 intent to `/app/settings/billing` pending request state; polish contextual `capability` 409 modals and `trialing` / `past_due` / `canceled` banners (`BillingHonestyNote` kept accurate until future PayPlus Phase); group Settings 19 sub-routes logically.
  - **Contextual Feature Layering:** Surface `RECON` (mobile Site Survey entry in Leads/Sites feeding `QuoteBuilder`), `COMMAND` (`OpsDashboard`), `DOSSIER` (`SiteDossier`), `DISPATCH` (`TodayHome`/`Tasks`), `SIGNAL` (`Notifications` + `Attention`), `BLACKBOX` (`Audit`), `ORACLE` (`Analytics`) inside existing tables — zero duplicate modules.
- **Affected Files:** `apps/web/src/components/dashboard/*`, `apps/web/src/lib/{activation,workspace-setup}.ts`, `apps/web/src/routes/app/settings/*`, `apps/web/src/components/{billing,sites}/*`.
- **Dependencies:** Phase 0, 1, 4.
- **Risks:** Checklist nagging active workspaces; exposing unbuilt `DEPOT`/`SENTINEL AI` promises prematurely.
- **Acceptance Criteria:** Scenarios 16–21 pass; solo users on Free don't see dead-end team invite prompts; PayPlus remains cleanly decoupled behind `PAYMENT_PROCESSING_ENABLED`.

### Phase 6 — End-to-End QA, Performance Cleanup & Release Readiness
- **Objectives:** Achieve zero red tests, full responsive/RTL/security verification across all 19 routing states, and clean bundle performance before any staging/cloud rollout.
- **Scope:**
  - Fix the 8 baseline Vitest failures (`attention-dash3`, `dashboard-tablet-breakpoint`, `admin-ops-center`), 20 `tsc` errors, and 15 `eslint` warnings/errors; finish CSS modularization and lazy-split `ApexCharts` & `pdfjs-dist`.
  - Run full `pytest` (unit + live + new DB-vs-catalog parity tests), full `vitest`, RLS/cross-user isolation verification on `onboarding_draft` / `workspaces`, and Chrome/Playwright E2E tests across `390px`, `768px`, `1440px` RTL for all user/subscription/plan states.
  - Produce the gated Cloud Deployment Checklist (`Docs/ops/NEXT_CLOUD_DEPLOY.md` + `PENDING_CLOUD_MIGRATIONS.md`) without deploying to cloud/main without explicit approval.
- **Affected Files:** `apps/web/tests/*`, `apps/api/tests/*`, `apps/web/src/styles.css`, `Docs/ops/*`.
- **Dependencies:** Phases 0–5 complete.
- **Acceptance Criteria:** 0 Vitest failures, 0 Pytest failures, 0 `tsc` errors, 0 `eslint` errors, verified mobile & RTL checklist sign-off.

---

## T. Priority Matrix

| Priority | Item | Why It Matters |
|---|---|---|
| **P0 — Critical Foundation** | Fix `plan_features` DB vs `catalog.json` drift (`pro` row parity) + sync `public_pricing.py` | Prevents `my_workspace_entitlements` from silently leaking Business features to Pro accounts and stops `GET /api/v1/public/pricing` from returning stale annual fields. |
| **P0 — Critical Foundation** | Fix `team.py` monthly quote count & `usage.py` `extra_seats` / `seats_field` metering | Ensures billing bars, invite UI, and API enforcement tell users the exact same truth. |
| **P0 — Critical Foundation** | Server-persisted resumable Onboarding state + workspace `Idempotency-Key` + backfill | Stops new signups from losing onboarding progress or creating duplicate workspaces on retry/back. |
| **P0 — Critical Foundation** | Preserve `?plan` + `?next` + obfuscated duplicate-email handling across Signup/Verify/Login | Eliminates top-of-funnel drop-off and broken email-confirmation redirects. |
| **P0 — Critical Foundation** | Terms & Privacy consent checkbox on `/register` | Legal baseline before public user acquisition. |
| **P1 — High Impact** | 12-Section Interactive Landing Page & Pricing Funnel Upgrade | Positions SITE SECURE as a serious vertical SaaS for Israeli installers and increases conversion. |
| **P1 — High Impact** | 8-Step Dynamic Onboarding UI (Specialties, Size, Work Types, Profile, Prefs, Plan Pick) | Tailors workspace configuration to business reality instead of trapping users in solo CSV upload. |
| **P1 — High Impact** | Fix 4-tab `AppBottomNav` + `BottomSheet` mobile pattern + ≥17px inputs (`mobile-guidelines.md`) | Directly resolves workspace mandatory mobile guidelines violation on ≤768px. |
| **P1 — High Impact** | First-Time Dashboard dynamic 6-item dismissible checklist + empty states | Guides Day-1 activation (Customer + Quote + Profile) without cluttering active teams. |
| **P1 — High Impact** | Remove 720ms artificial `authLaunchSequence` delay | Instant perceived app responsiveness after login/switch. |
| **P2 — Important** | Unify design tokens (`--mkt-*` → `tokens.css`) & split 30.5k-line `styles.css` | Dramatically lowers UI regressions and bundle/CSS maintenance cost. |
| **P2 — Important** | Fix existing 8 baseline Vitest failures + 20 TS / 15 ESLint errors | Restores clean zero-error CI quality gates. |
| **P2 — Important** | Contextual RECON survey mode & Settings IA consolidation (19 sub-pages → grouped) | Unifies field-to-quote continuity and reduces admin confusion. |
| **P2 — Important** | Contextual `capability` 409 upgrade dialogs & trial/past-due/canceled UI states | Clean entitlement UX ready for live billing. |
| **P3 — Future Enhancement** | PayPlus Checkout + Webhooks + Morning Tax Invoices (`PAYPLUS_PLAN.md`) | Full automated SaaS monetization (explicitly deferred pending product decision). |
| **P3 — Future Enhancement** | True LLM **SENTINEL AI** assistant & **DEPOT** warehouse inventory ledger | Requires dedicated LLM/inventory infrastructure not yet in codebase. |
| **P3 — Future Enhancement** | Re-enable & finish UI for unmounted `ipam` / `connections` & Customer Portal GA | Expands enterprise site-topology and end-client self-service once core funnel ships. |
| **P3 — Future Enhancement** | Redis-backed distributed rate limiting & Native Expo technician offline sync app | Scale & native-field readiness beyond initial web/staging launch. |

---

## U. Questions / Unknowns

The following items **cannot be verified from the local repository alone** and require owner clarification or external dashboard inspection before implementation:

1. **Hosted Supabase Auth Settings (`rhxqqudlngimhplvndmz`):**
   - Is `enable_confirmations` currently `true` or `false` in production Supabase?
   - What exact Redirect URLs are whitelisted under Supabase Dashboard → Authentication → URL Configuration? (Determines whether `/login?plan=...&next=...` or `/auth/callback` works without falling back to `Site URL`).
2. **OAuth Providers (Google / Microsoft):**
   - Do you want Google Sign-In enabled in Phase 3 (Authentication), or strictly Email + Password + Unit Code for now?
3. **Monthly-Only vs Annual Pricing:**
   - `Docs/SITE_SECURE_MASTER_BRIEF.md` §8 originally asked for an annual toggle ("חודשיים מתנה"), while `packages/authz/catalog.json` and `public-pricing.ts` deliberately deprecated annual pricing to `"מחיר חודשי בלבד"`. Confirm whether monthly-only stays canonical.
4. **Trial Policy vs Free + Manual Beta:**
   - Do new signups start on **Free (₪0)** with manual Beta Pro/Business allocation, OR do you want an automated **14-day Business/Pro free trial** before reverting to Free? (Affects `create_workspace` and Onboarding Step 7 behavior).
5. **PayPlus & Morning Timing:**
   - Should Phase 5 stop at Beta manual upgrade requests (`billing_upgrade_requests`), or should PayPlus (`Docs/billing/PAYPLUS_PLAN.md`) be prioritized right after Onboarding?
6. **Legal Entity & Contact Details (`[להשלמה]`):**
   - `i18n/legal-he.ts` and Footer still await exact Aegis Spectra business registration ID (ח.פ./ע.מ.), physical address, official support email, and business WhatsApp number, plus legal review of the draft Terms/Privacy/Cancellation/Accessibility pages.
7. **Vercel Analytics HTTP 400 Cause:**
   - `Docs/STATE_OF_PRODUCT.md` noted Vercel Analytics returning 400 in production (`VercelAnalytics.tsx`). Requires checking Vercel Project Dashboard → Analytics enablement / CSP / environment flags on the hosted project.
8. **Animation Package Preference:**
   - Should we achieve marketing/onboarding motion strictly with zero extra dependencies (**CSS transitions/keyframes + `IntersectionObserver` + existing `lottie-web`**), or approve installing lightweight `motion` (`LazyMotion`) strictly for marketing/onboarding?
9. **Mobile Bottom Nav 4-Tab Choice:**
   - Since `app-nav.ts` currently renders **5** bottom tabs (`בית · לקוחות · עבודה · משימות · עוד`) while `docs/design/mobile-guidelines.md` mandates **max 4 tabs** (`היום · הצעות · לקוחות · עוד` for office / `היום · עבודות · לקוחות · עוד` for technicians), please confirm moving `משימות` into `עוד` / Command Center to strictly match `mobile-guidelines.md`.
10. **Cloud Deployment Sequencing:**
    - There are currently **13 local migrations** after cloud tip `20261117200000`. Confirm that all upcoming blueprint implementation phases continue locally on `ss-quote-core-s1-s2` until explicit cloud deployment approval.
