import type { CSSProperties } from "react";
import { formatDatetimeHeIl, stripBidiMarks } from "../../lib/format-datetime-he-il";
import { he } from "../../i18n/he";
import { PublicPlatformFooter } from "./PublicPlatformFooter";

function displayText(value?: string | null): string | null {
  if (!value?.trim()) return null;
  return formatDatetimeHeIl(value) || stripBidiMarks(value) || null;
}

export type HandoverCompanyBrand = {
  brand_name?: string | null;
  name?: string | null;
  display_name?: string | null;
  legal_name?: string | null;
  logo_url?: string | null;
  brand_primary?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  address?: string | null;
  business_number?: string | null;
  business_number_label?: string | null;
  platform_branded?: boolean;
};

export type HandoverLegalSection = {
  id?: string | null;
  heading?: string | null;
  body?: string | null;
};

export type HandoverLegal = {
  template_id?: string | null;
  version?: string | null;
  status?: string | null;
  approved?: boolean;
  requires_legal_review?: boolean;
  title_he?: string | null;
  sections?: HandoverLegalSection[];
  disclaimer_he?: string | null;
  page_label_he?: string | null;
};

export type HandoverEquipmentRow = {
  name: string;
  category?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  serial?: string | null;
  asset_code?: string | null;
  location_note?: string | null;
  qty?: number | null;
};

export type HandoverChecklistItem = {
  label: string;
  status?: "done" | "na" | "pending" | string;
  done?: boolean;
  not_applicable?: boolean;
};

export type HandoverWarranty = {
  number?: string | null;
  status?: string | null;
  starts_on_display?: string | null;
  ends_on_display?: string | null;
  title?: string | null;
  pending_period?: boolean;
};

export type HandoverDocumentData = {
  company: HandoverCompanyBrand;
  number?: string | null;
  title?: string | null;
  kind?: string | null;
  status_label?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  site_name?: string | null;
  site_address?: string | null;
  project_name?: string | null;
  project_number?: string | null;
  technician_name?: string | null;
  team?: string[];
  started_at_display?: string | null;
  completed_at?: string | null;
  completed_at_display?: string | null;
  issued_at_display?: string | null;
  equipment?: HandoverEquipmentRow[];
  checklist?: HandoverChecklistItem[];
  warranty_label?: string | null;
  warranty?: HandoverWarranty | null;
  customer_notes?: string | null;
  signer_name?: string | null;
  signed_at_display?: string | null;
  technician_signed_name?: string | null;
  technician_signed_at_display?: string | null;
  delivery?: HandoverDeliveryPublic | null;
  legal?: HandoverLegal | null;
};

export type HandoverDeliveryPublic = {
  status?: string | null;
  status_label?: string | null;
  method?: string | null;
  method_label?: string | null;
  recipient?: {
    full_name?: string | null;
    type_label?: string | null;
    relationship?: string | null;
    phone?: string | null;
    notes?: string | null;
  } | null;
  location?: {
    address?: string | null;
    building?: string | null;
    unit?: string | null;
    description?: string | null;
  } | null;
  delivered_at?: string | null;
  delivered_at_display?: string | null;
  deliverer?: {
    full_name?: string | null;
    role?: string | null;
    company?: string | null;
  } | null;
  recipient_signature?: {
    signer_name?: string | null;
    signed_at_display?: string | null;
    image_data_url?: string | null;
    refused?: boolean;
    confirmation_text?: string | null;
  } | null;
  deliverer_signature?: {
    signer_name?: string | null;
    signed_at_display?: string | null;
    image_data_url?: string | null;
  } | null;
  refusal?: {
    kind?: string | null;
    circumstances?: string | null;
    received_anyway?: boolean;
    who_refused?: string | null;
  } | null;
  customer_remarks?: string | null;
  attempts?: Array<{
    at_display?: string | null;
    address?: string | null;
    result?: string | null;
    reason?: string | null;
    deliverer_name?: string | null;
  }>;
  legal_disclaimer_he?: string | null;
  signing_mode?: string | null;
  signing_mode_label?: string | null;
  print?: {
    printed_at_display?: string | null;
    form_variant?: string | null;
  } | null;
  physical_copies?: Array<{
    uploaded_at_display?: string | null;
    original_filename?: string | null;
    checksum?: string | null;
    authenticity_note_he?: string | null;
  }>;
};

const KIND_HE: Record<string, string> = {
  installation: "התקנה",
  service: "שירות",
  maintenance: "תחזוקה",
  survey: "סקר",
  other: "אחר",
};

function checklistStatusLabel(item: HandoverChecklistItem): string {
  const status = item.status || (item.done ? "done" : item.not_applicable ? "na" : "pending");
  if (status === "done") return he.handoverCheckDone;
  if (status === "na") return he.handoverCheckNa;
  return he.handoverCheckPending;
}

function MetaRow({ label, value }: { label: string; value?: string | null }) {
  const shown = displayText(value);
  if (!shown) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{shown}</dd>
    </div>
  );
}

/** Presentational public handover certificate — installer branding + SITE SECURE footer. */
export function HandoverDocument({ data }: { data: HandoverDocumentData }) {
  const brand =
    data.company.brand_name || data.company.display_name || data.company.name || he.brand;
  const legalName = data.company.legal_name?.trim() || null;
  const accent = data.company.brand_primary?.trim() || undefined;
  // Never fall back to raw ISO — convert Asia/Jerusalem for customer display.
  const completedDisplay =
    formatDatetimeHeIl(data.completed_at_display) || formatDatetimeHeIl(data.completed_at);
  const issuedDisplay = formatDatetimeHeIl(data.issued_at_display) || completedDisplay;
  const startedDisplay = formatDatetimeHeIl(data.started_at_display);
  const signedDisplay = formatDatetimeHeIl(data.signed_at_display);
  const techSignedDisplay = formatDatetimeHeIl(data.technician_signed_at_display);
  const kindLabel = data.kind ? KIND_HE[data.kind] || data.kind : null;
  const teamExtra = (data.team || []).filter((n) => n && n !== data.technician_name);
  const equipment = data.equipment || [];
  const checklist = data.checklist || [];
  const warrantyPending = Boolean(data.warranty?.pending_period) || data.warranty_label === "ממתין להגדרת תקופה";
  const deliveryWhen =
    formatDatetimeHeIl(data.delivery?.delivered_at_display) ||
    formatDatetimeHeIl(data.delivery?.delivered_at);
  const legal = data.legal;
  const legalPending = Boolean(legal?.requires_legal_review || !legal?.approved);
  const legalSections = (legal?.sections || []).filter((s) => s.heading && s.body);
  const projectLabel = [data.project_number, data.project_name].filter(Boolean).join(" · ") || null;

  return (
    <article
      className="handover-doc"
      data-testid="handover-document"
      style={accent ? ({ ["--handover-accent" as string]: accent } as CSSProperties) : undefined}
      dir="rtl"
    >
      <div className="handover-doc-page" data-page="1">
      <header className="handover-doc-header">
        {data.company.logo_url ? (
          <img className="handover-doc-logo" src={data.company.logo_url} alt="" />
        ) : null}
        <div className="handover-doc-brand-block min-w-0">
          <p className="handover-doc-brand">{brand}</p>
          <p className="handover-doc-kicker">{he.handoverCertificateTitle}</p>
          {data.company.phone ? <p className="handover-doc-phone ltr-meta">{data.company.phone}</p> : null}
        </div>
      </header>

      <div className="handover-doc-identity">
        {data.number ? (
          <p className="handover-doc-number">
            {he.handoverNumber}: <span className="ltr-meta">{data.number}</span>
          </p>
        ) : null}
        {issuedDisplay ? (
          <p className="handover-doc-issued">
            {he.handoverIssuedAt}: <span className="ltr-meta">{issuedDisplay}</span>
          </p>
        ) : null}
        {data.status_label ? <p className="handover-doc-status">{data.status_label}</p> : null}
      </div>

      <section className="handover-doc-section" aria-labelledby="handover-provider-heading">
        <h2 id="handover-provider-heading" className="handover-doc-section-title">
          {he.handoverProviderTitle}
        </h2>
        <dl className="handover-doc-meta">
          <MetaRow label={he.handoverProviderName} value={brand} />
          {legalName && legalName !== brand ? (
            <MetaRow label={he.handoverProviderLegalName} value={legalName} />
          ) : null}
          <MetaRow
            label={data.company.business_number_label || he.handoverProviderBusinessNumber}
            value={data.company.business_number}
          />
          <MetaRow label={he.handoverCustomerPhone} value={data.company.phone} />
          <MetaRow label={he.handoverProviderAddress} value={data.company.address} />
          <MetaRow label={he.handoverProviderEmail} value={data.company.email} />
          <MetaRow label={he.handoverProviderWebsite} value={data.company.website} />
        </dl>
        {data.company.platform_branded ? (
          <p className="handover-doc-muted">{he.handoverProviderPlatformNote}</p>
        ) : null}
      </section>

      <section className="handover-doc-section" aria-labelledby="handover-customer-heading">
        <h2 id="handover-customer-heading" className="handover-doc-section-title">
          {he.handoverCustomerSiteTitle}
        </h2>
        <dl className="handover-doc-meta">
          <MetaRow label={he.handoverCustomer} value={data.customer_name} />
          <MetaRow label={he.handoverCustomerPhone} value={data.customer_phone} />
          <MetaRow label={he.handoverCustomerEmail} value={data.customer_email} />
          <MetaRow
            label={he.handoverSite}
            value={[data.site_name, data.site_address].filter(Boolean).join(" · ") || null}
          />
          <MetaRow label={he.handoverProject} value={projectLabel} />
        </dl>
      </section>

      <section className="handover-doc-section" aria-labelledby="handover-work-heading">
        <h2 id="handover-work-heading" className="handover-doc-section-title">
          {he.handoverWorkTitle}
        </h2>
        <dl className="handover-doc-meta">
          <MetaRow label={he.handoverWorkKind} value={kindLabel} />
          <MetaRow label={he.handoverWorkDescription} value={data.title} />
          <MetaRow label={he.handoverStartedAt} value={startedDisplay} />
          <MetaRow label={he.handoverCompletedAt} value={completedDisplay} />
          <MetaRow
            label={he.handoverTechnician}
            value={data.technician_name?.trim() || undefined}
          />
          {!data.technician_name?.trim() ? (
            <div>
              <dt>{he.handoverTechnician}</dt>
              <dd className="handover-doc-missing">{he.handoverTechnicianMissingPublic}</dd>
            </div>
          ) : null}
          <MetaRow label={he.handoverTeam} value={teamExtra.length ? teamExtra.join(" · ") : null} />
        </dl>
      </section>

      <section className="handover-doc-section handover-doc-equipment" aria-labelledby="handover-equipment-heading">
        <h2 id="handover-equipment-heading" className="handover-doc-section-title">
          {he.handoverEquipmentTitle}
        </h2>
        {equipment.length ? (
          <div className="handover-doc-table-wrap">
            <table className="handover-doc-table">
              <thead>
                <tr>
                  <th scope="col">{he.handoverEquipName}</th>
                  <th scope="col">{he.handoverEquipMaker}</th>
                  <th scope="col">{he.handoverEquipModel}</th>
                  <th scope="col">{he.handoverEquipSerial}</th>
                  <th scope="col">{he.handoverEquipQty}</th>
                  <th scope="col">{he.handoverEquipLocation}</th>
                </tr>
              </thead>
              <tbody>
                {equipment.map((row, index) => (
                  <tr key={`${row.name}-${index}`}>
                    <td>{row.name}</td>
                    <td>{row.manufacturer || "—"}</td>
                    <td>{row.model || "—"}</td>
                    <td className="ltr-meta">{row.serial || row.asset_code || "—"}</td>
                    <td className="ltr-meta">{row.qty != null ? String(row.qty) : "1"}</td>
                    <td>{row.location_note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="handover-doc-empty">{he.handoverEquipmentEmpty}</p>
        )}
      </section>

      {checklist.length ? (
        <section className="handover-doc-section" aria-labelledby="handover-checks-heading">
          <h2 id="handover-checks-heading" className="handover-doc-section-title">
            {he.handoverChecksTitle}
          </h2>
          <ul className="handover-doc-checks">
            {checklist.map((item, index) => (
              <li key={`${item.label}-${index}`}>
                <span>{item.label}</span>
                <span className="handover-doc-check-status">{checklistStatusLabel(item)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="handover-doc-section" aria-labelledby="handover-warranty-heading">
        <h2 id="handover-warranty-heading" className="handover-doc-section-title">
          {he.handoverWarranty}
        </h2>
        {warrantyPending || !data.warranty ? (
          <p className="handover-doc-empty">{data.warranty_label || he.handoverWarrantyPending}</p>
        ) : (
          <dl className="handover-doc-meta">
            <MetaRow label={he.handoverWarrantyNumber} value={data.warranty.number} />
            <MetaRow label={he.handoverWarrantyStart} value={data.warranty.starts_on_display} />
            <MetaRow label={he.handoverWarrantyEnd} value={data.warranty.ends_on_display} />
            <MetaRow label={he.handoverWarrantyTitle} value={data.warranty.title} />
          </dl>
        )}
      </section>

      {data.customer_notes ? (
        <section className="handover-doc-section" aria-labelledby="handover-notes-heading">
          <h2 id="handover-notes-heading" className="handover-doc-section-title">
            {he.handoverCustomerNotes}
          </h2>
          <p className="handover-doc-notes">{data.customer_notes}</p>
        </section>
      ) : null}

      {data.delivery ? (
        <section className="handover-doc-section" aria-labelledby="handover-delivery-heading" data-testid="handover-delivery">
          <h2 id="handover-delivery-heading" className="handover-doc-section-title">
            {he.handoverDeliveryTitle}
          </h2>
          <dl className="handover-doc-meta">
            <MetaRow label={he.handoverDeliveryOutcome} value={data.delivery.status_label} />
            <MetaRow label={he.handoverSigningMode} value={data.delivery.signing_mode_label} />
            <MetaRow label={he.handoverDeliveryMethod} value={data.delivery.method_label} />
            <MetaRow label={he.handoverDeliveryRecipient} value={data.delivery.recipient?.full_name} />
            <MetaRow label={he.handoverDeliveryRecipientType} value={data.delivery.recipient?.type_label} />
            <MetaRow label={he.handoverDeliveryRelationship} value={data.delivery.recipient?.relationship} />
            <MetaRow label={he.handoverDeliveryRecipientPhone} value={data.delivery.recipient?.phone} />
            <MetaRow
              label={he.handoverDeliveryLocation}
              value={
                [
                  data.delivery.location?.address,
                  data.delivery.location?.building,
                  data.delivery.location?.unit,
                  data.delivery.location?.description,
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <MetaRow label={he.handoverDeliveryWhen} value={deliveryWhen} />
            <MetaRow label={he.handoverDeliveryDeliverer} value={data.delivery.deliverer?.full_name} />
            <MetaRow label={he.handoverDeliveryDelivererRole} value={data.delivery.deliverer?.role} />
            <MetaRow label={he.handoverDeliveryCompany} value={data.delivery.deliverer?.company} />
            <MetaRow label={he.handoverPrintedAt} value={data.delivery.print?.printed_at_display} />
            <MetaRow label={he.handoverDeliveryRemarks} value={data.delivery.customer_remarks} />
            <MetaRow label={he.handoverDeliveryRefusal} value={data.delivery.refusal?.circumstances} />
          </dl>

          {data.delivery.signing_mode === "physical" ? (
            <div className="mt-3" data-testid="handover-physical-public">
              <p className="handover-doc-muted">{he.handoverPhysicalLead}</p>
              {(data.delivery.physical_copies?.length ?? 0) > 0 ? (
                <ul className="mt-2 flex flex-col gap-2">
                  {data.delivery.physical_copies!.map((copy, index) => (
                    <li key={`${copy.checksum || index}-${index}`}>
                      <span>
                        {[
                          copy.original_filename || he.handoverSignedCopyFallback,
                          formatDatetimeHeIl(copy.uploaded_at_display),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {copy.authenticity_note_he ? (
                        <p className="handover-doc-muted">{copy.authenticity_note_he}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="handover-doc-signs">
              <div className="handover-doc-sign">
                <p className="handover-doc-sign-role">{he.handoverDeliveryDelivererSign}</p>
                <p className="handover-doc-sign-name">
                  {data.delivery.deliverer_signature?.signer_name ||
                    data.delivery.deliverer?.full_name ||
                    he.handoverTechnicianMissingPublic}
                </p>
                  {formatDatetimeHeIl(data.delivery.deliverer_signature?.signed_at_display) ? (
                  <p className="handover-doc-sign-when ltr-meta">
                    {formatDatetimeHeIl(data.delivery.deliverer_signature?.signed_at_display)}
                  </p>
                ) : null}
                {data.delivery.deliverer_signature?.image_data_url ? (
                  <img
                    className="handover-doc-sign-img"
                    src={data.delivery.deliverer_signature.image_data_url}
                    alt=""
                  />
                ) : null}
              </div>
              <div className="handover-doc-sign">
                <p className="handover-doc-sign-role">{he.handoverDeliveryRecipientSign}</p>
                {data.delivery.recipient_signature?.refused ? (
                  <p className="handover-doc-sign-name">{he.handoverDeliverySignRefused}</p>
                ) : (
                  <>
                    <p className="handover-doc-sign-name">
                      {data.delivery.recipient_signature?.signer_name || he.handoverCustomerSignMissing}
                    </p>
                    {formatDatetimeHeIl(data.delivery.recipient_signature?.signed_at_display) ? (
                      <p className="handover-doc-sign-when ltr-meta">
                        {formatDatetimeHeIl(data.delivery.recipient_signature?.signed_at_display)}
                      </p>
                    ) : null}
                    {data.delivery.recipient_signature?.image_data_url ? (
                      <img
                        className="handover-doc-sign-img"
                        src={data.delivery.recipient_signature.image_data_url}
                        alt=""
                      />
                    ) : null}
                  </>
                )}
              </div>
            </div>
          )}

          {(data.delivery.attempts?.length ?? 0) > 0 ? (
            <div className="mt-3">
              <p className="handover-doc-section-title">{he.handoverDeliveryAttempts}</p>
              <ul className="handover-doc-checks">
                {data.delivery.attempts!.map((attempt, index) => (
                  <li key={`${attempt.at_display}-${index}`}>
                    <span>
                      {[attempt.at_display, attempt.result, attempt.reason, attempt.deliverer_name]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="handover-doc-legal">
            {data.delivery.legal_disclaimer_he || he.handoverDeliveryLegalNote}
          </p>
        </section>
      ) : (
        <section className="handover-doc-section" aria-labelledby="handover-sign-heading">
          <h2 id="handover-sign-heading" className="handover-doc-section-title">
            {he.handoverSignaturesTitle}
          </h2>
          <div className="handover-doc-signs">
            <div className="handover-doc-sign">
              <p className="handover-doc-sign-role">{he.handoverTechSign}</p>
              <p className="handover-doc-sign-name">
                {data.technician_signed_name || data.technician_name || he.handoverTechnicianMissingPublic}
              </p>
              {techSignedDisplay ? (
                <p className="handover-doc-sign-when ltr-meta">{techSignedDisplay}</p>
              ) : null}
            </div>
            <div className="handover-doc-sign">
              <p className="handover-doc-sign-role">{he.handoverCustomerSign}</p>
              <p className="handover-doc-sign-name">{data.signer_name || he.handoverCustomerSignMissing}</p>
              {signedDisplay ? (
                <p className="handover-doc-sign-when ltr-meta">{signedDisplay}</p>
              ) : null}
            </div>
          </div>
          <p className="handover-doc-legal">{he.handoverLegalNote}</p>
        </section>
      )}

      <p className="handover-doc-page-marker no-print">{he.handoverPageOf(1, 2)}</p>
      <PublicPlatformFooter utmSource="handover" />
      </div>

      {legal && legalSections.length ? (
        <section
          className="handover-doc-legal-page"
          data-page="2"
          data-testid="handover-legal-page"
          aria-labelledby="handover-legal-heading"
        >
          <h2 id="handover-legal-heading" className="handover-doc-section-title handover-doc-legal-title">
            {legal.title_he || he.handoverDeclarationsTitle}
          </h2>
          <p className="handover-doc-muted">
            {legal.page_label_he || he.handoverDeclarationsPageLabel}
          </p>
          {legalPending ? (
            <p className="handover-doc-legal-banner" role="status">
              {legal.disclaimer_he || he.handoverDeclarationsPendingBanner}
            </p>
          ) : null}
          {legal.version ? (
            <p className="handover-doc-muted">
              {he.handoverDeclarationsVersion}: {legal.version}
              {legal.status ? ` · ${he.handoverDeclarationsStatus}: ${legal.status}` : null}
            </p>
          ) : null}
          {legalSections.map((section, index) => (
            <div
              key={section.id || `${section.heading}-${index}`}
              className="handover-doc-legal-section"
            >
              <h3 className="handover-doc-legal-heading">{section.heading}</h3>
              {(section.body || "")
                .split(/\n\n+/)
                .map((para) => para.trim())
                .filter(Boolean)
                .map((para, pIndex) => (
                  <p key={pIndex} className="handover-doc-legal-body">
                    {para}
                  </p>
                ))}
            </div>
          ))}
          <p className="handover-doc-muted">{he.handoverDeclarationsTogether}</p>
          <p className="handover-doc-page-marker no-print">{he.handoverPageOf(2, 2)}</p>
        </section>
      ) : null}
    </article>
  );
}
