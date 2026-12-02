# SITE SECURE — Full Onboarding Flow Audit Report

**Date:** 2026-12-02  
**Scope:** LOCAL development only (loopback Supabase + Vite + API)  
**Verdict:** **PASS WITH WARNINGS**

---

## 1. Current registration flow (as-built)

```mermaid
flowchart TD
  A[Register / Login] --> B{Session has workspace?}
  B -->|No| C[/onboarding profile]
  B -->|Yes + owner + onboarding_completed === false| C
  B -->|Yes + completed| D[/app/dashboard]
  C --> E[SmartBusinessOnboarding]
  E --> S1[Step 1 identity — business details]
  S1 --> S2[Step 2 operations — team / domains / workflow]
  S2 --> S3[Step 3 start — goals / catalog / brand / VAT]
  S3 -->|התחל לעבוד| F[createWorkspace OR patch incomplete WS]
  F --> G[patchWorkspace vat/tz]
  G --> H[patchWorkspaceSettings branding]
  H --> I[POST /onboarding/complete]
  I --> J[clear draft + signup intent]
  J --> K[refresh session]
  K --> D
  F -.->|LEGACY BUG path before fix| L[setCreated + ownerConfirmed]
  L --> M[OnboardingSoloSetup personalize]
  M -->|שמור/דלג + start working| I
```

**Exact failure condition (pre-fix):**

After Smart Step 3 `התחל לעבוד`, `onboarding.tsx` created the workspace, optionally patched settings, then:

```ts
setOwnerConfirmed(true);
setCreated(true);
return; // ← never called completeWorkspaceOnboarding
```

That made:

```ts
inSetupPhase = setupWorkspaceId && ownerConfirmed && created && !editingWorkspaceDetails
```

evaluate to **true**, so the UI switched to `OnboardingSoloSetup` (`personalize`) — document preview, brand color, work focus, VAT, «שמור והמשך» / «דלג על שלב זה».

Auth rail labeled that screen as step **02 «התאמת סביבה»**, which matched the user’s report of “returning to Step 2”.

Secondary console error:

```
PATCH /api/v1/workspaces/{id}/settings 400
```

Root cause: `toBrandingNumberType("exempt")` → `"id_or_dealer"` and `"partnership"` → `"partnership"`, both **outside** `BUSINESS_NUMBER_TYPES` in `company_profile.validate_branding_values`. Error was swallowed in UI catch, but Network still showed 400.

**Route guard that would bounce incomplete owners:**

`isIncompleteOwnerWorkspace(membership)` → `role_key === "owner" && onboarding_completed === false` → `landingPathForSession` / `/onboarding` Navigate.

---

## 2. Routes & components

| Layer | Path / symbol |
|-------|----------------|
| Route | `/onboarding` → `apps/web/src/routes/onboarding.tsx` |
| Smart wizard | `SmartBusinessOnboarding.tsx` |
| Legacy solo personalize | `OnboardingSoloSetup.tsx` (fallback for incomplete WS that never completed) |
| Profile shell form | `OnboardingForm.tsx` |
| Step rail | `auth/AuthStepRail.tsx` → `onboardingSteps()` |
| Session routing | `lib/auth-routes.ts` (`landingPathForSession`, `isIncompleteOwnerWorkspace`, `afterAuthPath`) |
| Branding map | `lib/onboarding-business.ts` → `toBrandingNumberType` |
| App entry | `/app`, `/app/dashboard` |

---

## 3. API endpoints involved

| Method | Endpoint | Role |
|--------|----------|------|
| PATCH | `/api/v1/me` | Profile full_name |
| GET/PATCH | `/api/v1/me/onboarding-draft` | Draft across steps |
| GET | `/api/v1/auth/session` | Hydrate memberships + `onboarding_completed` |
| POST | `/api/v1/workspaces` | Idempotent create (`Idempotency-Key`, `onboarding: true`, optional `seed_starter_catalog`) |
| PATCH | `/api/v1/workspaces/{id}` | vat / timezone / business_type |
| PATCH | `/api/v1/workspaces/{id}/onboarding` | Progress metadata while incomplete |
| PATCH | `/api/v1/workspaces/{id}/settings` | Branding + quotes.show_vat |
| POST | `/api/v1/workspaces/{id}/onboarding/complete` | Sets `onboarding_completed_at`, clears draft |

Complete requires: name ≥2, allowed `business_type`, `vat_percent`, `timezone`.

---

## 4. Data persistence between steps

| Stage | Storage |
|-------|---------|
| Profile | `profiles.full_name` + draft.step=`profile`/`workspace` |
| Steps 1–3 answers | `profiles.onboarding_draft` (+ preferences.smart_onboarding) |
| Workspace create | `workspaces` row + membership owner; metadata specialties/team/catalog/plan |
| Branding / VAT prefs | `workspace_settings.branding`, `quotes.show_vat`; `workspaces.vat_percent` |
| Completion | `workspaces.onboarding_completed_at` NOT NULL → session `onboarding_completed: true`; draft cleared to `{}` |

Catalog choice: `seed_starter_catalog` on create when `with_catalog`; preference retained in metadata.

---

## 5. Exact condition that returned user to “Step 2”

1. `completeWorkspaceOnboarding` **not called** after smart create.  
2. `onboarding_completed` stayed **false**.  
3. `setCreated(true)` + `setOwnerConfirmed(true)` → `inSetupPhase === true`.  
4. Render gate mounted `OnboardingSoloSetup` personalize (rail step 02).  

Not a random race: deterministic UI branch after successful create.

---

## 6. Fixes applied

1. **`onboarding.tsx`** — after successful create **or** incomplete-workspace update, call `completeWorkspaceOnboarding` with vat/tz/business_type/prefs, skip optional `first_customer`/`first_quote`, then `setEntering(true)` → refresh → navigate to Dashboard. SoloSetup no longer mounts on the happy path.  
2. **`toBrandingNumberType`** — `exempt`→`exempt_dealer`, `partnership`→`other` (allowlist-safe).  
3. **Website normalize** — prepend `https://` when missing scheme before settings patch.  
4. **Step 3 UX** — brand color, work focus, VAT checkbox folded into Smart Step 3 so prefs are collected before complete (no forced SoloSetup).  
5. Unit test `apps/web/tests/onboarding-branding-type.test.ts`.  
6. Live probe `apps/api/scripts/_probe_onboarding_complete_flow.py`.

No cloud, no migrations, no commit/push, no DB reset, no user/workspace deletes.

---

## 7. Live E2E results

### API probe (`_probe_onboarding_complete_flow.py`)

| Check | Result |
|-------|--------|
| Signup + password grant | PASS |
| Draft persist | PASS |
| Create incomplete workspace | PASS |
| Branding `exempt_dealer` / valid types | PASS |
| Legacy bad types still 400 (`id_or_dealer`, `partnership`) | PASS (expected) |
| Complete → `onboarding_completed=true` | PASS |
| Session membership completed | PASS |
| Draft cleared | PASS |
| Create with starter catalog + complete | PASS |
| Post-complete second `POST /workspaces` blocked | **FAIL** — API created a second workspace for same owner |

Summary: **22/23** (duplicate-WS after complete is API-level; frontend does not re-create after completion).

### Browser (existing incomplete owner `shimdurac@gmail.com` / workspace «איליה מיגון»)

| Step | Result |
|------|--------|
| Was stuck on SoloSetup personalize | Observed (pre-completion state) |
| Re-ran Smart 1→2→3 with new prefs UI | PASS |
| Clicked **התחל לעבוד** | PASS |
| Landed `/app/dashboard` | **PASS** |
| Hard navigate refresh `/app/dashboard` | PASS — stayed on Dashboard |
| Navigate `/onboarding` after complete | PASS — redirected to `/app/dashboard` |
| Logout → `/login` | PASS |

### Unit

`onboarding-branding-type.test.ts` — **2/2 PASS**.

---

## 8. Refresh & re-login

- Refresh after completion: stays on Dashboard (`onboarding_completed !== false`).  
- Visiting `/onboarding` when complete: redirected via `afterAuthPath` / session guard.  
- Logout confirmed. Full password re-login for this Google-linked account was not re-driven in-browser (no local password in session); session-complete + `/onboarding` redirect covers the guard that previously bounced incomplete owners.

---

## 9. Additional UX issues found

1. **Dual personalize surfaces:** SoloSetup remains for incomplete workspaces that were created before this fix (or mid-legacy path). Rail still labels Solo personalize as «התאמת סביבה».  
2. **Catalog on Step 3** while product target lists catalog under Step 2 — functional, slight order mismatch.  
3. **Heading drift:** when editing an existing incomplete workspace inside Smart wizard, heading can show «הסביבה שלכם מוכנה» (`created` branch) instead of the current wizard step title.  
4. **API allows a second workspace** after onboarding is already completed (idempotent reuse only while incomplete). Frontend happy path does not trigger this.  
5. TanStack Router code-split warnings on named page exports (unrelated noise).  
6. Step 3 packs goals + catalog + brand/VAT — dense but acceptable; no need to invent more questions.

---

## 10. Recommendations

1. Harden `POST /workspaces` for owners who already have a **completed** workspace (reject or require explicit multi-ws entitlement).  
2. Move catalog choice into Step 2 to match the product UX target; keep Step 3 as preferences-only.  
3. Fix Auth heading so smart wizard always shows identity/operations/start titles even when `created` is true during edit.  
4. Eventually retire or narrow SoloSetup once all incomplete owners are migrated through smart complete.  
5. Keep Save for later / Back / Skip paths covered by existing draft APIs (already wired).

---

## Verdict

**PASS WITH WARNINGS**

- Critical bug fixed: **התחל לעבוד** now completes onboarding and opens Dashboard (live verified).  
- Branding 400 root cause fixed.  
- Refresh and completed-user `/onboarding` bounce verified.  
- Warnings: post-complete API can still create another workspace; catalog step order; SoloSetup/heading leftovers.
