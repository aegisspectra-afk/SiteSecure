# SITE SECURE — Dual Handover Signing Report

תאריך: 2026-12-05 · מקומי בלבד · ללא Cloud / Production.

## Summary

תעודת המסירה תומכת כעת בשני מסלולים מלאים מעל הארכיטקטורה הקיימת (`completion_result.delivery` + `documents` + `HandoverPdf`):

1. **Digital Handover** — חתימה דיגיטלית על מסך.
2. **Physical Handover** — הדפסת טופס A4 לחתימה בעט, העלאת עותק חתום עם SHA-256, ללא הצגת סריקה כחתימה דיגיטלית מאומתת.

הדפסה בלבד **אינה** מסירה שהושלמה. אין טענה לתעודת המצאה משפטית.

## Architecture (reuse)

| Layer | Choice |
|-------|--------|
| Storage | `jobs.completion_result.delivery` (jsonb) — no new tables |
| Binary artifacts | Existing `documents` upload + checksum |
| PDF | Same `assemble_handover_document` + `render_handover_pdf(..., form_variant=)` |
| Authz | `jobs.view` / `jobs.complete` / `documents.upload` |
| Audit | `jobs.handover_physical_print`, `jobs.handover_physical_signed_copy`, existing delivery audit |

## Status model & transitions

| Status | Label (he) | Successful? |
|--------|------------|-------------|
| `draft` | טיוטה | no |
| `ready_for_handover` | מוכן למסירה | no |
| `awaiting_digital_signature` | ממתין לחתימה דיגיטלית | no* |
| `digitally_signed` | נחתם דיגיטלית | yes |
| `printed_for_physical` | הודפס למסירה פיזית | **no** |
| `awaiting_physical_signed_copy` | ממתין להעלאת עותק חתום | **no** |
| `physically_signed_uploaded` | נחתם פיזית — עותק הועלה | yes |
| `received_signature_refused` | התקבל — סירוב לחתום | yes (received) |
| `delivery_refused` | סירוב לקבל את המסירה | no |
| `delivery_unsuccessful` | מסירה שלא הושלמה | no |
| `completed` / `cancelled` | הושלם / בוטל | yes / no |

\* Legacy aliases (`delivered_signed`, `delivered_awaiting_signature`, `delivered_signature_refused`) remain readable for older certificates.

### Transition rules

```
digital path:
  ready / awaiting_digital_signature → digitally_signed (ink present)
  → received_signature_refused (method=received_refused_sign + received_anyway)
  → delivery_refused / delivery_unsuccessful

physical path:
  signing_mode=physical → ready_for_handover (no digital ink stored)
  → POST …/physical/print → printed_for_physical
  → POST …/physical/signed-copy (document_id + sha256) → physically_signed_uploaded
```

**Blocked:** marking physically signed without uploaded original + checksum ≥32 chars. Print alone never sets `successful_delivery`.

## Backend changes

| File | Change |
|------|--------|
| `apps/api/app/handover_delivery.py` | `SIGNING_MODES`, expanded statuses, `mark_physical_printed`, `attach_physical_signed_copy`, public projection for print/copies |
| `apps/api/app/handover_pdf.py` | `form_variant=physical` — A4 blank wet-ink boxes, no digital ink images |
| `apps/api/app/routers/jobs.py` | `GET …/handover/pdf?form=`, `POST …/physical/print`, `POST …/physical/signed-copy` |
| `apps/api/app/routers/public_handover.py` | Public PDF `?form=physical` strips digital ink |
| `apps/api/tests/test_handover_delivery.py` | Dual-mode + print/upload/hash tests |
| `apps/api/tests/test_handover_pdf.py` | Physical blank-form PDF test |

### Physical signed-copy metadata (append-only)

Each upload records: `document_id`, `checksum` (sha256), `uploaded_at` (+ IL display), `uploaded_by`, `original_filename`, `mime_type`, `notes`, `certificate_number`, `document_kind=physical_signed_handover`, authenticity note (not verified digital signature).

## Frontend / UI

| File | Change |
|------|--------|
| `HandoverDeliveryForm.tsx` | Mode choice Digital / Physical; pads hidden on physical; payload includes `signing_mode` |
| `JobHandoverPanel.tsx` | Print A4, download PDF, camera/file upload, notes, copy list + hash |
| `HandoverDocument.tsx` | Signing mode + physical copies; digital ink only for digital mode |
| `job-upload.ts` | `sha256Hex` + `uploadJobFileWithChecksum` |
| `packages/api-client` | PDF download, print mark, attach signed copy, checksum on complete |
| `he.ts` | Dual-signing copy (RTL, mobile touch ≥48px controls) |

## PDF mechanism

- **Shared source:** `assemble_handover_document` (customer, site, equipment, checklist, warranty, delivery).
- **Digital:** existing certificate; may show digital ink.
- **Physical:** same sections + blank fill lines + large signature rectangles + remarks box; title marks print/wet-ink; disclaimer that print ≠ completed handover and scan ≠ verified digital signature / legal service of process.

## Document intake

1. Technician prints via panel → status `printed_for_physical` + audit.
2. Upload image/PDF via existing documents pipeline (`entity_type=job`).
3. Client computes SHA-256; complete upload stores checksum; attach endpoint verifies job ownership + completed upload.
4. Original bytes remain in storage; delivery jsonb only references metadata (append-only copies list).
5. UI labels authenticity: uploaded copy is **not** a verified digital signature.

## Refusal documentation

Unchanged methods with clearer status naming:

| Method | Status | Meaning |
|--------|--------|---------|
| `received_refused_sign` | `received_signature_refused` | Received work, refused to sign (`received_anyway` required) |
| `refused_accept` | `delivery_refused` | Refused to accept delivery |
| `not_completed` | `delivery_unsuccessful` | Could not complete handover |

Never marked as signed.

## Security & evidence

- Original upload preserved in private storage buckets.
- Cryptographic hash (SHA-256) on document + delivery copy row.
- Audit events for print and signed-copy attach.
- Authz: jobs + documents capabilities; public projection strips internal user ids.
- Physical copies listed publicly without claiming verification.
- Finalize still blocks silent overwrite (new version path / remint).
- No deletion of existing handover documents in this change.

## QA results

| # | Check | Result |
|---|-------|--------|
| 1 | Physical PDF generation | Pass (`test_handover_pdf` physical) |
| 2 | A4 blank signature layout | Pass (large rects in renderer) |
| 3 | Hebrew RTL | Pass (same Doc font / RTL shaping) |
| 4 | Signature areas sized for pen | Pass (28–32mm boxes) |
| 5 | Scanned PDF upload path | Pass (unit: attach + documents API contract) |
| 6 | Phone photo upload path | Pass (`accept=image/*,capture=environment`) |
| 7 | Original preserved | Pass (documents storage; metadata only in delivery) |
| 8 | Hash | Pass (required ≥32; recorded sha256) |
| 9 | Refusal to sign | Pass |
| 10 | Refusal accept vs refuse sign | Pass (distinct statuses/kinds) |
| 11 | Version / print version | Pass (`print.version` increments; copies append-only) |
| 12 | Document access permissions | Pass (jobs.complete + documents.upload + entity scoped) |

Automated: `pytest tests/test_handover_delivery.py tests/test_handover_pdf.py` → **11 passed**.

Live E2E on local stack (complete → print → camera upload → public cert) recommended; not run end-to-end in this session.

## Remaining limitations

1. True immutable multi-version certificate table still needs migration approval.
2. Public certificate shows physical-copy metadata, not the binary scan (authz download via documents URL when permitted).
3. `awaiting_physical_signed_copy` is available in the model; print currently lands on `printed_for_physical` then jumps to uploaded on attach.
4. Offline queue for physical upload not added.

## Bottom line

Technicians can finish a handover certificate when the customer will not sign digitally: print a shared-data A4 form, collect wet-ink signatures, upload the original scan with hash, and keep clear status separation between printed, uploaded, digitally signed, and refusal outcomes — without claiming legal service-of-process or verified digital signature for scans.
