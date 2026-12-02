import type { DashboardItem } from "@site-secure/api-client";
import { Status, cn, type StatusTone } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { Clock } from "lucide-react";
import { he } from "../../i18n/he";
import { DashEmpty, DashPanel, DashPanelHeader, dashLinkClass, dashRowClass, dashSecondaryActionClass } from "./dash-ui";

function formatTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function formatTodaySchedule(
  item: Pick<DashboardItem, "scheduled_for" | "scheduled_end">,
): string | null {
  const start = formatTime(item.scheduled_for);
  const end = formatTime(item.scheduled_end);
  if (start && end) return `${start}–${end}`;
  return start;
}

export function todayStatusTone(
  status: string | null | undefined,
  _severity?: string | null,
): "active" | "success" | "warning" | "info" | "neutral" {
  if (status === "in_progress") return "active";
  if (status === "completed") return "success";
  if (status === "blocked") return "warning";
  if (status === "scheduled") return "info";
  return "neutral";
}

const statusTone: Record<ReturnType<typeof todayStatusTone>, StatusTone> = {
  active: "info",
  success: "success",
  warning: "warning",
  info: "neutral",
  neutral: "neutral",
};

function statusLabel(status: string | null | undefined): string | null {
  if (status && status in he.jobStatuses) {
    return he.jobStatuses[status as keyof typeof he.jobStatuses];
  }
  return null;
}

function ActiveWorkRow({ item }: { item: DashboardItem }) {
  const isJob = item.entity_type === "job";
  const schedule = formatTodaySchedule(item);
  const tone = todayStatusTone(item.status, item.severity);
  const label = statusLabel(item.status);
  const rowData = {
    "data-testid": "today-row",
    "data-tone": tone,
    "data-interactive": isJob ? "true" : "false",
  };
  const body = (
    <>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full",
          tone === "active" ? "bg-info-subtle text-info" : "bg-[color-mix(in_srgb,var(--color-fg)_4%,transparent)] text-fg-muted",
        )}
        aria-hidden
      >
        <Clock className="size-[18px]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold text-fg [overflow-wrap:anywhere]">{item.title_he || item.number}</span>
        <span className="text-body-sm text-fg-muted [overflow-wrap:anywhere]">
          {[item.customer_name, item.site_name].filter(Boolean).join(" · ") || "—"}
        </span>
        {label || item.number ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {label ? <Status tone={statusTone[tone]} label={label} /> : null}
            {item.number ? (
              <bdi className="text-body-sm tabular-nums text-fg-muted" dir="ltr" data-testid="today-row-number">
                {item.number}
              </bdi>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-end">
        {schedule ? (
          <bdi className="text-body-sm font-semibold tabular-nums text-fg" dir="ltr" data-testid="today-row-time">
            {schedule}
          </bdi>
        ) : (
          <span className="text-body-sm text-fg-muted">{he.fieldNoSchedule}</span>
        )}
        {isJob ? <span className="text-body-sm font-medium text-action-text">{he.openLinkedJob}</span> : null}
      </span>
    </>
  );

  if (isJob) {
    return (
      <Link className={dashRowClass(true)} to="/app/jobs/$jobId" params={{ jobId: item.entity_id }} {...rowData}>
        {body}
      </Link>
    );
  }
  return (
    <div className={dashRowClass(false)} {...rowData}>
      {body}
    </div>
  );
}

export function ActiveWork({
  items,
  compactEmpty = false,
}: {
  items: DashboardItem[];
  compactEmpty?: boolean;
}) {
  const viewToday = (
    <Link to="/app/today" className={dashLinkClass}>
      {he.dashViewToday}
    </Link>
  );

  if (!items.length && compactEmpty) {
    return (
      <DashPanel
        id="dash-today-anchor"
        aria-labelledby="active-work-heading"
        data-testid="dash-today"
        data-state="empty"
      >
        <DashPanelHeader title={he.todayTitle} titleId="active-work-heading" action={viewToday} />
        <DashEmpty
          title={he.todayRestDay}
          body={he.todayEmptyWhy}
          action={
            <span className="flex flex-wrap gap-2">
              <Link to="/app/today" className={dashSecondaryActionClass}>
                {he.todayEmptyScheduleCta}
              </Link>
              <Link
                to="/app/projects"
                search={{ quoteId: undefined, customerId: undefined, siteId: undefined }}
                className={dashSecondaryActionClass}
              >
                {he.todayEmptyNextCta}
              </Link>
            </span>
          }
        />
      </DashPanel>
    );
  }

  return (
    <DashPanel
      id="dash-today-anchor"
      aria-labelledby="active-work-heading"
      data-testid="dash-today"
      data-state={items.length ? "list" : "empty"}
    >
      <DashPanelHeader
        title={he.todayTitle}
        titleId="active-work-heading"
        count={items.length ? he.activeWorkCount(items.length) : null}
        action={viewToday}
      />
      {items.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => (
            <li key={item.entity_id}>
              <ActiveWorkRow item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <DashEmpty title={he.todayRestDay} body={he.todayEmptyWhy} />
      )}
    </DashPanel>
  );
}
