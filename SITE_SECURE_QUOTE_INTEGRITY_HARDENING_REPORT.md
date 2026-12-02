# SITE SECURE — Quote Integrity Hardening Report (Phase 1)

**Date:** 2026-03-02  
**Scope:** LOCAL only — no cloud, no deploy, no Sync-Forward, no git commit/push, no DB reset.  
**Basis:** `SITE_SECURE_SENT_QUOTE_EDITING_AUDIT.md` (MIXED/UNSAFE).  
**Final verdict:** **PASS WITH WARNINGS**

---

## Safety check

| Check | Result |
|-------|--------|
| API `Settings.supabase_url` | `http://127.0.0.1:54321` |
| Local Auth health | 200 |
| Local API health | 200 |
| Cloud / deploy / commit | Not performed |
| Existing customer quotes mutated | No — probes created isolated `Q-00003` only |

**LOCAL_OK — proceeded.**

---

## Audit findings confirmed (re-inspected in current code)

| Finding | Still true? |
|---------|-------------|
| Sent/viewed item modifications blocked (`QUOTE_EDITABLE=draft`, RLS draft-only writes) | Yes |
| Revise same `quotes.id`, `version++` | Yes |
| Live `quote_items` reused (not cloned) | Yes |
| Old public token version-bound via `quote_public_access.version` | Yes |
| Share remint could overwrite snapshot | **Was true; fixed in this phase** |
| Public view overlaid live `system_summary` | **Was true; fixed in this phase** |
| PDF on-demand (no stored blob) | Yes — remains |
| Cancel/discard revision not implemented | Yes — **left unimplemented** (unsafe with shared items) |

---

## Current behavior (after Phase 1)

1. **While sent/viewed:** commercial edits remain blocked.
2. **Revise:** same quote id → draft `version+1` (unchanged architecture).
3. **Send / share snapshot:**
   - Draft snapshot may refresh / upgrade once to a non-draft freeze.
   - Once snapshot status is non-draft (`sent`, `viewed`, `approved`, …), **`_upsert_version_snapshot` returns `kept` and does not overwrite**.
4. **Remint share** after send: mints a new token; **does not rewrite** the frozen commercial snapshot.
5. **Public assemble:** commercial content + `system_summary` come from `quote_versions.snapshot` only (no live CCTV overlay).
6. **PDF:** still generated on demand from assemble → version-bound commercial content after hardening; **not** a stored immutable artifact.
7. **Cancel/discard revision:** not implemented (architectural gap).

---

## Changes implemented

### 1. Write-once version snapshots

- Added `_FROZEN_SNAPSHOT_STATUSES`, `_snapshot_row_is_frozen`.
- `_upsert_version_snapshot` now:
  - Early-exits with `"kept"` if an existing row’s snapshot is already frozen.
  - Re-checks immediately before write (shrink remint race).
  - Allows draft refresh and one-time draft→sent upgrade.
  - Returns `"created" | "updated" | "kept"`.
- Unique `(quote_id, version)` already enforces version association.
- **No schema migration** (API-enforced write-once; service-role writer still trusted).

**Exception (documented):** `freeze_approval_on_version` may still patch snapshot **metadata** (status/signature) after approve. That is intentional and is not a commercial remint path.

### 2. Freeze customer-facing overlays

| Field group | Source after Phase 1 |
|-------------|----------------------|
| Line items, qty, prices, discounts, taxes, totals, terms, alternatives, company freeze | Snapshot `public` (already) |
| `system_summary` | **Now frozen into snapshot at send/share**; assemble no longer loads live `system_designs` |
| Item thumbnails | Derived from frozen item `catalog_snapshot` only |
| Site-tour photo **refs** | Frozen paths in snapshot; signed URLs resolved at read time |
| Lifecycle flags (`superseded`, `can_approve`, live `viewed_at`/`approved_at` overlays) | Still mixed live/access for UX — see warnings |

### 3. Revise UX

- Confirm dialog before revise (primary CTA + overflow menu).
- Copy: `אתה יוצר טיוטת שינוי. הגרסה הקודמת שנשלחה ללקוח נשמרת ולא תשתנה.`
- Persistent banner when `status===draft && version>1`: `עריכת גרסה חדשה — הגרסה הקודמת נשמרת.`
- Locked sent/viewed view shows version label.

### 4. Cancel / discard revision — STOPPED

**Not implemented.** Shared `quote_items` mean discarding a draft revision cannot restore prior lines without cloning or destructive rollback. Implementing discard without revision-isolated items would risk mutating the working set that feeds the next send, or falsely implying restore.

**Required for a safe discard:** version-scoped item rows (or deep clone on revise + pointer restore), plus explicit abandon endpoint that never deletes prior `quote_versions` / tokens / documents.

### 5. PDF integrity

- Public PDF uses `_assemble` → after this phase, commercial body is snapshot-bound.
- **Not claimed immutable as a file:** no content-addressed stored PDF per send; renderer/template code changes can still alter pixels for the same JSON.
- Probe verified both v1 and v2 PDF endpoints return PDF bytes; v1 commercial lines stay intact after v2 edits.

---

## Files modified

| File | Change |
|------|--------|
| `apps/api/app/routers/quotes.py` | Write-once snapshot upsert + freeze `system_summary` into snapshot |
| `apps/api/app/routers/public_quotes.py` | Remove live CCTV overlay from `_assemble` |
| `apps/api/app/quote_snapshot.py` | Include `system_summary` in `public_payload` |
| `apps/web/src/i18n/he.ts` | Revise confirm / banner / version labels |
| `apps/web/src/components/quotes/QuoteBuilder.tsx` | Confirm dialog + revision banner |
| `apps/api/tests/test_quote_integrity_hardening.py` | **New** unit tests |
| `apps/api/scripts/_probe_quote_integrity_hardening.py` | **New** isolated live probe |

## APIs modified (behavior)

- `POST .../quotes/{id}/send` — snapshot create/upgrade only; never overwrite frozen
- `POST .../quotes/{id}/share` — remint token; keep frozen snapshot
- `GET /public/quotes/{token}` (+ `/pdf`) — no live `system_summary` overlay

## Database / schema changes

**None.** Write-once is API-enforced. Existing `UNIQUE (quote_id, version)` retained.

---

## Snapshot protection strategy

```
draft share  → upsert/refresh draft snapshot (mutable)
send         → upgrade draft→sent OR create sent snapshot (freeze)
later remint → KEEP frozen snapshot; mint new token only
revise       → bump live version; prior snapshot rows untouched
send vN+1    → create NEW snapshot row for new version
approve      → may patch signature metadata onto that version only
```

---

## Version / customer-facing behavior

- Old token → prior version snapshot; `superseded` when live version differs; cannot approve.
- New send → new token + new version snapshot.
- Remint after send → commercial snapshot unchanged (verified).
- Live item deletes after revise → do not change old public lines (verified).

---

## PDF limitations (warnings)

- On-demand generation only — no stored PDF blob / hash.
- Template engine / logo signing can change presentation without changing commercial JSON.
- Do **not** treat PDF bytes as a legal archive until a stored-artifact phase exists.

---

## Revision UX changes

- Mandatory confirm before revise.
- Clear Hebrew warning that prior sent version is preserved.
- Draft revision banner with current vs previous version labels.

---

## Cancel/discard behavior

**Unimplemented — architectural gap documented.** Leaving the builder does not revert server-side item deletes on the draft revision.

---

## Tests executed

| Suite | Result |
|-------|--------|
| `tests/test_quote_integrity_hardening.py` (7) | PASS |
| `tests/test_quote_revision_q5.py` | PASS |
| `tests/test_quote_a3_outbound_integrity.py` | PASS |
| `test_ss_s2…::test_send_after_share_publishes_current_lines` | PASS |
| `test_ss_s2…::test_revise_sent_quote_bumps_version` | PASS |
| Live probe `scripts/_probe_quote_integrity_hardening.py` (`Q-00003`) | **PROBE PASS** |

### Live probe highlights

- Remint did not change v1 lines/total (`after_remint_unchanged: true`)
- After revise + delete camera: old token still camera+NVR (`v1_preserved: true`)
- After send v2 + remint: v1 still intact (`v1_still_preserved: true`)
- v2 public = NVR only; PDFs OK for both tokens

Artifact: `apps/api/scripts/_verify_out/quote_integrity_hardening_probe.json`

---

## Known warnings

1. **No discard-revision** — shared `quote_items` working set.
2. **No stored PDF artifact** — version-bound content, not byte-immutable archive.
3. **Approve still patches snapshot** for signature freeze (metadata only).
4. **Legacy snapshots** without `system_summary` will show none (no live backfill — intentional).
5. **Live lifecycle overlays** (`viewed_at` / `approved_at` from live quote row) can still appear on assemble for UX; commercial lines are snapshot-bound.
6. **Write-once is API-level**, not a DB trigger/RLS deny on `quote_versions` UPDATE — service role could still patch outside this path.
7. TanStack route export bundle warnings / stale browser auth are unrelated.

---

## Remaining architectural gaps (future)

- Revision-isolated `quote_items` (or clone-on-revise) + safe discard.
- DB write-once enforcement (trigger / revoke UPDATE on frozen rows).
- Stored PDF + content hash per `(quote_id, version)` send.
- Freeze remaining UX overlays (decision timestamps) into snapshot for historical tokens.
- Optional: revoke-or-supersede reminted tokens policy documentation.

---

## Manual verification (LOCAL)

1. Create draft → add lines → Send → open public link; note lines/total.
2. Share remint → reload **old** link → same lines/total.
3. Revise → confirm dialog shows preservation warning → banner appears on draft v2.
4. Delete a line on v2 → old public link unchanged; cannot approve.
5. Send v2 → new link shows revised lines; old link still original.
6. PDF download for both tokens matches respective versions’ lines.

---

## Final verdict

**PASS WITH WARNINGS**

Phase 1 goals met for write-once sent snapshots, customer-facing snapshot consistency for commercial fields + `system_summary`, revise UX clarity, and tests. Cancel/discard and stored-PDF immutability correctly deferred rather than faked.
