# SITE SECURE — Onboarding Step 2 UX Redesign Report

**Date:** 2026-12-02  
**Scope:** LOCAL only — no cloud, deploy, Sync-Forward, migrations, or git commit/push.  
**Final verdict:** **PASS WITH WARNINGS**

---

## Before / After

### Before
- Separate wizard steps: **specialties** then long **operations** survey.
- Operations showed many questions at once: team size, who uses SITE SECURE, workflow, jobs/month, work types, field teams.
- Felt like a questionnaire; heavy cards; high cognitive load.
- Progress: **6** steps (`1/6` …).

### After
- Single merged step: **התאמת סביבת העבודה** (`operations`).
- Only three sections:
  1. **גודל העסק** (required) — compact selectable cards
  2. **תחומי פעילות** (multi-select chips)
  3. **איך מנהלים כיום** (optional chips)
- Removed from this step: who-uses, jobs/month, work types, field-teams UI.
- Framing copy: workspace setup, not a survey; note that settings can change later.
- Solo helper: “אפשר להוסיף עובדים ומשתמשים בהמשך.”
- Progress: **5** steps (`2/5` on this screen). Catalog choice step unchanged at the end.

---

## UX decisions

| Decision | Rationale |
|----------|-----------|
| Merge specialties + operations | One “workspace fit” screen; fewer hops |
| Drop who-uses / jobs / work-types / field teams from UI | Not needed to create a workspace; invite/roles later |
| Infer `whoUses=solo` / `fieldTeams=none` when “אני לבד” | Keeps plan recommendation signals without asking |
| Specialties optional | Lower friction; team size remains the only hard gate on this step |
| Workflow optional | Matches brief; still persisted when chosen |
| Compact AuthChoice density | SaaS chip/card feel without nested heavy cards |
| Keep needs / package / catalog steps | Preserve plan recommendation + catalog choice; no unrelated redesign |

---

## Files changed

| File | Change |
|------|--------|
| `apps/web/src/lib/onboarding-business.ts` | Slim specialty labels; workflow labels; remove specialties wizard step; `normalizeWizardStepId` |
| `apps/web/src/components/SmartBusinessOnboarding.tsx` | Redesigned workspace-fit UI; removed survey blocks; `onContinue` persistence; solo inference |
| `apps/web/src/routes/onboarding.tsx` | Resume `initialOperations` from draft preferences |
| `apps/web/tests/onboarding-step2-workspace-fit.test.tsx` | **New** Step 2 tests |

---

## Persistence verification

- Save later still sends `teamSize`, `specialties`, and full `answers` (including `operations.workflow`) via existing `patchOnboardingDraft`.
- Resume hydrates specialties/team size as before; workflow/ops resume from `preferences.smart_onboarding.operations`.
- Legacy draft step id `specialties` maps to `operations` via `normalizeWizardStepId` (for any future resume helpers).
- Catalog choice step and create payload unchanged.

---

## Tests

```
tests/onboarding-step2-workspace-fit.test.tsx  — 5 passed
tests/onboarding-recommend.test.ts             — 6 passed
tests/onboarding-persistence.test.tsx          — 13 passed
```

Covered: team size validation, multi specialty, optional workflow, advance to needs, save-later payload, back to identity, wizard step list, removed questions absent from DOM.

---

## Responsive / a11y

- RTL preserved (existing auth layout).
- Team size: 1 / 2 / 3-col grid by breakpoint.
- Specialties & workflow: wrapping chips (`inline` AuthChoice).
- Radiogroup for team size; toggle `aria-pressed` for multi-select; section labels via `aria-labelledby`.
- Focus styles from existing AuthChoice tokens.
- Manual browser screenshot not captured in this pass (automated DOM coverage instead).

---

## Remaining issues / warnings

1. **Wizard still 5 steps** (identity → workspace-fit → needs → package → catalog), not a literal 3-step funnel. Needs/package kept for plan fit + catalog without a broader rewrite.
2. **Legacy specialty ids** (`fire_safety`, `smart_home`, `electrical`, `other`) may still exist in old drafts; they are no longer offered in UI but remain harmless in saved arrays.
3. **Jobs/month no longer collected** in UI — Pro nudge that depended solely on high job volume is weaker unless team size / needs imply it (team size ≥2 still nudges Pro).
4. No visual screenshot artifact in repo for this pass.

---

## Manual check (LOCAL)

1. Register / open onboarding → Step 1 → המשך.
2. Confirm Step 2 title **התאמת סביבת העבודה** and only the three sections.
3. Select solo → helper text; multi specialties; optional WhatsApp; המשך → needs.
4. חזרה → identity; שמירה להמשך → draft saved toast.
5. Continue through package + catalog choice unchanged.

---

## Verdict

**PASS WITH WARNINGS** — Step 2 redesigned into a compact workspace-fit screen with persistence and tests intact; full 3-step funnel consolidation left for a later pass if desired.
