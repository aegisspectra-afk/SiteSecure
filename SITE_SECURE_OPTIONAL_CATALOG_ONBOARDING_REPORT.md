# SITE SECURE — Optional Catalog During Workspace Onboarding

**Date:** 2026-12-01  
**Scope:** Local development only (no deploy, no cloud Sync-Forward, no commit/push)  
**Verdict:** **PASS**

---

## Current behavior (before → after)

| Path | Before | After |
|------|--------|-------|
| `create_workspace_v2` → `seed_workspace_defaults` | Always called `seed_starter_catalog` (15 SS-* sample products) | Seeds categories / quote-terms / B7 defaults only — **no** starter products |
| API `POST /api/v1/workspaces` | Implicit starter via DB defaults | `seed_starter_catalog` default **false**; seeds only when opted in |
| Onboarding UX | No catalog choice | Explicit equal choice: with / without catalog |
| Existing workspaces | — | **Unchanged** (no deletes, no bulk migration) |
| Add catalog later | `POST …/catalog/starter` | Still available (idempotent) |

---

## Files changed

### Database (local)
- `supabase/migrations/20261201220000_ss_optional_starter_catalog.sql` — remove starter call from `seed_workspace_defaults`
- `supabase/rollbacks/rollback_20261201220000_ss_optional_starter_catalog.sql`

### API
- `apps/api/app/routers/workspaces.py` — `WorkspaceCreate.seed_starter_catalog`, persist `catalog_choice`, `_maybe_seed_starter_catalog` (create + idempotent replay + incomplete resume)
- `apps/api/app/routers/auth.py` — draft field `catalog_choice`

### Client / Web
- `packages/api-client/src/index.ts` — `seed_starter_catalog`, `catalog_choice` types
- `apps/web/src/components/OnboardingForm.tsx` — equal A/B catalog choice + validation + save-later
- `apps/web/src/routes/onboarding.tsx` — wire choice into create + draft persistence
- `apps/web/src/i18n/he.ts` — Hebrew copy for choice + QuickAdd empty CTA
- `apps/web/src/components/quotes/cpq/QuoteQuickAdd.tsx` — empty-catalog CTA
- `apps/web/src/components/quotes/QuoteBuilder.tsx` — catalog probe + navigate to `/app/catalog`

### Tests
- `apps/api/tests/test_optional_starter_catalog_live.py` (new)
- `apps/api/tests/test_solo_product_defaults.py` — unit opt-in / default-off
- `apps/api/tests/test_q2_starter_catalog_live.py` — docstring; helper already opts in via `_owner_workspace`
- `apps/api/tests/test_d1_dashboard_live.py` — `_owner_workspace` passes `seed_starter_catalog: True`
- `apps/web/tests/onboarding-persistence.test.tsx`
- `apps/web/tests/quote-quick-add-b1.test.tsx`

---

## Database / API changes

1. **Local migration applied:** `seed_workspace_defaults` no longer invokes `seed_starter_catalog` (categories + `seed_quote_terms_b7` remain).
2. **API contract:**
   - `seed_starter_catalog: bool = False`
   - `onboarding_metadata.catalog_choice`: `with_catalog` | `without_catalog` (defaulted to `without_catalog` when omitted)
3. **Seeding rule:** starter runs iff `seed_starter_catalog` **or** `catalog_choice == "with_catalog"` (idempotent RPC).
4. **Draft:** `PATCH /me/onboarding-draft` accepts `catalog_choice` for resume persistence.
5. **Not touched:** cloud Supabase, Sync-Forward, quarantine, manufacturer/supplier catalog schema.

---

## Onboarding UX changes

- New required radiogroup on workspace step (RTL, AuthChoice, equal visual weight):
  - **להתחיל עם קטלוג** — enables starter initialization
  - **להתחיל ללא קטלוג** — no starter products
- Helper note: catalog can be added later without recreating the workspace
- Choice persisted on workspace `onboarding_metadata` and onboarding draft

---

## Catalog initialization behavior

```
create_workspace_v2
  → seed_workspace_defaults
       → seed_workspace_defaults_base   (categories / non-catalog defaults)
       → seed_quote_terms_b7            (terms + SS-SVC-MAINT-ANNUAL template SKU)
  → [API] seed_starter_catalog          ONLY if opted in
```

Infrastructure (`products`, RLS, `/catalog/starter`, Quick Add search) remains intact.

---

## Test results

| Suite | Result |
|-------|--------|
| `test_solo_product_defaults` (opt-in / default-off unit) | **2 passed** |
| `test_optional_starter_catalog_live` | **6 passed** |
| `test_q2_starter_catalog_live` | **4 passed** |
| Vitest `onboarding-persistence` + `quote-quick-add-b1` | **20 passed** |

Covered requirements:
1. New WS with catalog → 15 starter rows  
2. New WS without catalog → 0 starter rows  
3. `catalog_choice` persisted / defaults to `without_catalog`  
4. No starter products when opted out  
5. Expected starter when opted in  
6. Quote create without starter  
7. Free-text item without starter  
8. Existing data not deleted by this change  
9. Workspace isolation (cross-tenant starter POST denied)  
10. `POST /catalog/starter` after without-catalog path  

---

## Existing Workspace compatibility

- No product deletes, price changes, quote/customer mutations, or bulk catalog cleanup
- Live helpers that need starter products now pass `seed_starter_catalog: True` explicitly
- Catalog page “טען קטלוג התחלתי” remains available for later load

---

## Remaining issues / warnings

1. **B7 maintenance SKU:** `seed_quote_terms_b7` still inserts `SS-SVC-MAINT-ANNUAL` (quote-terms template). It is not starter catalog (`metadata.starter_catalog=v1`). QuickAdd empty CTA treats that SKU as non-catalog so “without catalog” still shows the helpful add-catalog CTA; catalog page product list may still show the one service row; header “טען קטלוג התחלתי” remains available.
2. **Incomplete resume / idempotent replay** re-applies starter only when opted in (idempotent). Changing choice after create via “Back” workspace edit does not re-seed or remove products (by design — no destructive cleanup).
3. **Manufacturer catalogs** intentionally not implemented.

---

## Recommendation — future manufacturer catalog architecture

Keep the current **workspace-scoped `products` + categories + RLS** model as the user’s owned catalog.

Suggested future layer (do not build now):
- Separate **read-only partner catalog** entities (`manufacturer_catalogs` / `supplier_catalog_items`) keyed by partner + SKU/model, with images, specs, compatibility, optional list price, and update feeds
- Explicit **“add to my workspace catalog”** copy action into `products` (never auto-merge into every workspace)
- Preserve workspace isolation; partner data is shared reference, workspace rows remain tenant-owned
- Onboarding choice today stays compatible: empty workspace catalog can later import from partner packs the same way as starter/manual/import

Avoid: hard-coding starter seed as mandatory, global product tables without `workspace_id`, or deleting workspace products when partner feeds update.

---

## Verdict

**PASS**

Catalog is optional at onboarding, choice persists, starter seeding is opt-in only, Quote Builder stays usable without starter products (free-text + empty CTA), and existing workspaces are untouched. Local only — no deploy / cloud / commit.
