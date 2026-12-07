# SITE SECURE — Handover Delivery Evidence Report

תאריך: 2026-12-05 · מקומי בלבד · ללא Cloud / Production migrations.

## Existing functionality discovered

- Handover V2 certificate (HTML + PDF) from `assemble_handover_document` / `HandoverDocument` / `handover_pdf.py`.
- Job completion chain (`complete_installation`) with `completion_result` JSON, public token, customer on-site signature (`JobSignatureSection`).
- Distinction already existed between job customer signature and certificate display; **no** structured delivery-event model.

## Architecture chosen (reuse, no parallel system)

Delivery evidence is stored in **`jobs.completion_result.delivery`** (existing jsonb).

- No new tables / no cloud migration.
- Not presented as judicial service-of-process.
- Public certificate uses `public_delivery_projection` (strips internal user ids).
- Finalize flag blocks silent overwrite; edits after finalize require a new version path (409).

## Models / components reused

| Reused | Role |
|--------|------|
| `completion_result` | Durable delivery + handover_url |
| `SignaturePad` | Recipient + deliverer signatures |
| `assemble_handover_document` | Public payload |
| `HandoverPdf` / `HandoverDocument` | Identical section content |
| `format_datetime_he_il` | Asia/Jerusalem display |
| `write_audit` | `jobs.handover_delivery` / complete metadata |
| Public `/h/{token}` + hash tokens | Unchanged access model |

## Backend changes

| File | Change |
|------|--------|
| `apps/api/app/handover_delivery.py` | **New** — normalize, statuses, methods, public projection |
| `apps/api/app/installation_complete.py` | Accept `delivery` on complete; expose in assemble |
| `apps/api/app/routers/jobs.py` | `JobComplete.delivery`; `PATCH …/handover/delivery`; GET handover includes delivery |
| `apps/api/app/handover_pdf.py` | Section «פרטי ביצוע המסירה ואישור קבלה» with distinct outcome labels |

### Delivery status logic

| Status | Label (he) | Successful? |
|--------|------------|-------------|
| `delivered_signed` | נמסר ונחתם על ידי המקבל | yes |
| `delivered_awaiting_signature` | נמסר — ממתין לחתימת מקבל | yes |
| `delivered_signature_refused` | התקבל — סירוב לחתום | yes (received) |
| `delivery_refused` | סירוב לקבל את המסירה | **no** |
| `delivery_unsuccessful` | מסירה שלא הושלמה | **no** |

Rules enforced: refusal to sign ≠ refusal to receive; signature refusal requires `received_anyway`; no fabricated signatures; attempts append-only.

## Frontend changes

| File | Change |
|------|--------|
| `HandoverDeliveryForm.tsx` | **New** mobile-first delivery wizard fields |
| `FieldJob.tsx` | Complete sheet includes mandatory delivery form |
| `HandoverDocument.tsx` | Public delivery section |
| `JobHandoverPanel.tsx` | Shows delivery outcome label |
| `public/handover/$token.tsx` | Passes `delivery` |
| `he.ts` / `styles.css` | Copy + signature image styles |
| `packages/api-client` | Types + `patchJobHandoverDelivery` |

## PDF changes

Dedicated RTL section with recipient, address, exact time (IL), method, deliverer, signatures or documented refusal, remarks, prior attempts, commercial/technical disclaimer (not legal service proof).

## Security controls

- Workspace authz: complete / view as before.
- Public projection omits `user_id` / `recorded_by_user_id`.
- No internal tech notes channel in public block (`customer_remarks` / recipient notes only when explicitly set as customer-facing).
- Existing hashed public tokens + rate limit unchanged.
- Disclaimer on every delivery-bearing certificate.

## QA results

| Test | Result |
|------|--------|
| `test_handover_delivery.py` (6) | Passed |
| `test_handover_pdf.py` (delivery section) | Passed |
| `handover-document.test.tsx` | Passed |

Manual E2E (live job complete → public link → PDF) recommended on local stack; not run end-to-end in this session.

## Remaining limitations

1. **True multi-version certificates** — finalize blocks edit; creating a replacement version still remints link / updates same `completion_result` rather than a separate immutable `handover_documents` table (needs migration + approval).
2. **Photo evidence on attempts** — notes/history supported; photo document ids not wired yet.
3. **Age / ID verification** — fields exist in model; UI is minimal.
4. **Portal-specific delivery view** — public `/h` shows delivery; portal share flags not expanded.
5. **Complete without delivery** — API still allows `delivery=null` for backward compatibility with older clients/tests; Field UI requires it.
6. **Large signature data URLs** in jsonb — acceptable for MVP; prefer document storage later.

## Bottom line

Every handover completed through the Field UI now records who physically received the work, where and when (Israel time), how delivery occurred, who delivered, and signature or documented refusal — on both the public web certificate and the PDF — without claiming judicial service-of-process validity.
