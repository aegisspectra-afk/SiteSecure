import { Button } from "@site-secure/ui";
import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PortalShell } from "../../components/portal/PortalShell";
import { he } from "../../i18n/he";
import { formatMoney } from "../../lib/quotes";
import { portalQuoteStatusLabel } from "../../lib/portal-labels";
import { usePortalContext } from "../../lib/use-portal-context";

export const Route = createFileRoute("/portal/quotes")({
  component: PortalQuotesPage,
});

function PortalQuotesPage() {
  const ctx = usePortalContext();
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  if (!ctx.authed) return <Navigate to="/portal/login" />;
  const home = ctx.home;
  if (!home || !ctx.accessId) return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;

  async function openQuote(quoteId: string) {
    if (!ctx.accessId) return;
    setOpeningId(quoteId);
    setError(null);
    try {
      const { public_path } = await ctx.api.openPortalQuote(ctx.accessId, quoteId);
      window.open(public_path, "_blank", "noopener,noreferrer");
    } catch {
      setError(he.portalQuoteOpenFailed);
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <PortalShell title={he.portalSectionQuotes} brand={home.installer_brand} onSignOut={ctx.signOut}>
      {home.quotes.length === 0 ? <p className="text-base text-fg-muted">{he.portalEmptyQuotes}</p> : null}
      {error ? <p className="mb-3 text-base text-danger">{error}</p> : null}
      <ul className="space-y-3">
        {home.quotes.map((quote) => (
          <li key={quote.id} className="rounded-[var(--radius-card)] border border-border p-4 text-base text-fg">
            <p className="font-semibold">
              {quote.number}
              {quote.title ? ` · ${quote.title}` : ""}
            </p>
            <p className="mt-1 text-fg-muted">
              {portalQuoteStatusLabel(quote.status, quote.is_signed)}
              {home.installer_brand ? ` · ${home.installer_brand}` : ""}
            </p>
            {quote.valid_until ? <p className="text-fg-muted">תוקף: {quote.valid_until}</p> : null}
            {quote.total_gross != null ? <p className="mt-1 font-medium">{formatMoney(quote.total_gross)}</p> : null}
            {quote.can_open ? (
              <Button
                type="button"
                variant="secondary"
                className="mt-3 min-h-12 text-base"
                disabled={openingId === quote.id}
                onClick={() => void openQuote(quote.id)}
              >
                {he.portalQuoteView}
              </Button>
            ) : (
              <p className="mt-2 text-[13px] text-fg-muted">
                {quote.status === "approved"
                  ? "ההצעה אושרה. מסמכים חתומים יופיעו במסמכים אם שוחררו ללקוח."
                  : "ההצעה אינה פתוחה לאישור."}
              </p>
            )}
          </li>
        ))}
      </ul>
    </PortalShell>
  );
}
