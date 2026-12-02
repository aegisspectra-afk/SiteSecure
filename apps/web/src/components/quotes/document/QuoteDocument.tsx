import type { PublicQuote } from "@site-secure/api-client";
import type { ReactNode } from "react";
import { he } from "../../../i18n/he";
import { formatIsraeliPhoneDisplay } from "../../../lib/quote-recipient-phone";
import { formatDay, formatMoney, quoteStatusLabel } from "../../../lib/quotes";

function headerDiscountLabel(quote: PublicQuote): string | null {
  const value = quote.discount_value ?? 0;
  if (!value) return null;
  if (quote.discount_type === "percent") return `${value}%`;
  return formatMoney(value, quote.currency || "ILS");
}

function formatLineDiscount(item: PublicQuote["items"][number], currency: string): string {
  const value = Number(item.discount || 0);
  if (value <= 0) return "";
  const dtype = (item.discount_type || "amount").toLowerCase();
  if (dtype === "percent" || dtype === "%") return `${value}%`;
  return formatMoney(value, currency);
}

function moneyOrIncluded(amount: number | null | undefined, currency: string) {
  if (amount == null || Math.abs(Number(amount)) < 0.005) return he.quoteDocIncluded;
  return formatMoney(amount, currency);
}

function isSourceMeta(text: string) {
  const t = text.trim();
  if (!t) return false;
  return /חיצונית|מקור\s*:|external\s*quote|imported/i.test(t) || /מס[׳'`]?\s*\d+/.test(t);
}

function MetaLine({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="quote-doc-meta-line">
      <span className="quote-doc-meta-label">{label}</span>
      <span className="quote-doc-meta-value">{value}</span>
    </div>
  );
}

function groupItems(quote: PublicQuote) {
  const sections = quote.sections ?? [];
  const bySection = new Map<string, PublicQuote["items"]>();
  for (const section of sections) bySection.set(section.id, []);
  const loose: PublicQuote["items"] = [];
  for (const item of quote.items) {
    const sid = item.section_id;
    if (sid && bySection.has(sid)) bySection.get(sid)!.push(item);
    else loose.push(item);
  }
  return { sections, bySection, loose };
}

/** Flatten display order matching PDF: section items then loose, skip notes for numbering. */
function numberedLines(quote: PublicQuote) {
  const { sections, bySection, loose } = groupItems(quote);
  const rows: Array<
    | { kind: "section"; id: string; name: string; discount: number }
    | { kind: "line"; item: PublicQuote["items"][number]; index: number | null }
  > = [];
  const sectionDiscount = new Map(
    (quote.sections_breakdown ?? []).map((row) => [row.section_id, Number(row.discount_amount || 0)]),
  );
  let n = 0;
  for (const section of sections) {
    const items = bySection.get(section.id) ?? [];
    if (!items.length && !section.name) continue;
    rows.push({
      kind: "section",
      id: section.id,
      name: section.name || he.cpqSectionUntitled,
      discount: sectionDiscount.get(section.id) ?? 0,
    });
    for (const item of items) {
      if (item.item_type === "note") {
        rows.push({ kind: "line", item, index: null });
      } else {
        n += 1;
        rows.push({ kind: "line", item, index: n });
      }
    }
  }
  for (const item of loose) {
    if (item.item_type === "note") {
      rows.push({ kind: "line", item, index: null });
    } else {
      n += 1;
      rows.push({ kind: "line", item, index: n });
    }
  }
  return rows;
}

export function QuoteDocument({
  quote,
  actions,
  showStatus = true,
  hideSignatureBlock = false,
  /** Customer-facing public page: light document layout, no SKU, מאת/עבור. */
  presentation = "staff",
}: {
  quote: PublicQuote;
  actions?: ReactNode;
  showStatus?: boolean;
  hideSignatureBlock?: boolean;
  presentation?: "staff" | "public";
}) {
  const isPublic = presentation === "public";
  const currency = quote.currency || "ILS";
  const brand = quote.company?.brand_name || quote.company?.name || he.brand;
  const legal = quote.company?.legal_name || quote.company?.name;
  const issued = formatDay(quote.issued_at || quote.sent_at);
  const until = formatDay(quote.valid_until);
  const discountLabel = headerDiscountLabel(quote);
  const tpl = quote.pdf_template && typeof quote.pdf_template === "object" ? quote.pdf_template : null;
  const showVat = tpl == null || tpl.showVat !== false;
  const vatLabel =
    quote.vat_percent != null ? `${he.quoteTax} ${quote.vat_percent}%` : he.quoteTax;
  const siteName =
    quote.site?.name && quote.site.name !== quote.title
      ? quote.site.name
      : quote.project_name && quote.project_name !== quote.title
        ? quote.project_name
        : null;
  const siteAddress = quote.project_address;
  const signature = quote.signature;
  const lines = numberedLines(quote);
  const showLineDiscount = quote.items.some((item) => Number(item.discount || 0) > 0);
  // Server breakdown (pricing.recalculate); older frozen snapshots may not carry it.
  const hasBreakdown = quote.items_subtotal != null;
  const sectionDiscountTotal = Number(quote.section_discount_amount || 0);
  const quoteDiscountTotal = Number(quote.quote_discount_amount || 0);
  const showLinesTotal = hasBreakdown && (sectionDiscountTotal > 0 || quoteDiscountTotal > 0);
  const optionalTotal = Number(quote.optional_subtotal || 0);
  const showSku = !isPublic;
  const colCount = (showLineDiscount ? 7 : 6) - (showSku ? 0 : 1);
  const statusLabel =
    quote.superseded || quote.status === "superseded"
      ? he.quoteDocSupersededBadge
      : quoteStatusLabel(quote.status);
  const paymentLines = String(quote.payment_terms || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Import provenance (external quote # / "מקור:") stays internal — never on the customer doc.
  let lead = "";
  if (quote.summary && !isSourceMeta(quote.summary)) lead = quote.summary.trim();
  if (quote.key_points && !isSourceMeta(quote.key_points)) {
    const kp = quote.key_points.trim();
    if (!lead) lead = kp;
    else if (kp !== lead) lead = `${lead}\n${kp}`;
  }
  const whoCustomer = quote.customer?.display_name?.trim() || "";
  const whoSite = (siteName || siteAddress || "").trim();
  const metaBits = [
    issued,
    until ? `${he.quoteValidUntil} ${until}` : null,
    !isPublic && quote.version ? he.quotesVersion(quote.version) : null,
  ].filter(Boolean);
  const digitallyApproved = Boolean(quote.approved_at && quote.approved_name);
  const companyPhone = formatIsraeliPhoneDisplay(quote.company?.phone) || quote.company?.phone || "";
  const customerPhone = formatIsraeliPhoneDisplay(quote.customer?.phone) || quote.customer?.phone || "";
  const businessNumber = (quote.company as { business_number?: string | null; business_number_label?: string | null } | undefined);
  const bnLabel = businessNumber?.business_number_label || he.quoteDocBusinessNumber;
  const bnValue = businessNumber?.business_number || null;
  const summaryLine = [
    `${he.quoteTotalDue} ${formatMoney(quote.total_gross, currency)} ${he.quoteDocIncludingVat}`,
    until ? `${he.quoteValidUntil} ${until}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      id="quote-document-print-root"
      className={isPublic ? "quote-doc quote-doc-public" : "quote-doc"}
      dir="rtl"
      data-presentation={presentation}
    >
      <header className="quote-doc-header">
        <div className="quote-doc-brand">
          {quote.company?.logo_url ? (
            <img className="quote-doc-logo" src={quote.company.logo_url} alt="" />
          ) : (
            <div className="quote-doc-logo-fallback" aria-hidden>
              {(brand || "א").slice(0, 1)}
            </div>
          )}
          <div className="quote-doc-brand-text">
            <p className="quote-doc-company">{brand}</p>
            {isPublic ? (
              <h1 className="quote-doc-title quote-doc-header-title">{he.quoteDocHeroQuote(quote.number)}</h1>
            ) : null}
            {!isPublic && legal && legal !== brand ? <p className="quote-doc-company-legal">{legal}</p> : null}
            {!isPublic && (quote.company?.phone || quote.company?.email) ? (
              <p className="quote-doc-company-meta">
                {[companyPhone || quote.company?.phone, quote.company?.email].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </div>
        </div>
        <div className="quote-doc-header-meta">
          {showStatus && !isPublic ? <span className="quote-doc-status">{statusLabel}</span> : null}
        </div>
      </header>

      {actions ? <div className="quote-doc-actions no-print">{actions}</div> : null}

      {isPublic ? (
        <p className="quote-doc-public-summary" data-testid="quote-public-summary">
          {summaryLine}
        </p>
      ) : null}

      <section className="quote-doc-hero">
        {!isPublic ? <p className="quote-doc-hero-kicker ltr-meta">{he.quoteDocHeroQuote(quote.number)}</p> : null}
        {quote.title ? (
          isPublic ? (
            <h2 className="quote-doc-title">{quote.title}</h2>
          ) : (
            <h1 className="quote-doc-title">{quote.title}</h1>
          )
        ) : null}
        {!isPublic && (whoCustomer || whoSite) ? (
          <p className="quote-doc-hero-who">
            {whoCustomer ? <span>{whoCustomer}</span> : null}
            {whoCustomer && whoSite ? <span> · </span> : null}
            {whoSite ? <span>{whoSite}</span> : null}
          </p>
        ) : null}
        {!isPublic && metaBits.length ? <p className="quote-doc-hero-meta">{metaBits.join(" · ")}</p> : null}
        {lead ? <p className="quote-doc-summary">{lead}</p> : null}
        {isPublic && quote.system_summary ? (
          <p className="quote-doc-system-summary" data-testid="quote-system-summary">
            <span className="quote-doc-system-summary-label">{he.quotePublicSystemSummary}</span>
            {quote.system_summary}
          </p>
        ) : null}
      </section>

      {isPublic ? (
        <section className="quote-doc-parties" aria-label={he.quoteDocParties}>
          <div className="quote-doc-party" data-testid="quote-doc-from">
            <h2 className="quote-doc-party-title">{he.quoteDocFrom}</h2>
            <p className="quote-doc-party-name">{brand}</p>
            <MetaLine label={he.quotePublicPhone} value={companyPhone} />
            {bnValue ? <MetaLine label={bnLabel} value={bnValue} /> : null}
            <MetaLine label={he.quotePublicEmail} value={quote.company?.email} />
          </div>
          <div className="quote-doc-party" data-testid="quote-doc-to">
            <h2 className="quote-doc-party-title">{he.quoteDocTo}</h2>
            <p className="quote-doc-party-name">{whoCustomer || "—"}</p>
            {whoSite ? <p className="quote-doc-party-site">{whoSite}</p> : null}
            <MetaLine label={he.quotePublicPhone} value={customerPhone} />
            <MetaLine label={he.quoteProjectAddress} value={siteAddress} />
          </div>
        </section>
      ) : (
        <section className="quote-doc-attention">
          <div className="quote-doc-attention-grid">
            <MetaLine label={he.quotePublicPhone} value={customerPhone} />
            <MetaLine label={he.quotePublicEmail} value={quote.customer?.email} />
            <MetaLine label={he.quoteProjectAddress} value={siteAddress} />
            <MetaLine label={he.quoteDocCustomerAddress} value={quote.customer?.address_line} />
          </div>
        </section>
      )}

      <section className="quote-doc-lines">
        <h2 className="quote-doc-section-heading">{he.quoteDocLinesHeading}</h2>
        <table className={`quote-doc-table${isPublic ? " quote-doc-table--desktop" : ""}`}>
          <thead>
            <tr>
              <th className="quote-doc-col-num" scope="col">
                #
              </th>
              {showSku ? (
                <th className="quote-doc-col-sku" scope="col">
                  {he.quoteProductSku}
                </th>
              ) : null}
              <th className="quote-doc-col-desc" scope="col">
                {he.quoteItemDescription}
              </th>
              <th className="quote-doc-col-qty" scope="col">
                {he.quoteQty}
              </th>
              <th className="quote-doc-col-unit" scope="col">
                {he.quoteUnitPrice}
              </th>
              {showLineDiscount ? (
                <th className="quote-doc-col-discount" scope="col">
                  {he.quoteDiscount}
                </th>
              ) : null}
              <th className="quote-doc-col-total" scope="col">
                {he.quoteDocColLineTotal}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((row) => {
              if (row.kind === "section") {
                return (
                  <tr key={`sec-${row.id}`} className="quote-doc-section-row">
                    <td colSpan={colCount}>
                      <span className="quote-doc-section-accent" aria-hidden />
                      {row.name}
                      {row.discount > 0 ? (
                        <span className="quote-doc-section-discount">
                          {" · "}
                          {he.quoteDocSectionDiscountInline(formatMoney(-row.discount, currency))}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              }
              return (
                <LineRow
                  key={row.item.id}
                  item={row.item}
                  currency={currency}
                  index={row.index}
                  showDiscount={showLineDiscount}
                  showSku={showSku}
                  showThumb={isPublic}
                />
              );
            })}
          </tbody>
        </table>
        {isPublic ? (
          <ul className="quote-doc-line-cards" aria-label={he.quoteDocLinesHeading}>
            {lines.map((row) => {
              if (row.kind === "section") {
                return (
                  <li key={`card-sec-${row.id}`} className="quote-doc-line-card is-section">
                    <span className="quote-doc-section-accent" aria-hidden />
                    <span className="quote-doc-line-card-title">{row.name}</span>
                    {row.discount > 0 ? (
                      <span className="quote-doc-section-discount">
                        {he.quoteDocSectionDiscountInline(formatMoney(-row.discount, currency))}
                      </span>
                    ) : null}
                  </li>
                );
              }
              return (
                <LineCard
                  key={`card-${row.item.id}`}
                  item={row.item}
                  currency={currency}
                  index={row.index}
                  showDiscount={showLineDiscount}
                />
              );
            })}
          </ul>
        ) : null}
      </section>

      <section className="quote-doc-totals" aria-label={he.quoteTotalDue}>
        <dl>
          {showLinesTotal ? (
            <div>
              <dt>{he.quoteDocLinesTotal}</dt>
              <dd>{formatMoney(quote.items_subtotal, currency)}</dd>
            </div>
          ) : null}
          {sectionDiscountTotal > 0 ? (
            <div>
              <dt>{he.quoteDocSectionDiscounts}</dt>
              <dd>{formatMoney(-sectionDiscountTotal, currency)}</dd>
            </div>
          ) : null}
          {quoteDiscountTotal > 0 || (discountLabel && !hasBreakdown) ? (
            <div>
              <dt>
                {he.quoteDiscountQuoteLabel}
                {quote.discount_type === "percent" && discountLabel ? ` (${discountLabel})` : ""}
              </dt>
              <dd>{hasBreakdown ? formatMoney(-quoteDiscountTotal, currency) : discountLabel}</dd>
            </div>
          ) : null}
          <div>
            <dt>{he.quoteDocBeforeVat}</dt>
            <dd>{formatMoney(quote.subtotal_net, currency)}</dd>
          </div>
          {showVat ? (
            <div>
              <dt>{vatLabel}</dt>
              <dd>{formatMoney(quote.vat_amount, currency)}</dd>
            </div>
          ) : null}
          <div className="quote-doc-totals-grand">
            <dt>{he.quoteTotalDue}</dt>
            <dd>{formatMoney(quote.total_gross, currency)}</dd>
          </div>
          {optionalTotal > 0 ? (
            <>
              <div data-testid="quote-doc-optional-total">
                <dt>{he.quoteDocOptionalTotal}</dt>
                <dd>{formatMoney(quote.optional_total_gross, currency)}</dd>
              </div>
              <div>
                <dt>{he.quoteDocTotalWithOptions}</dt>
                <dd>{formatMoney(quote.total_with_options_gross, currency)}</dd>
              </div>
            </>
          ) : null}
        </dl>
      </section>

      {paymentLines.length ? (
        <section className="quote-doc-block">
          <h2>{he.quoteDocPaymentTerms}</h2>
          {paymentLines.length > 1 ? (
            <ul className="quote-doc-bullets">
              {paymentLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="quote-doc-prose">{paymentLines[0]}</p>
          )}
        </section>
      ) : null}

      {(quote.warranty || quote.general_terms) && (
        <section className="quote-doc-terms quote-doc-break-before">
          {quote.warranty ? (
            <div className="quote-doc-block">
              <h2>{he.quoteDocWarranty}</h2>
              <p className="quote-doc-prose">{quote.warranty}</p>
            </div>
          ) : null}
          {quote.general_terms ? (
            <div className="quote-doc-block">
              <h2>{he.quoteDocGeneralTerms}</h2>
              <p className="quote-doc-prose">{quote.general_terms}</p>
            </div>
          ) : null}
        </section>
      )}

      {quote.customer_notes ? (
        <section className="quote-doc-block">
          <h2>{he.quoteDocCustomerNotes}</h2>
          <p className="quote-doc-prose">{quote.customer_notes}</p>
        </section>
      ) : null}

      {!hideSignatureBlock ? (
        digitallyApproved ? (
          <section className="quote-doc-signature is-digital">
            <h2>{he.quoteDocDigitalApproved}</h2>
            <p className="quote-doc-consent">
              {he.quoteDocApprovedBy}: {quote.approved_name}
            </p>
            <p className="quote-doc-consent">
              {he.quoteDocApprovedAt}: {formatDay(quote.approved_at)} · {he.quoteDocDigitalSignOk}
            </p>
            {signature?.captured?.image_data_url ? (
              <img
                className="quote-doc-signature-ink"
                src={signature.captured.image_data_url}
                alt={he.quoteDocSignSignature}
              />
            ) : null}
          </section>
        ) : (
          <section className="quote-doc-signature">
            <h2>{signature?.title || he.quoteDocSignatureTitle}</h2>
            <p className="quote-doc-consent">{he.quoteDocPortalSignHint}</p>
            <p className="quote-doc-consent">
              {signature?.consent_he || signature?.consent_text || he.quoteDocSignatureConsent}
            </p>
            <div className="quote-doc-sign-fields">
              <div className="quote-doc-sign-field">
                <span>{he.quotePublicSigner}</span>
                <div className="quote-doc-sign-line" />
              </div>
              <div className="quote-doc-sign-field">
                <span>{he.quoteDocSignSignature}</span>
                <div className="quote-doc-sign-line" />
              </div>
              <div className="quote-doc-sign-field">
                <span>{he.quoteDocSignDate}</span>
                <div className="quote-doc-sign-line" />
              </div>
            </div>
          </section>
        )
      ) : null}

      <footer className="quote-doc-footer">
        <span>
          {brand}
          {legal && legal !== brand ? ` · ${legal}` : ""}
          {!isPublic ? ` · ${he.brand}` : ""}
        </span>
        <span className="ltr-meta">{quote.number}</span>
      </footer>
    </article>
  );
}

function lineThumbUrl(item: PublicQuote["items"][number]): string | null {
  const direct = item.thumbnail_url || item.image_url;
  if (typeof direct === "string" && direct) return direct;
  const snap = item.catalog_snapshot;
  if (snap && typeof snap === "object") {
    for (const key of ["thumbnail_url", "image_url", "thumbnailUrl", "imageUrl", "photo_url"] as const) {
      const v = snap[key];
      if (typeof v === "string" && v) return v;
    }
  }
  return null;
}

function LineRow({
  item,
  currency,
  index,
  showDiscount,
  showSku = true,
  showThumb = false,
}: {
  item: PublicQuote["items"][number];
  currency: string;
  index: number | null;
  showDiscount: boolean;
  showSku?: boolean;
  showThumb?: boolean;
}) {
  const isNote = item.item_type === "note";
  const primary = item.description || item.name || (isNote ? he.quoteAddNote : "—");
  const sku = item.sku?.trim() || "";
  const thumb = showThumb && !isNote ? lineThumbUrl(item) : null;
  return (
    <tr className={item.is_optional && !isNote ? "quote-doc-line-row is-optional" : "quote-doc-line-row"}>
      <td className="quote-doc-col-num">
        <span className="ltr-meta" dir="ltr">
          {isNote ? "—" : index}
        </span>
      </td>
      {showSku ? (
        <td className="quote-doc-col-sku">
          <span className="ltr-meta" dir="ltr">
            {isNote ? "" : sku || "—"}
          </span>
        </td>
      ) : null}
      <td className="quote-doc-col-desc">
        <div className="quote-doc-line-desc">
          {thumb ? <img className="quote-doc-line-thumb" src={thumb} alt="" loading="lazy" /> : null}
          <span>{primary}</span>
          {item.is_optional && !isNote ? (
            <span className="quote-doc-optional-badge" data-testid="quote-doc-optional-badge">
              {he.quoteDocOptionalNotIncluded}
            </span>
          ) : null}
        </div>
      </td>
      <td className="quote-doc-col-qty">
        <span className="ltr-meta" dir="ltr">
          {isNote ? "" : item.qty}
        </span>
      </td>
      <td className="quote-doc-col-unit">
        <span className="ltr-meta" dir="ltr">
          {isNote ? "" : moneyOrIncluded(item.unit_price, currency)}
        </span>
      </td>
      {showDiscount ? (
        <td className="quote-doc-col-discount">
          <span className="ltr-meta" dir="ltr">
            {isNote || !Number(item.discount || 0) ? "" : formatLineDiscount(item, currency)}
          </span>
        </td>
      ) : null}
      <td className="quote-doc-col-total">
        <span className="ltr-meta" dir="ltr">
          {isNote ? "" : moneyOrIncluded(item.line_net, currency)}
        </span>
      </td>
    </tr>
  );
}

/** Mobile-only stacked line card for public quote (table stays for ≥768 / print). */
function LineCard({
  item,
  currency,
  index,
  showDiscount,
}: {
  item: PublicQuote["items"][number];
  currency: string;
  index: number | null;
  showDiscount: boolean;
}) {
  const isNote = item.item_type === "note";
  const primary = item.description || item.name || (isNote ? he.quoteAddNote : "—");
  const thumb = !isNote ? lineThumbUrl(item) : null;
  const discount =
    !isNote && showDiscount && Number(item.discount || 0) > 0
      ? formatLineDiscount(item, currency)
      : null;
  return (
    <li
      className={
        item.is_optional && !isNote ? "quote-doc-line-card is-optional" : "quote-doc-line-card"
      }
    >
      <div className="quote-doc-line-card-main">
        {thumb ? <img className="quote-doc-line-thumb" src={thumb} alt="" loading="lazy" /> : null}
        <div className="quote-doc-line-card-copy">
          <p className="quote-doc-line-card-title">
            {!isNote && index != null ? <span className="quote-doc-line-card-index ltr-meta">{index}. </span> : null}
            {primary}
          </p>
          {item.is_optional && !isNote ? (
            <span className="quote-doc-optional-badge">{he.quoteDocOptionalNotIncluded}</span>
          ) : null}
          {!isNote ? (
            <p className="quote-doc-line-card-meta ltr-meta">
              {item.qty} × {moneyOrIncluded(item.unit_price, currency)}
              {discount ? ` · ${he.quoteDiscount} ${discount}` : ""}
            </p>
          ) : null}
        </div>
      </div>
      {!isNote ? (
        <p className="quote-doc-line-card-total ltr-meta">{moneyOrIncluded(item.line_net, currency)}</p>
      ) : null}
    </li>
  );
}
