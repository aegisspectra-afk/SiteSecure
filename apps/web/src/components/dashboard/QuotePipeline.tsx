import { Link } from "@tanstack/react-router";
import { cn } from "@site-secure/ui";
import type { DashboardSummary } from "@site-secure/api-client";
import { he } from "../../i18n/he";
import { pipelineTabForStatus } from "../../lib/quote-workspace";
import { DashEmpty, DashPanel, DashPanelHeader, dashLinkClass } from "./dash-ui";

const FLOW = ["draft", "sent", "viewed", "approved"] as const;

function countFor(summary: DashboardSummary, status: (typeof FLOW)[number] | "rejected"): number {
  if (status === "draft") return summary.quotes_draft;
  if (status === "sent") return summary.quotes_sent;
  if (status === "viewed") return summary.quotes_viewed;
  if (status === "approved") return summary.quotes_approved;
  return summary.quotes_rejected;
}

const TONE_DOT: Record<(typeof FLOW)[number] | "rejected", string> = {
  draft: "bg-fg-subtle",
  sent: "bg-action",
  viewed: "bg-action",
  approved: "bg-success",
  rejected: "bg-danger",
};

const stationClass =
  "flex min-h-[4.5rem] min-w-0 flex-col justify-between gap-1 rounded-[var(--radius-control)] bg-[color-mix(in_srgb,var(--color-fg)_4%,transparent)] px-3 py-2.5 text-fg no-underline";
const stationLinkClass =
  "transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--color-fg)_7%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function StationBody({ status, label, count }: { status: keyof typeof TONE_DOT; label: string; count: number }) {
  return (
    <>
      <span className="flex items-center gap-2 text-body-sm text-fg-muted" data-testid="pipeline-station-label">
        <span className={cn("size-2 shrink-0 rounded-full", TONE_DOT[status])} aria-hidden />
        <span className="truncate">{label}</span>
      </span>
      <bdi className={cn("text-h3 tabular-nums", count > 0 ? "text-fg" : "text-fg-subtle")} dir="ltr" data-testid="pipeline-station-count">
        {count}
      </bdi>
    </>
  );
}

/** Quote lifecycle stations. Open and approved values live once, in the overview balance. */
export function QuotePipeline({
  summary,
  linked = true,
}: {
  summary: DashboardSummary;
  linked?: boolean;
}) {
  const flowTotal = FLOW.reduce((sum, status) => sum + countFor(summary, status), 0);
  const rejected = countFor(summary, "rejected");
  const rejectedTab = pipelineTabForStatus("rejected");
  const empty = flowTotal === 0 && rejected === 0;

  return (
    <DashPanel aria-labelledby="quote-pipeline-heading" data-testid="quote-pipeline">
      <DashPanelHeader
        title={he.quotePipelineTitle}
        titleId="quote-pipeline-heading"
        action={
          linked ? (
            <Link to="/app/quotes" className={dashLinkClass}>
              {he.quotePipelineAll}
            </Link>
          ) : null
        }
      />

      {empty ? (
        <DashEmpty title={he.dashboardEmptyQuotes} />
      ) : (
        <>
          <ol className="grid grid-cols-2 gap-2 @lg:grid-cols-4" aria-label={he.quotePipelineTitle}>
            {FLOW.map((status) => {
              const count = countFor(summary, status);
              const tab = pipelineTabForStatus(status);
              const body = <StationBody status={status} label={he.quotePipelineStages[status]} count={count} />;
              return (
                <li key={status} className="flex min-w-0 flex-col [&>*]:flex-1">
                  {linked && tab ? (
                    <Link
                      to="/app/quotes"
                      search={{ tab }}
                      className={cn(stationClass, stationLinkClass)}
                      data-testid={`quote-pipeline-${status}`}
                      data-active={count > 0 ? "true" : "false"}
                      aria-label={`${he.quotePipelineStages[status]}: ${count}`}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className={stationClass} data-testid={`quote-pipeline-${status}`} data-active={count > 0 ? "true" : "false"}>
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {/* Rejected appears only when there are some. There is no hidden "0" placeholder:
              a bare number without its label was announced (and, unstyled, shown) on its own. */}
          {rejected > 0 ? (
            linked && rejectedTab ? (
              <Link
                to="/app/quotes"
                search={{ tab: rejectedTab }}
                className={cn(
                  "-mx-2 flex min-h-[var(--tap-target)] items-center justify-between gap-3 rounded-[var(--radius-control)] px-2 text-body-sm text-fg no-underline",
                  stationLinkClass,
                  "hover:bg-[color-mix(in_srgb,var(--color-fg)_6%,transparent)]",
                )}
                data-testid="quote-pipeline-rejected"
                aria-label={`${he.quoteStatuses.rejected}: ${rejected}`}
              >
                <span className="flex items-center gap-2 text-fg-muted" data-testid="pipeline-station-label">
                  <span className={cn("size-2 shrink-0 rounded-full", TONE_DOT.rejected)} aria-hidden />
                  {he.quoteStatuses.rejected}
                </span>
                <bdi className="font-semibold tabular-nums" dir="ltr" data-testid="pipeline-station-count">
                  {rejected}
                </bdi>
              </Link>
            ) : (
              <div
                className="flex min-h-[var(--tap-target)] items-center justify-between gap-3 text-body-sm text-fg"
                data-testid="quote-pipeline-rejected"
              >
                <span className="flex items-center gap-2 text-fg-muted" data-testid="pipeline-station-label">
                  <span className={cn("size-2 shrink-0 rounded-full", TONE_DOT.rejected)} aria-hidden />
                  {he.quoteStatuses.rejected}
                </span>
                <bdi className="font-semibold tabular-nums" dir="ltr" data-testid="pipeline-station-count">
                  {rejected}
                </bdi>
              </div>
            )
          ) : null}
        </>
      )}
    </DashPanel>
  );
}
