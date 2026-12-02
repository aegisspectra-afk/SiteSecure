import type { DashboardItem } from "@site-secure/api-client";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { DashEmpty, DashPanel, DashPanelHeader, dashLinkClass, dashRowClass } from "./dash-ui";

/**
 * Assigned/open jobs that still lack scheduled_for — office command surface.
 * Uses dashboard.unscheduled from the existing builder (no duplicate engine).
 */
export function UnscheduledWork({ items }: { items: DashboardItem[] }) {
  if (!items.length) return null;

  return (
    <DashPanel
      aria-labelledby="dash-unscheduled-heading"
      data-testid="dash-unscheduled"
      data-state="list"
    >
      <DashPanelHeader
        title={he.dashUnscheduledTitle}
        titleId="dash-unscheduled-heading"
        count={String(items.length)}
        action={
          <Link to="/app/today" className={dashLinkClass}>
            {he.dashViewToday}
          </Link>
        }
      />
      <p className="mb-2 text-body-sm text-fg-muted">{he.dashUnscheduledLead}</p>
      <ul className="flex flex-col divide-y divide-border">
        {items.slice(0, 8).map((item) => (
          <li key={item.entity_id}>
            <Link
              className={dashRowClass(true)}
              to="/app/jobs/$jobId"
              params={{ jobId: item.entity_id }}
              data-testid="dash-unscheduled-row"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body font-semibold text-fg [overflow-wrap:anywhere]">
                  {item.title_he || item.number}
                </span>
                <span className="text-body-sm text-fg-muted [overflow-wrap:anywhere]">
                  {[item.customer_name, item.site_name].filter(Boolean).join(" · ") || "—"}
                </span>
              </span>
              <span className="text-body-sm font-medium text-action-text">{he.openLinkedJob}</span>
            </Link>
          </li>
        ))}
      </ul>
    </DashPanel>
  );
}

export function UnscheduledWorkEmpty() {
  return (
    <DashPanel data-testid="dash-unscheduled" data-state="empty" aria-labelledby="dash-unscheduled-heading">
      <DashPanelHeader title={he.dashUnscheduledTitle} titleId="dash-unscheduled-heading" />
      <DashEmpty title={he.dashUnscheduledEmpty} />
    </DashPanel>
  );
}
