# SITE SECURE — Registration & Smart Business Onboarding Report

**Date:** 2026-12-02 (local)  
**Branch:** `ss-quote-core-s1-s2`  
**Verdict: PASS WITH WARNINGS**

---

## 0. Environment confirmation (Phase 0)

| Check | Result |
|-------|--------|
| Git branch | `ss-quote-core-s1-s2` |
| Supabase | `linked_project: null` — API `127.0.0.1:54321`, DB `:54322` |
| API | `http://127.0.0.1:8000/api/v1/health` → `{"ok":true}` |
| Web | `http://127.0.0.1:5173` → 200 |
| Cloud / Sync-Forward / deploy / commit | **Not performed** |
| DB reset / data deletion | **Not performed** |

---

## 1. Existing architecture audit

### Previous registration flow

1. `/register` → `RegisterForm` (full name, email, password, confirm) → Supabase Auth signup  
2. Email verification (existing Auth flow)  
3. `/onboarding` → profile name → workspace form (`OnboardingForm`) → `create_workspace_v2`  
4. `OnboardingSoloSetup` (accent / work focus / first customer-quote)  
5. Enter `/app`

### What already existed (reused)

- Auth + memberships + owner role  
- `onboarding_draft` / `onboarding_metadata` jsonb resume  
- Idempotent workspace create + incomplete-workspace resume  
- `business_type`, specialties, team_size, `catalog_choice`  
- Optional starter catalog seed  
- Plans in `packages/authz/catalog.json` (Free / Pro / Business / Enterprise)  
- `intended_plan_key` metadata (self-serve create **always Free**)  
- Company branding via `workspace_settings` + `company_profile.py`  
- RBAC / seat limits / capabilities from catalog  

### Package definitions used (real catalog — not invented)

| Plan | Monthly ILS (before VAT) | max_members | Field techs | Notes |
|------|--------------------------|-------------|-------------|-------|
| Free | 0 | 1 | No | 10 quotes/mo, 30 clients |
| Pro | 129 (launch 99) | 2 + extras | No | Unlimited quotes, team feature |
| Business | 349 | 5 + extras | Yes | Dispatch, checklist, inventory, reports… |
| Enterprise | Custom | Unlimited | Yes | + AI, branches, accounting_documents |

---

## 2. What was implemented (this round)

### New registration / onboarding flow (workspace phase)

Multi-step **Smart Business Onboarding** wizard after profile:

1. **Business identity** — name, legal name, owner, business type, registration type + dynamic ID label, phone/email/city/address/website (optional)  
2. **Specialties** — expanded multi-select (+ אחר)  
3. **Operations** — team size, who uses, workflow, jobs/month, work types, field teams (hidden for solo)  
4. **Needs & goals** — multi-select needs; goals capped at 3  
5. **Package recommendation** — catalog-backed engine + transparent reasons + plan picker  
6. **Catalog** — existing with/without starter catalog + summary → create workspace  

Progress indicator, Back, Continue, Save later. Hebrew RTL. Reuses AuthChoice / AuthField / design tokens.

### Package recommendation logic

`recommendPlan()` in `lib/onboarding-recommend.ts`:

- Solo / light → Free  
- Multi-user / office → Pro (Free seat limit)  
- Field techs / dispatch / inventory / mid-size → Business (`field.technicians` real capability)  
- 25+ or AI need → Enterprise  
- Prices/highlights from catalog only  
- UI states clearly: **workspace still starts on Free**; intended plan is recommendation / upgrade intent  

### Workspace configuration / persistence

On create:

- Rich `onboarding_metadata` (identity, operations, needs, goals, recommendation)  
- `intended_plan_key` from wizard selection  
- Optional branding patch (`legalName`, `businessNumber`, phone, etc.)  
- Existing catalog opt-in + VAT/timezone defaults  
- No duplicate workspace (idempotency + incomplete resume unchanged)  

### Checklist helper

`buildOnboardingChecklist()` — dynamic items from system state; solo skips invite/roles.

### Plan document

`SITE_SECURE_REGISTRATION_BUSINESS_ONBOARDING_PLAN.md`

---

## 3. Files changed / added

| File | Role |
|------|------|
| `SITE_SECURE_REGISTRATION_BUSINESS_ONBOARDING_PLAN.md` | Architecture + stages |
| `SITE_SECURE_REGISTRATION_BUSINESS_ONBOARDING_REPORT.md` | This report |
| `apps/web/src/lib/onboarding-business.ts` | Questionnaire constants / types |
| `apps/web/src/lib/onboarding-recommend.ts` | Catalog-backed recommender |
| `apps/web/src/lib/onboarding-checklist.ts` | Dynamic checklist builder |
| `apps/web/src/components/SmartBusinessOnboarding.tsx` | Multi-step wizard UI |
| `apps/web/src/components/OnboardingForm.tsx` | Export `BUSINESS_TYPES` |
| `apps/web/src/routes/onboarding.tsx` | Wire smart wizard + metadata + branding |
| `apps/web/tests/onboarding-recommend.test.ts` | Recommend + checklist tests |

**No new DB migrations.** No API router rewrite. No cloud touches.

---

## 4. Tests

| Suite | Result |
|-------|--------|
| `onboarding-recommend.test.ts` | **6 PASS** |
| `onboarding-persistence.test.tsx` | **13 PASS** (legacy OnboardingForm / SoloSetup) |
| `onboarding-site-secure.test.ts` | **5 PASS** |

**Not claimed:** full E2E browser registration with new Auth user (owner JWT refresh was previously broken after Auth re-register). Recommendation unit logic + existing onboarding persistence covered.

---

## 5. Security / multi-tenancy

- Create still uses authenticated `create_workspace_v2` + server-side Free plan grant  
- Intended plan cannot escalate entitlements client-side  
- Branding patch scoped to new workspace id from server response  
- No RLS weakening  
- No frontend-trusted workspace id for create  

---

## 6. Known limitations / remaining work (warnings)

1. **Register step** still lacks phone + ToS/Privacy checkboxes (Auth reuse intact; additive UI deferred to avoid breaking Auth).  
2. **Paid plan not auto-activated** — by existing API design; billing request / admin path remain.  
3. **Not every conditional enterprise branch** from the brief (subcontractor, branch count, sales-only ACL) — core conditionals (solo vs teams) shipped.  
4. **Personalized dashboard skin** — checklist helper ready; dashboard UI not fully re-skinned this round.  
5. **Post-create OnboardingSoloSetup** still runs (compatible); smart answers live in metadata for future personalization.  
6. **Logo upload** still “complete later” via settings (not forced in wizard).  

---

## 7. Final verdict

**PASS WITH WARNINGS**

Implemented a catalog-accurate smart business onboarding wizard (identity → ops → needs → package recommendation → catalog) on the existing local Auth/workspace architecture, with tests for recommendation and checklist, without cloud/production impact. Warnings: register phone/ToS not yet added; Free process-grant on create unchanged; dashboard personalization and some conditional deep-dives remain.
