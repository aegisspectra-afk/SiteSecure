import type { OpsBoard } from "@site-secure/api-client";
import { cn } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { DashPanel, DashPanelHeader, dashLinkClass } from "./dash-ui";

/**
 * D1 ops card: today's jobs per technician and jobs nobody is assigned to.
 * Owner/administrator/manager only (the API omits ops_board for other roles).
 * "Completed and awaiting billing" is not shown: no billing state exists in the data.
 */
export function OpsBoardCard({ board }: { board: OpsBoard }) {
  const { technicians, unassigned_today: unassignedToday, unassigned_open: unassignedOpen } = board;

  return (
    <DashPanel aria-labelledby="ops-board-heading" data-testid="ops-board">
      <DashPanelHeader title={he.opsBoardTitle} titleId="ops-board-heading" />

      <h3 className="text-label text-fg-muted" id="ops-board-techs">
        {he.opsBoardByTechnician}
      </h3>
      {technicians.length ? (
        <ul className="grid gap-2 @xl:grid-cols-2 @5xl:grid-cols-3" aria-labelledby="ops-board-techs">
          {technicians.map((tech) => (
            <li
              key={tech.user_id}
              className="flex min-h-14 min-w-0 flex-col justify-center gap-0.5 rounded-[var(--radius-control)] bg-[color-mix(in_srgb,var(--color-fg)_4%,transparent)] px-3 py-2.5"
              data-testid="ops-board-tech"
            >
              <p className="text-body font-semibold text-fg [overflow-wrap:anywhere]">
                <bdi>{tech.name}</bdi>
              </p>
              <p className="text-body-sm text-fg-muted">{he.opsBoardTechLine(tech.jobs_today, tech.in_progress, tech.completed)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-fg-muted" data-testid="ops-board-no-techs">
          {he.opsBoardNoAssignedToday}
        </p>
      )}

      <div
        className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3"
        data-testid="ops-board-unassigned"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-body font-semibold text-fg">{he.opsBoardUnassignedTitle}</p>
          <p className={cn("text-body-sm", unassignedOpen > 0 ? "text-warning" : "text-fg-muted")}>
            {he.opsBoardUnassignedLine(unassignedOpen, unassignedToday)}
          </p>
        </div>
        {unassignedOpen > 0 ? (
          <Link to="/app/attention" className={dashLinkClass} data-testid="ops-board-unassigned-link">
            {he.opsBoardUnassignedCta}
          </Link>
        ) : null}
      </div>
    </DashPanel>
  );
}
