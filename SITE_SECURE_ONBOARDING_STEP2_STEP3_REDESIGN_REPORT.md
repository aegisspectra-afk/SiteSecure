# SITE SECURE — Onboarding Step 2 + Step 3 Redesign Report

**Date:** 2026-12-02  
**Scope:** LOCAL only — no cloud, deploy, Sync-Forward, migrations, commit, or push.  
**Final verdict:** **PASS WITH WARNINGS**

---

## 1. Why the previous redesign was not visibly “done”

Investigated the live `/onboarding` route (`apps/web/src/routes/onboarding.tsx`).

| Finding | Detail |
|---------|--------|
| Correct component | After profile, the route renders **`SmartBusinessOnboarding`** (not `OnboardingForm`). |
| Step 2 source | Previous pass **did** rewrite the `operations` panel (`data-testid="onboarding-workspace-fit"`) and removed who-uses / jobs / work-types from that panel. |
| Why it still felt like a survey | The wizard still had **5 inner steps**: identity → operations → **needs (18+12 chips)** → **package** → catalog. After Step 2, users immediately hit the long module questionnaire. |
| Outer progress mismatch | `AuthStepRail.onboardingSteps("workspace")` marked **01** as current for the entire Smart wizard, so the chrome never looked like a clean 02/03 progression. |
| Possible stale UI | Hard refresh may still be needed if Vite HMR did not replace the bundle; source no longer contains the old Step 2 survey strings. |

**Conclusion:** The prior redesign was applied to the right component for Step 2 content, but the overall funnel UX was still a long questionnaire because Step 3 (`needs` + `package`) was never redesigned and progress chrome stayed wrong.

---

## 2. Actual components / routes modified

| Path | Role |
|------|------|
| `apps/web/src/routes/onboarding.tsx` | Live onboarding route; wizard step → rail; persist `start_focus` |
| `apps/web/src/components/SmartBusinessOnboarding.tsx` | Real Step 2 + Step 3 UI |
| `apps/web/src/lib/onboarding-business.ts` | 3-step wizard + `START_FOCUS_OPTIONS` |
| `apps/web/src/components/auth/AuthStepRail.tsx` | Outer 01/02/03 status mapping |
| `apps/web/tests/onboarding-step2-workspace-fit.test.tsx` | UI/persistence tests |

Not used for this funnel: `OnboardingForm` (legacy profile/workspace fallback), `OnboardingSoloSetup` (post-create personalize).

---

## 3. Step 2 — Before / After

### Before
Long operations survey (who uses, jobs/month, work types, field teams) plus a separate specialties step in older builds; dense vertical form.

### After (live route)
Single panel **התאמת סביבת העבודה** (`onboarding-workspace-fit`):

1. Business size — compact radio cards  
2. Specialties — multi-select chips  
3. Current workflow — optional chips  

Removed from UI: who-uses, jobs/month, work types, field teams. Solo helper text only.

---

## 4. Step 3 — Before / After

### Before
`needs`: ~18 module chips + ~12 goal chips, then separate package picker, then catalog.

### After (live route)
Single panel **מתחילים לעבוד** (`onboarding-start-working`):

- **מה תרצה לשפר קודם?** — 6 compact icon cards, max 3  
- **דלג, אני רוצה להתחיל לעבוד**  
- Catalog choice preserved (with / without)  
- Primary CTA: **התחל לעבוד**  

Package selection auto-derived via `recommendPlan` (no survey step).

Wizard length: **3 steps** (`identity` → `operations` → `start`).

---

## 5. UX decisions

- Collapse funnel to match Auth rail (על העסק / התאמת סביבה / מתחילים לעבוד).  
- Focus cards map to `needs`/`goals` for plan recommendation without exposing the full module matrix.  
- Skip focus is allowed; catalog remains required for create.  
- Infer solo `whoUses` / `fieldTeams` when “אני לבד” for recommendation compatibility.  
- Keep explicit catalog choice; no auto seeding.

---

## 6. Files changed

Listed in §2. No DB migrations.

---

## 7. Persistence verification

- Save later stores `specialties`, `team_size`, `catalog_choice`, `operations.workflow`, and `start_focus` under `preferences.smart_onboarding`.  
- Resume hydrates operations + `initialStartFocus`.  
- Create workspace payload includes `startFocus`, mapped needs/goals, catalog choice, intended plan.  
- Skip focus → `startFocus: []`, create still succeeds with catalog.

---

## 8. Test results

```
tests/onboarding-step2-workspace-fit.test.tsx  — 7 passed
tests/onboarding-recommend.test.ts             — 6 passed
tests/onboarding-persistence.test.tsx          — 13 passed
Total: 26 passed
```

Assertions include: absence of old survey copy, max-3 focus, skip, catalog, save-later, rail statuses, 3-step wizard ids.

---

## 9. Responsive / visual verification

- Step 2: responsive grids / wrapping chips (code + unit coverage).  
- Step 3: 1→2 column focus grid; catalog stacked; RTL retained via AuthLayout.  
- Automated browser screenshots of authenticated onboarding were **not** captured (login-gated).  
- **Manual check required:** hard-refresh `http://localhost:5173/onboarding` after login and confirm:
  - Step 2 shows `onboarding-workspace-fit` (no “מי ישתמש” / “כמה עבודות”).
  - Step 3 shows `onboarding-start-working` with 6 cards + skip + catalog (no “מה חשוב לך לנהל”).
  - Progress rail moves 01 → 02 → 03.

---

## 10. Screenshots

Not attached (auth-gated local session). Use DevTools / Cursor browser after login; look for test ids above.

---

## 11. Remaining issues / warnings

1. Hard refresh may be required to drop a stale Vite bundle.  
2. `OnboardingSoloSetup` (post-workspace personalize) is unchanged — separate flow.  
3. `OnboardingForm` specialty keys still include older ids for legacy path; Smart path uses the new specialty list.  
4. Plan recommendation no longer nudged by jobs/month UI (team size + focus mapping remain).  

---

## Verdict

**PASS WITH WARNINGS** — Live `SmartBusinessOnboarding` route now has a real 3-step funnel with redesigned Step 2 and Step 3; tests pass. Visual confirmation still depends on a hard-refreshed authenticated local session (screenshots not captured here).
