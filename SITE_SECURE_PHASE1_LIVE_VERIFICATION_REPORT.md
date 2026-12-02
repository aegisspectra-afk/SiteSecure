# SITE SECURE — Phase 1 Live Verification Report

**Date:** 2026-12-02 (local)  
**Scope:** Test-environment recovery + live critical-flow verification for Customer Quote Approval + Digital Signature  
**Branch / worktree:** local `ss-quote-core-s1-s2`  
**Constraints honored:** LOCAL only · no Supabase Cloud · no Sync-Forward · no deploy · no production migrations · no DB reset · no user/workspace deletion · no commit/push · no product auth weakening  

**Final verdict: PASS WITH WARNINGS**

---

## 1. Root cause of the authentication blocker

| Factor | Finding |
|--------|---------|
| Stale owner JWT | `scripts/.tmp_import_token` could hold a **Cloud-issued** JWT while the API talks to **loopback** Supabase (`http://127.0.0.1:54321`) → session `401` |
| OTP / magic-link | Local GoTrue often returns `otp_expired` after Auth re-registration / re-verify; not reliable for harness |
| Hardcoded / reused token | Prior runs reused the file token without minting a fresh local session |
| Wrong owner identity | Non-preferred owners (e.g. `ss.phase3.a`) lack phone customers / share readiness; harness must prefer `shimdurac@gmail.com` (workspace `1606ce8b-…`) |
| Secondary gate (post-auth) | Draft Share is **VIEW-only** (`can_approve=false`). Formal `POST …/send` (requires `payment_terms`) is required before public approve/reject |

Auth was **not** disabled. Recovery uses local admin password-set + password-grant against loopback only, with Cloud JWT rejection.

---

## 2. Exact changes made to the test harness

### `apps/api/scripts/get_owner_token.py`
- Refuse non-loopback `SUPABASE_URL`
- Resolve owner via `VERIFY_OWNER_EMAIL` / preferred emails / active owner membership
- Admin-set known local harness password (no user delete)
- Password-grant fresh `access_token`
- Assert JWT `iss` is local; assert `sub` matches resolved user
- Overwrite `.tmp_import_token`

### `apps/api/scripts/verify_phase1_critical_flows.py`
- Always call `get_owner_token.py` at start (no stale JWT reuse)
- Seed / use customer with phone
- Create quotes with `payment_terms` (+ general terms)
- **Share while draft** → assert VIEW-only (`can_approve=false`, status stays `draft`)
- **`POST /send`** → unlock decisions; same public token then `can_approve=true`
- Separate request-changes quote: `payment_terms` → send → share → reject
- Assert `terms_accepted=false` blocked; consent `cqx_terms_v1` on events
- Assert approved revise returns `409 QUOTE_APPROVED_LOCKED` (product lock — not a revise bump)
- Portal offer: API-level check that approve does not require portal enrollment

**Product quote/signature code was not modified in this recovery round.**

---

## 3. Tests executed

| Suite | Result |
|-------|--------|
| `python -u scripts/verify_phase1_critical_flows.py` (LIVE local API `:8000` + Auth `:54321`) | **77/77 PASS** |
| `pytest` quote signature / PDF / public boundary / extras / share truth / terms / revision / A3 / snapshot | **60/60 PASS** |

Owner used: `shimdurac@gmail.com` · `user_id=6c66b51f-63e1-4de9-a1f0-528f36f5ee09` · `workspace_id=1606ce8b-2d21-4232-8b26-8ed8bc861c00`  
Artifacts: `apps/api/scripts/_verify_out/` (`report.json`, signed PDF, text extract, page PNG).

---

## 4. Live-flow results (A–G)

### A. Public Quote Access — PASS
- Public `GET /api/v1/public/quotes/{token}` returns 200 without business login
- Totals match live quote; draft share remains viewable

### B. Terms and Consent — PASS
- Client must send `terms_accepted=true` (false → 400)
- Audit/event metadata: `consent_text_version=cqx_terms_v1` + consent text persisted on `signed`/`approved`

### C. Quote Approval — PASS
- After formal send: `can_approve=true`; approve → `status=approved`
- Double-approve blocked (403); edit while approved blocked (403)
- Correct version (v1) recorded on signature artifact

### D. Digital Signature — PASS
- `signature_captured` + document artifact (`document_id`, checksum, storage_path, `quote_version`)
- Signer name `בודק אימות`; `documents` list includes `kind=signature`
- Events include `signed` + `approved`

### E. Request Changes — PASS
- Separate quote sent + shared; `POST …/reject` with reason
- Reason persisted; items not silently mutated

### F. Signed PDF — PASS
- Public + auth PDF endpoints return `%PDF`
- PyMuPDF inspect: Hebrew, approval markers, signer, payment/general terms, customer, SKU/camera, VAT/total, amount `1,279.12`

### G. Portal Offer — PASS WITH WARNINGS
- Approve succeeds with **no** `portal_required` API gate (offer is optional)
- Skip UX is **frontend-only** (`portalOfferDismissed` in `$token.tsx`); not browser-automated in this run
- Skipping cannot affect approval/signature at API layer (already approved before offer UI)

---

## 5–9. Verification matrix

| Area | Result | Evidence |
|------|--------|----------|
| 5. Approval | PASS | `approve_sign`, `public_status_approved`, `double_approve_blocked` |
| 6. Signature | PASS | artifact fields + `documents_signature_row` + events |
| 7. PDF | PASS | signed public/auth PDF + text markers |
| 8. Request-changes | PASS | reject 200, reason persisted, items intact |
| 9. Portal-offer | WARN | API optional; UI skip not E2E’d |

---

## 10. Remaining warnings

1. **Portal offer skip** not exercised in a real browser — UI-only dismiss; API already proves non-gating.
2. Harness **creates real local quotes** (Q-#####) by design; no destructive cleanup (per constraints).
3. PyMuPDF prints deprecated `fitz` import warning (cosmetic).
4. `customer_without_phone` sample may be absent in workspace; UI empty-state covered by unit tests.

---

## 11. Files modified

| File | Change |
|------|--------|
| `apps/api/scripts/get_owner_token.py` | Deterministic LOCAL password-grant auth for harness |
| `apps/api/scripts/verify_phase1_critical_flows.py` | Fresh token; send-before-approve; request-changes readiness; approved-lock revise assert; portal optional check |
| `SITE_SECURE_PHASE1_LIVE_VERIFICATION_REPORT.md` | This report (created) |

No application routers / signature product modules changed in this recovery.

---

## 12–13. LOCAL / Cloud / Git confirmation

| Guardrail | Status |
|-----------|--------|
| LOCAL development only | YES — API `127.0.0.1:8000`, Auth `127.0.0.1:54321` |
| Supabase Cloud | Untouched |
| Sync-Forward | Not performed |
| Deploy / production migrations | Not performed |
| DB reset / user or workspace delete | Not performed |
| Git commit / push | Not performed |

---

## Final Verdict

**PASS WITH WARNINGS** — Auth blocker resolved; full LOCAL live critical API flow for public access, consent, approval, signature, request-changes, and signed PDF verified (77/77). Remaining warning: portal-offer skip is UI-only and was not browser-E2E’d in this run.
