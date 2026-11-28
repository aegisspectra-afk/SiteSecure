import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import type { NextAction } from "../../lib/next-best-action";
import { NewQuoteButton } from "../quotes/NewQuoteButton";
import { DashPanel, dashLinkClass } from "./dash-ui";

const primaryLinkClass =
  "inline-flex min-h-[var(--tap-target)] items-center justify-center rounded-[var(--radius-control)] bg-action px-4 text-body-sm font-medium text-action-fg no-underline transition-colors duration-[var(--duration-fast)] hover:bg-action-hover active:bg-action-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function NextBestAction({
  action,
  setupProgress = null,
  showPreview = false,
  startQuoteStep = "menu",
}: {
  action: NextAction;
  setupProgress?: { percent: number; done: number; total: number } | null;
  showPreview?: boolean;
  startQuoteStep?: "menu" | "create";
}) {
  const percent = setupProgress ? Math.max(0, Math.min(100, setupProgress.percent)) : 0;
  return (
    <DashPanel
      aria-labelledby="next-action-heading"
      data-testid="dash-next-action"
      className="border-[color-mix(in_srgb,var(--color-action)_35%,var(--color-border))]"
    >
      <div className="flex flex-col gap-1">
        <p className="text-label text-action-text">{he.nextActionKicker}</p>
        <h2 id="next-action-heading" className="text-h4 text-fg">
          {he.nextActionTitle}
        </h2>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium text-fg">{action.title}</p>
        <p className="text-body-sm text-fg-muted">{action.body}</p>
      </div>
      {setupProgress ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-body-sm text-fg-muted">
            <span>{he.setupPendingLabel}</span>
            <span className="tabular-nums">
              {setupProgress.done}/{setupProgress.total} · {he.uxPercent(setupProgress.percent)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--color-fg)_10%,transparent)]" aria-hidden>
            <span className="block h-full rounded-full bg-action" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : null}
      {showPreview ? (
        <div className="rounded-[var(--radius-control)] bg-[color-mix(in_srgb,var(--color-fg)_4%,transparent)] p-3">
          <p className="text-body-sm font-semibold text-fg">{he.nextActionPreviewTitle}</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-body-sm text-fg-muted">
            {he.nextActionPreviewItems.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="text-action-text" aria-hidden>
                  •
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        {action.href === "/app/quotes/new" ? (
          <NewQuoteButton startStep={startQuoteStep}>{action.label}</NewQuoteButton>
        ) : action.href === "/app/customers" ? (
          <Link
            to="/app/customers"
            onClick={() => {
              try {
                window.sessionStorage.setItem("ss-open-new-customer", "1");
              } catch {
                // ignore storage errors
              }
            }}
            className={primaryLinkClass}
          >
            {action.label}
          </Link>
        ) : action.href.startsWith("/app/leads/") ? (
          <Link
            to="/app/leads/$leadId"
            params={{ leadId: action.href.slice("/app/leads/".length) }}
            className={dashLinkClass}
          >
            {action.label}
          </Link>
        ) : action.href.startsWith("/app/quotes/") && action.href !== "/app/quotes/new" ? (
          <Link
            to="/app/quotes/$quoteId"
            params={{ quoteId: action.href.slice("/app/quotes/".length) }}
            className={dashLinkClass}
          >
            {action.label}
          </Link>
        ) : (
          <Link to={action.href as "/app/quotes" | "/app/settings/users"} className={dashLinkClass}>
            {action.label}
          </Link>
        )}
      </div>
    </DashPanel>
  );
}
