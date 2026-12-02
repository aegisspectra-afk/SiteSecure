# SITE SECURE — Dashboard UX Upgrade Report

**Date:** 2026-12-02 (local)  
**Branch:** `ss-quote-core-s1-s2`  
**Environment:** LOCAL only (`SUPABASE_URL=http://127.0.0.1:54321`)  

**Final verdict: PASS WITH WARNINGS**

Audit companion: `SITE_SECURE_DASHBOARD_UX_AUDIT.md`

---

## Summary of changes

Upgraded the existing `/app/dashboard` command center **without** a rewrite or new KPI/alert engine:

1. **Header** — Always-visible time-aware greeting (existing `dayPeriod`) + clearer status:
   - Quiet: “אתה מעודכן…” + “הנה תמונת המצב…”
   - Busy: attention + today’s work counts
2. **KPI signals** — Attention / Today / Open quotes tiles are navigable (anchors or `/app/quotes`) with accessible labels
3. **Attention Center** — Always rendered outside activation (calm empty state when queue is empty)
4. **Today** — Stronger empty copy (“היום פנוי מעבודות”) + CTAs to today calendar / projects
5. **Unscheduled work** — Office ops/observe now receive `dashboard.unscheduled` from the existing builder; UI panel when items exist
6. **Recent Activity** — Always shown outside activation with honest empty state (no fabricated events)
7. **Quick Actions** — Preserved primary quote + secondary tools pattern

No mock KPIs. Quote value remains distinct from revenue. Vanity metrics still blocked server-side.

---

## Components modified

| File | Change |
|------|--------|
| `apps/web/src/components/dashboard/OpsDashboard.tsx` | Always show Attention/Activity; mount Unscheduled |
| `apps/web/src/components/dashboard/DashboardCommandHero.tsx` | Status lines + clickable signals |
| `apps/web/src/components/dashboard/ActiveWork.tsx` | Empty CTAs + anchor id |
| `apps/web/src/components/dashboard/DashboardActivity.tsx` | Empty state |
| `apps/web/src/i18n/he.ts` | Status / empty / unscheduled copy |
| `apps/api/app/dashboard.py` | Expose `unscheduled` for ops/observe |
| `apps/api/tests/test_dashboard.py` | Unscheduled coverage |
| `apps/web/tests/dashboard.test.tsx` | Expect calm Attention rail |
| `apps/web/tests/dashboard-ux-upgrade.test.tsx` | New upgrade tests |

## Components created

| File | Role |
|------|------|
| `apps/web/src/components/dashboard/UnscheduledWork.tsx` | Office unscheduled list (reuses API items) |

---

## Data sources used

- Existing `GET /workspaces/{id}/dashboard` → `build_dashboard`
- Client lead merge into attention (unchanged)
- Usage / activation probes (unchanged)
- **No** new tables, alert DB, or dashboard-specific aggregation service

---

## Features implemented

| Feature | Status |
|---------|--------|
| Personalized Hebrew greeting + date | Implemented (existing + copy) |
| Status summary from real attention/today | Implemented |
| Navigable KPI signal tiles | Implemented |
| Attention Center always visible (calm empty) | Implemented |
| Smart Today empty state | Implemented |
| Unscheduled work on office home | Implemented (ops/observe) |
| Recent Activity empty state | Implemented |
| Quick Actions preserved | Implemented |
| Workspace/role gates preserved | Implemented |

## Intentionally not implemented

| Item | Reason |
|------|--------|
| New alert database | Prefer derive-from-records (already in API) |
| Fabricated charts/trends | Insufficient / forbidden vanity |
| Field start-work CTAs on office home | Field flow lives on `/app/today` |
| Solo vs enterprise profile engine | No reliable business-profile model; role/board gates already exist |
| Invoiced amount / actual revenue as primary KPI | Avoid mislabeling quote value |
| Browser visual QA at 390/768/1440 | Not run this round (WARN) |
| Offline banner on office dashboard | Field-only today |

---

## Tests executed

| Suite | Result |
|-------|--------|
| `apps/api/tests/test_dashboard.py` | **12 passed** |
| `vitest` dashboard.test + command-center + dedupe + ux-upgrade | **65 passed** |

---

## Known warnings

1. **No manual browser walkthrough** of the live authenticated dashboard in this round (logic covered by unit/component tests).
2. Unscheduled office panel appears **only when** the API returns undated scheduled jobs; empty unscheduled is omitted (not a permanent empty widget).
3. Activation / sparse workbench path still hides Attention/Activity by design until the workspace has its first quote.
4. Local API process may need reload to pick up `unscheduled` for ops if started before the change.

---

## Manual verification steps (LOCAL)

1. Confirm `.env` `SUPABASE_URL` is loopback.
2. Open `/app/dashboard` as owner with real data.
3. Verify greeting + status line; calm Attention when queue empty.
4. Click signal tiles → attention anchor / today anchor / quotes.
5. With an undated assigned job, confirm Unscheduled panel links to the job.
6. Confirm no “revenue” vanity labels; quote balance still links to analytics.

---

## Security considerations

- Still gated by `dashboard.view` + role home variants
- Workspace-scoped PostgREST queries unchanged
- No client-trusted KPI fabrication
- Unscheduled uses same job visibility rules as the builder

---

## LOCAL confirmation

Cloud · Sync-Forward · deploy · production migrations · DB reset · user/workspace deletion · git commit/push — **not performed**.

---

## Final verdict

**PASS WITH WARNINGS** — Command-center hierarchy improved on the existing dashboard architecture with real data only; browser visual verification and broader personalization remain outstanding.
