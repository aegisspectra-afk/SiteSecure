# SITE SECURE — Customer Portal Implementation Report (Phase 2)

**Date:** 2026-12-02 (local)  
**Branch:** `ss-quote-core-s1-s2`  
**Environment:** LOCAL Supabase `127.0.0.1:54321` · API `127.0.0.1:8000`  

**Final verdict: PASS WITH WARNINGS**

Companion architecture: `SITE_SECURE_CUSTOMER_PORTAL_ARCHITECTURE.md`

---

## 1. Architecture audit (summary)

Existing foundation was reused, not duplicated:

| Layer | Existing | Action |
|-------|----------|--------|
| Customer CRM | `customers`, contacts, sites | Reuse |
| Portal grants | `customer_portal_access` + invites + OTP sessions | Reuse + ensure-on-offer |
| Auth | Staff JWT ≠ Portal OTP / invite JWT | Keep separated |
| Quotes / sign | Public `/q` + `quote_public_access` | Portal opens via mint; no second signer |
| Service / docs | Portal create call + signed download URLs | Extended UI |
| Systems | `systems` + `equipment` tables | Newly projected to portal home |

Portal principals never join `workspace_memberships`. Authorization is API + service_role after grant checks.

---

## 2–4. Customer model · Auth · Account linking

**Implemented + tested**

- Linking path after signature: `POST /api/v1/public/quotes/{token}/portal-offer`
  - Requires **approved** quote for that public token (server loads `customer_id` from quote)
  - Ensures `customer_portal_access` (invited) using CRM email or synthetic portal email
  - Prefers **OTP** when customer phone exists; else **email invite** token
  - Does **not** trust client-supplied customer IDs
  - Draft/non-approved → `403 RESOURCE_STATE`
- Existing OTP login + staff invite/accept remain

**Live verified (LOCAL):** ensure on approved Q-00009 → `mode=otp`, phone hint, grant `invited`; draft blocked.

---

## 5–6. Portal routing · UI

| Route | Status |
|-------|--------|
| `/portal` dashboard | Implemented |
| `/portal/login` (+ `?phone=`) | Implemented |
| `/portal/quotes` | Enhanced |
| `/portal/systems` | **New** |
| `/portal/service` | History + request form |
| `/portal/documents` | **New** |
| `/portal/profile` | **New** (read-only) |
| `/portal/installations`, `/warranties`, `/sites/$id`, `/invite`, `/choose` | Existing kept |
| `PortalShell` | Bottom nav: ראשי · הצעות · מערכות · שירות + **עוד** sheet |

Hebrew RTL, mobile-first, ≤4 primary tabs per mobile guidelines.

---

## 7. Dashboard

**Implemented:** `שלום, [Name]` + subtitle; real counts for pending quotes, open service, systems, documents; empty states in Hebrew. No fake data.

---

## 8. Quotes

**Implemented:** list with status labels (ממתינה / אושרה / נחתמה / נדחתה…); open pending quotes via existing `openPortalQuote` → public approve/sign flow.  
**Not bypassed:** consent `cqx_terms_v1`, signature, audit remain on public quote API.

---

## 9. Systems

**Implemented:** active/inactive systems projected (no `panel_id` / metadata / IP/MAC). Equipment nested by `system_id`; warranties by site. Empty state when none.

---

## 10. Service

**Implemented:** history list + optional new request with photo upload (existing portal photo pipeline). Ownership still enforced server-side.

---

## 11. Documents

**Implemented:** `/portal/documents` using existing signed URL endpoint (`visibility=customer` only).  
**Invoices:** not claimed / not implemented.

---

## 12. Profile

**Implemented:** read-only name / phone / email from grant + customer. Relationship changes blocked (copy explains contact installer).

---

## 13. Signature-flow integration

**Implemented:** Success panel CTA calls `requestPublicPortalOffer` then navigates to OTP login (prefilled) or invite path. Skip remains optional and does not touch approval/signature.

---

## 14–15. Data model · API changes

| Change | Type |
|--------|------|
| `app/portal_offer.py` | New helper |
| `POST …/public/quotes/{token}/portal-offer` | New endpoint |
| `_build_home` + `systems` projection | Extended |
| Quote projection fields (`title`, `approved_*`, `is_signed`) | Extended |
| `QUOTE_SELECT` includes `customer_id` | Fix for offer |
| No new DB migration | — (capabilities/constraints unchanged) |

---

## 16. RLS / tenant isolation

Existing pattern retained: portal tables service_role-only; document visibility + ownership filters; OTP isolation tests still pass. Offer creates grant only for the quote’s own `customer_id`/`workspace_id`.

---

## 17–19. Testing

| Suite | Result |
|-------|--------|
| `tests/test_portal_offer.py` + customer_portal + mvp + otp + isolation + public boundary + signature | **29 passed** |
| Vitest `portal-shell-nav` + `portal-responsive` | **6 passed** |
| Live ensure-offer on approved quote | **PASS** |
| Full browser E2E OTP→dashboard | **Not run** (WARN) |
| HTTP portal-offer via running uvicorn process | **Depends on API reload** after code change (logic verified in-process) |

---

## 20. Files modified / added

**API:** `portal_access.py`, `customer_portal.py`, `public_quotes.py`, `portal_offer.py` (new), `tests/test_portal_offer.py`  
**Web:** `PortalShell.tsx`, `portal/index|quotes|service|login.tsx`, `systems|documents|profile.tsx` (new), `$token.tsx`, `portal-labels.ts`, `he.ts`, `portal-shell-nav.test.ts`, `routeTree.gen.ts`  
**Packages:** `api-client` PortalHome + `requestPublicPortalOffer`  
**Docs:** `SITE_SECURE_CUSTOMER_PORTAL_ARCHITECTURE.md`, this report  

---

## 21. Known limitations / warnings

1. Free-plan **quote quota** hit during live create (10/10) — blocked minting a fresh quote solely for HTTP offer probe; used existing approved quote instead.
2. Production SMS/WhatsApp OTP delivery still local-debug.
3. Profile is read-only (by design for Phase 2).
4. Approved quote PDF in portal relies on customer-visible documents (no second PDF pipeline).
5. Running API process may need restart to expose `portal-offer` HTTP route if it was started before this change.
6. No full UI browser live walkthrough of OTP login in this round.

---

## 22. Remaining work (suggested)

- Browser E2E: sign → offer → OTP → dashboard
- Optional: allow portal PDF download for approved quotes via scoped endpoint
- Production OTP channel
- Richer service status timeline / upcoming visits when scheduling data is exposed safely

---

## 23. LOCAL-only confirmation

| Guardrail | Status |
|-----------|--------|
| Supabase Cloud | Untouched |
| Sync-Forward / deploy / prod migrations | Not performed |
| DB reset / user or workspace delete | Not performed |
| Git commit / push | Not performed |

---

## Capability matrix

| Capability | Implemented | Unit/integration tested | Live verified |
|------------|-------------|-------------------------|---------------|
| Secure post-sign linking | Yes | Yes | Yes (ensure + draft block) |
| Portal shell + nav | Yes | Yes (source/vitest) | UI-only |
| Dashboard | Yes | Source tests | UI-only |
| Quotes list + open public flow | Yes | Existing + UI | Prior Phase1 live for approve/sign |
| Systems | Yes | Projection unit | UI-only (data-dependent) |
| Service history + create | Yes | Existing portal tests | UI-only |
| Documents | Yes | Existing visibility tests | UI-only |
| Profile read-only | Yes | Source tests | UI-only |
| Invoices | **Not implemented** | — | — |

**Verdict: PASS WITH WARNINGS** — secure linking and portal product surfaces built on the existing architecture; full browser OTP→dashboard live pass remains outstanding; restart local API if `portal-offer` is not yet served.
