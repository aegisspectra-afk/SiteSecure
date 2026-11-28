import { Status } from "@site-secure/ui";
import type { RecentQuote } from "@site-secure/api-client";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { formatMoney, quoteStatusLabel, quoteStatusTone } from "../../lib/quotes";
import { relativeAgeLabel } from "../../lib/relative-age";
import { DashEmpty, DashPanel, DashPanelHeader, dashLinkClass, dashRowClass } from "./dash-ui";

const MAX_RECENT = 5;

/** Dense quote list (not an admin table). */
export function RecentQuotes({
  quotes,
  embedded = false,
}: {
  quotes: RecentQuote[];
  embedded?: boolean;
}) {
  const rows = quotes.slice(0, MAX_RECENT);

  if (!rows.length) {
    const empty = (
      <div data-testid="recent-quotes-empty">
        <DashEmpty title={he.recentQuotesEmptyTitle} body={he.recentQuotesEmptyBody} />
      </div>
    );
    if (embedded) return empty;
    return (
      <DashPanel aria-labelledby="recent-quotes-heading" data-testid="recent-quotes">
        <DashPanelHeader title={he.recentQuotesTitle} titleId="recent-quotes-heading" />
        {empty}
      </DashPanel>
    );
  }

  const list = (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((quote) => {
        const title = quote.title?.trim() || quote.customer_name?.trim() || "—";
        const customer = quote.customer_name?.trim();
        const updated = relativeAgeLabel(quote.updated_at);
        return (
          <li key={quote.id}>
            <Link
              to="/app/quotes/$quoteId"
              params={{ quoteId: quote.id }}
              className={dashRowClass(true)}
              data-testid="recent-quote-row"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1" data-testid="recent-quote-primary">
                <span className="text-body font-semibold text-fg [overflow-wrap:anywhere]" data-testid="recent-quote-title">
                  {title}
                </span>
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-body-sm text-fg-muted">
                  <bdi className="tabular-nums" dir="ltr" data-testid="recent-quote-number">
                    {quote.number}
                  </bdi>
                  {customer && customer !== title ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="[overflow-wrap:anywhere]">{customer}</span>
                    </>
                  ) : null}
                  {updated ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>{updated}</span>
                    </>
                  ) : null}
                </span>
                <Status label={quoteStatusLabel(quote.status)} tone={quoteStatusTone(quote.status)} />
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-end">
                <bdi className="text-body font-semibold tabular-nums text-fg" dir="ltr" data-testid="recent-quote-amount">
                  {formatMoney(quote.total_gross)}
                </bdi>
                <span className="text-body-sm font-medium text-action-text">{he.recentQuotesOpen}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  if (embedded) {
    return (
      <div data-testid="recent-quotes">
        <h3 className="text-h4 text-fg">{he.recentQuotesTitle}</h3>
        {list}
      </div>
    );
  }

  return (
    <DashPanel aria-labelledby="recent-quotes-heading" data-testid="recent-quotes">
      <DashPanelHeader
        title={he.recentQuotesTitle}
        titleId="recent-quotes-heading"
        action={
          <Link to="/app/quotes" className={dashLinkClass}>
            {he.recentQuotesViewAll}
          </Link>
        }
      />
      {list}
    </DashPanel>
  );
}
