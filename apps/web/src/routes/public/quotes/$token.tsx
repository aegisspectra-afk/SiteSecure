import { Button, ErrorState, Input, LoadingBlock, Textarea } from "@site-secure/ui";
import type { PublicQuote } from "@site-secure/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { LottieAnimation } from "../../../components/lottie";
import { QuoteDocument } from "../../../components/quotes/document/QuoteDocument";
import { SignaturePad } from "../../../components/quotes/SignaturePad";
import { he } from "../../../i18n/he";
import { useDocumentMeta } from "../../../lib/document-meta";
import { downloadAndOpenPdf } from "../../../lib/download-blob";
import { formatDay, formatMoney } from "../../../lib/quotes";
import { digitsOnly, toWhatsAppPhone } from "../../../lib/quote-recipient-phone";
import { useSession } from "../../../lib/session";

function companyWhatsAppHref(quote: PublicQuote, text: string): string | null {
  const raw = quote.company?.phone || "";
  const intl = toWhatsAppPhone(digitsOnly(raw));
  if (!intl) return null;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export const Route = createFileRoute("/public/quotes/$token")({
  component: CustomerQuoteExperience,
});

type PortalStep = "review" | "sign" | "done";

function CustomerQuoteExperience() {
  const { token } = Route.useParams();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<PortalStep>("review");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [chosenAlternativeId, setChosenAlternativeId] = useState<string | null>(null);
  const [showReject, setShowReject] = useState(false);
  const [portalOfferDismissed, setPortalOfferDismissed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  function openRequestChanges() {
    setShowReject(true);
    setStep("review");
    setReason(he.quotePublicRejectReasons.find((r) => r.includes("שינויים")) || "צריך שינויים בהיקף");
    window.setTimeout(() => {
      document.getElementById("cqx-reason")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  const query = useQuery({
    queryKey: ["public-quote", token],
    queryFn: () => api.getPublicQuote(token),
    staleTime: 30_000,
  });

  const quote = query.data;
  const isApproved = quote?.status === "approved";
  const pageTitle = quote?.title?.trim() || he.quotePublicTitle;
  const publicAlternatives = quote?.alternatives ?? [];
  const requiresAlternativeChoice =
    (quote?.presentation_mode === "alternatives" || publicAlternatives.length > 1) &&
    publicAlternatives.length > 0;

  useEffect(() => {
    if (!requiresAlternativeChoice || chosenAlternativeId) return;
    const recommended = publicAlternatives.find((a) => a.is_recommended);
    if (recommended?.id) setChosenAlternativeId(String(recommended.id));
  }, [requiresAlternativeChoice, publicAlternatives, chosenAlternativeId]);

  useDocumentMeta({
    title: pageTitle,
    description: quote
      ? `${he.quoteDocHeroQuote(quote.number)} · ${formatMoney(quote.total_gross, quote.currency || "ILS")}`
      : he.quotePublicTitle,
    robots: "noindex, nofollow",
  });

  const approve = useMutation({
    mutationFn: () => {
      if (requiresAlternativeChoice && !chosenAlternativeId) {
        throw new Error("ALT_REQUIRED");
      }
      return api.approvePublicQuote(token, {
        name: name.trim() || undefined,
        terms_accepted: termsAccepted,
        signature_data_url: signatureDataUrl || undefined,
        chosen_alternative_id: chosenAlternativeId || undefined,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      });
    },
    onSuccess: (row) => {
      setActionError(null);
      setStep("done");
      queryClient.setQueryData(["public-quote", token], row);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error && err.message === "ALT_REQUIRED"
          ? he.quotePublicAlternativeRequired
          : he.quotePublicError,
      );
    },
  });

  const reject = useMutation({
    mutationFn: () =>
      api.rejectPublicQuote(token, {
        reason: reason.trim() || undefined,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      }),
    onSuccess: (row) => {
      setActionError(null);
      setShowReject(false);
      queryClient.setQueryData(["public-quote", token], row);
    },
    onError: () => setActionError(he.quotePublicError),
  });

  const canSubmitSign = useMemo(
    () =>
      termsAccepted &&
      Boolean(name.trim()) &&
      Boolean(signatureDataUrl) &&
      (!requiresAlternativeChoice || Boolean(chosenAlternativeId)),
    [termsAccepted, name, signatureDataUrl, requiresAlternativeChoice, chosenAlternativeId],
  );

  async function downloadPdf() {
    setPdfBusy(true);
    setActionError(null);
    try {
      const { blob, filename } = await api.downloadPublicQuotePdf(token);
      downloadAndOpenPdf(blob, filename);
    } catch (err) {
      console.error("public pdf failed", err);
      setActionError(he.quotePdfFailed);
    } finally {
      setPdfBusy(false);
    }
  }

  if (query.isLoading) return <LoadingBlock />;
  if (query.isError || !quote) {
    return (
      <div className="cqx-portal cqx-document public-root min-h-dvh p-6" dir="rtl">
        <ErrorState title={he.quotePublicError} />
      </div>
    );
  }

  const showSuccess = isApproved || step === "done";
  const waAskHref = companyWhatsAppHref(
    quote,
    `שלום, יש לי שאלה לגבי הצעת מחיר #${quote.number}`,
  );
  const waUpdateHref = companyWhatsAppHref(
    quote,
    `שלום, אשמח לקבל הצעה מעודכנת עבור #${quote.number}`,
  );
  const isExpired = quote.status === "expired";
  const isSuperseded = Boolean(quote.superseded) || quote.status === "superseded";

  return (
    <div className="cqx-portal cqx-document public-root min-h-dvh" dir="rtl" data-testid="public-quote-page">
      {showSuccess ? (
        <SuccessPanel
          quote={quote}
          token={token}
          api={api}
          onDownloadPdf={() => void downloadPdf()}
          pdfBusy={pdfBusy}
          portalOfferDismissed={portalOfferDismissed}
          onDismissPortalOffer={() => setPortalOfferDismissed(true)}
        />
      ) : (
        <>
          <main className="cqx-main">
            {isSuperseded ? (
              <div className="cqx-banner is-danger" data-testid="quote-superseded-banner">
                <p>{he.quotePublicSuperseded}</p>
                <p>{he.quotePublicSupersededLead(quote.live_version || quote.version + 1)}</p>
                {waUpdateHref ? (
                  <a className="cqx-wa-link" href={waUpdateHref} target="_blank" rel="noopener noreferrer">
                    {he.quotePublicRequestUpdated}
                  </a>
                ) : null}
              </div>
            ) : null}
            {quote.status === "rejected" ? (
              <p className="cqx-banner is-muted">{he.quotePublicRejected}</p>
            ) : null}
            {isExpired ? (
              <div className="cqx-banner is-muted" data-testid="quote-expired-banner">
                <p>{he.quotePublicExpired}</p>
                <p>{he.quotePublicExpiredLead}</p>
                {waUpdateHref ? (
                  <a className="cqx-wa-link" href={waUpdateHref} target="_blank" rel="noopener noreferrer">
                    {he.quotePublicRequestUpdated}
                  </a>
                ) : null}
              </div>
            ) : null}
            {actionError ? <p className="cqx-banner is-danger">{actionError}</p> : null}

            {requiresAlternativeChoice && quote.can_approve ? (
              <section className="cqx-alt-compare" aria-label={he.quotePublicChooseAlternative}>
                <h2 className="text-base font-semibold text-fg">{he.quotePublicChooseAlternative}</h2>
                <p className="text-sm text-fg-muted">{he.quotePublicChooseAlternativeHint}</p>
                {publicAlternatives.map((alt) => {
                  const id = String(alt.id);
                  const selected = id === chosenAlternativeId;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`cqx-alt-option${selected ? " is-selected" : ""}${alt.is_recommended ? " is-recommended" : ""}`}
                      onClick={() => setChosenAlternativeId(id)}
                    >
                      <span className="mt-1 size-4 shrink-0 rounded-full border border-border" aria-hidden>
                        {selected ? (
                          <span className="block size-full rounded-full bg-action scale-50" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1 text-start">
                        <span className="block text-sm font-semibold text-fg">
                          {alt.label}
                          {alt.is_recommended ? ` · ${he.quoteAlternativeRecommended}` : ""}
                        </span>
                        {alt.customer_summary ? (
                          <span className="block text-xs text-fg-muted">{alt.customer_summary}</span>
                        ) : null}
                        <span className="mt-1 block text-sm font-semibold ltr-meta" dir="ltr">
                          {formatMoney(Number(alt.total_gross ?? 0), quote.currency || "ILS")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </section>
            ) : null}

            {quote.site_tour_photos && quote.site_tour_photos.length > 0 ? (
              <section className="cqx-tour-photos" aria-label={he.quoteSiteTourPublic}>
                <h2 className="mb-2 text-base font-semibold text-fg">{he.quoteSiteTourPublic}</h2>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {quote.site_tour_photos.map((photo) =>
                    photo.url ? (
                      <li key={photo.id} className="overflow-hidden rounded border border-border">
                        <img
                          src={photo.url}
                          alt=""
                          className="aspect-square w-full object-cover"
                          loading="lazy"
                        />
                      </li>
                    ) : null,
                  )}
                </ul>
              </section>
            ) : null}

            <QuoteDocument quote={quote} showStatus={false} hideSignatureBlock presentation="public" />

            {waAskHref && !isExpired && !isSuperseded ? (
              <p className="cqx-wa-row no-print">
                <a className="cqx-wa-btn" href={waAskHref} target="_blank" rel="noopener noreferrer">
                  {he.quotePublicWhatsApp}
                </a>
              </p>
            ) : null}

            {step === "sign" && quote.can_approve ? (
              <section className="cqx-sign-card" id="cqx-sign">
                <h2>{he.cqxSignTitle}</h2>
                <p className="cqx-sign-lead">{he.cqxSignLead}</p>
                <label className="cqx-terms">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(ev) => setTermsAccepted(ev.target.checked)}
                  />
                  <span>{he.cqxTermsAccept}</span>
                </label>
                <Input
                  id="cqx-signer"
                  label={he.quotePublicSigner}
                  value={name}
                  onChange={(ev) => setName(ev.target.value)}
                  autoComplete="name"
                />
                <SignaturePad onChange={setSignatureDataUrl} disabled={approve.isPending} />
                <div className="cqx-sign-actions">
                  <Button variant="secondary" onClick={() => setStep("review")}>
                    {he.quoteDocApproveConfirmBack}
                  </Button>
                  <Button
                    loading={approve.isPending}
                    disabled={!canSubmitSign}
                    onClick={() => approve.mutate()}
                  >
                    {he.cqxConfirmSign}
                  </Button>
                </div>
                {!canSubmitSign ? <p className="cqx-hint">{he.cqxSignHint}</p> : null}
              </section>
            ) : null}

            {showReject && quote.can_reject ? (
              <section className="cqx-sign-card">
                <h2>{he.quotePublicReject}</h2>
                <div className="cqx-reason-chips" role="group" aria-label={he.quotePublicReason}>
                  {he.quotePublicRejectReasons.map((label) => (
                    <button
                      key={label}
                      type="button"
                      className={reason === label ? "cqx-reason-chip is-active" : "cqx-reason-chip"}
                      onClick={() => setReason(label === "אחר" ? "" : label)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Textarea
                  id="cqx-reason"
                  label={he.quotePublicReason}
                  value={reason}
                  onChange={(ev) => setReason(ev.target.value)}
                />
                <div className="cqx-sign-actions">
                  <Button variant="secondary" onClick={() => setShowReject(false)}>
                    {he.cancel}
                  </Button>
                  <Button variant="danger" loading={reject.isPending} onClick={() => reject.mutate()}>
                    {he.quotePublicReject}
                  </Button>
                </div>
              </section>
            ) : null}
          </main>

          {quote.can_approve && step === "review" ? (
            <div className="cqx-sticky no-print">
              <div className="cqx-sticky-total">
                <span>{he.quoteTotalDue}</span>
                <strong>{formatMoney(quote.total_gross, quote.currency || "ILS")}</strong>
              </div>
              <div className="cqx-sticky-actions">
                <Button variant="secondary" loading={pdfBusy} onClick={() => void downloadPdf()}>
                  {he.quotePublicDownload}
                </Button>
                <Button
                  onClick={() => {
                    setStep("sign");
                    window.setTimeout(() => {
                      document.getElementById("cqx-sign")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 50);
                  }}
                >
                  {he.cqxApproveCta}
                </Button>
              </div>
              {quote.can_reject ? (
                <div className="cqx-sticky-secondary">
                  <button type="button" className="cqx-reject-link" onClick={() => openRequestChanges()}>
                    {he.cqxRequestChanges}
                  </button>
                  <button type="button" className="cqx-reject-link" onClick={() => setShowReject(true)}>
                    {he.quotePublicReject}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {!quote.can_approve && !showSuccess ? (
            <div className="cqx-sticky is-simple no-print">
              {isExpired && waUpdateHref ? (
                <a className="cqx-wa-btn" href={waUpdateHref} target="_blank" rel="noopener noreferrer">
                  {he.quotePublicRequestUpdated}
                </a>
              ) : null}
              <Button variant="secondary" loading={pdfBusy} onClick={() => void downloadPdf()}>
                {he.quotePublicDownload}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function SuccessPanel({
  quote,
  token,
  api,
  onDownloadPdf,
  pdfBusy,
  portalOfferDismissed,
  onDismissPortalOffer,
}: {
  quote: PublicQuote;
  token: string;
  api: ReturnType<typeof useSession>["api"];
  onDownloadPdf: () => void;
  pdfBusy: boolean;
  portalOfferDismissed: boolean;
  onDismissPortalOffer: () => void;
}) {
  const navigate = useNavigate();
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const approvedAt = formatDay(quote.approved_at);
  const signer = quote.approved_name || "—";

  async function startPortalAccount() {
    setOfferBusy(true);
    setOfferError(null);
    try {
      const offer = await api.requestPublicPortalOffer(token);
      if (!offer.available) {
        setOfferError(he.portalOfferUnavailable);
        return;
      }
      if (offer.mode === "invite" && offer.invite_path) {
        window.location.assign(offer.invite_path);
        return;
      }
      if (offer.mode === "otp" && offer.phone) {
        await navigate({ to: "/portal/login", search: { phone: offer.phone } });
        return;
      }
      await navigate({ to: "/portal/login" });
    } catch {
      setOfferError(he.portalOfferUnavailable);
    } finally {
      setOfferBusy(false);
    }
  }

  return (
    <main className="cqx-success">
      <LottieAnimation name="success" size={88} />
      <h1>{he.cqxSuccessTitle}</h1>
      <p className="cqx-success-body">{he.cqxSuccessBody(quote.number)}</p>
      <dl className="cqx-success-meta">
        <div>
          <dt>{he.quoteDocSignDate}</dt>
          <dd>{approvedAt || "—"}</dd>
        </div>
        <div>
          <dt>{he.quotePublicSigner}</dt>
          <dd>{signer}</dd>
        </div>
        <div>
          <dt>{he.quoteTotalDue}</dt>
          <dd>{formatMoney(quote.total_gross, quote.currency || "ILS")}</dd>
        </div>
      </dl>
      <div className="cqx-success-actions">
        <Button loading={pdfBusy} onClick={onDownloadPdf}>
          {he.cqxDownloadSigned}
        </Button>
      </div>
      <p className="cqx-hint">{he.cqxLockedHint}</p>
      {!portalOfferDismissed ? (
        <section className="cqx-portal-offer" data-testid="cqx-portal-offer">
          <p className="cqx-portal-offer-title">{he.cqxPortalOfferTitle}</p>
          <p className="cqx-portal-offer-body">{he.cqxPortalOfferBody}</p>
          {offerError ? <p className="cqx-hint text-danger">{offerError}</p> : null}
          <div className="cqx-success-actions">
            <Button variant="secondary" loading={offerBusy} onClick={() => void startPortalAccount()}>
              {offerBusy ? he.portalOfferBusy : he.cqxPortalOfferCta}
            </Button>
            <Button variant="ghost" onClick={onDismissPortalOffer}>
              {he.cqxPortalOfferSkip}
            </Button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
