import { Card, cn, type StatusTone } from "@site-secure/ui";
import type { AttentionGroup, DashboardItem } from "@site-secure/api-client";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import {
  attentionQueueLimited,
  attentionVisual,
  waitingDays,
  type AttentionQueueItem,
  type AttentionVisual,
} from "../../lib/attention-queue";
import { itemHref } from "../../lib/home";
import { relativeAgeLabel } from "../../lib/relative-age";
import { dashRowClass, dashToneDot } from "./dash-ui";

const visualTone: Record<AttentionVisual["color"], StatusTone> = {
  red: "danger",
  yellow: "warning",
  blue: "info",
  purple: "neutral",
};

function stateLabel(row: AttentionQueueItem): string {
  if (row.kind === "quote_awaiting_us") return he.attentionStateViewed;
  if (row.kind === "quote_approved_pending_project") return he.attentionStateApproved;
  if (row.kind === "quote_expiring") return he.attentionStateExpiring;
  if (row.kind === "quote_stale_draft") return he.attentionStateDraft;
  if (row.kind === "quote_awaiting_customer") return he.attentionStateWaitingCustomer;
  return row.item.title_he;
}

function primaryReason(row: AttentionQueueItem): string {
  if (row.kind === "quote_awaiting_us") return he.commandViewedWhy;
  if (row.kind === "quote_expiring") return he.commandExpiringWhy;
  if (row.kind === "quote_stale_draft") return he.commandStaleWhy;
  if (row.kind === "quote_approved_pending_project") return he.commandApprovedWhy;
  if (row.kind === "quote_awaiting_customer") {
    const days = waitingDays(row.item.updated_at);
    return days == null ? row.item.title_he : he.commandAwaitingDays(days);
  }
  return row.item.title_he;
}

/** Soft warm tone for items waiting ≥2 calendar days — temperature, not alarm. */
function isAgingWarm(updatedAt: string | null | undefined): boolean {
  const days = waitingDays(updatedAt);
  return days != null && days >= 2;
}

function AttentionMeta({ row }: { row: AttentionQueueItem }) {
  const warm = isAgingWarm(row.item.updated_at);
  const reason = primaryReason(row);
  const age =
    row.kind === "quote_awaiting_customer" ? null : relativeAgeLabel(row.item.updated_at);
  const signals = row.secondarySignals.filter((signal) => signal && signal !== reason && signal !== age);

  return (
    <span className="flex flex-wrap gap-x-1.5 text-body-sm text-fg-muted" data-aging={warm ? "true" : undefined}>
      <span>{reason}</span>
      {age ? (
        <>
          <span aria-hidden>·</span>
          <span className={warm ? "font-medium text-warning" : undefined}>{age}</span>
        </>
      ) : null}
      {signals.map((signal) => (
        <span key={signal} className="flex gap-x-1.5">
          <span aria-hidden>·</span>
          <span>{signal}</span>
        </span>
      ))}
    </span>
  );
}

function canCreateProjectAction(row: AttentionQueueItem, canCreateProject: boolean): boolean {
  if (!canCreateProject) return false;
  if (row.kind === "quote_approved_pending_project") return true;
  return (row.item.actions ?? []).includes("create_project");
}

function AttentionRow({
  row,
  canCreateProject,
  onCreateProject,
}: {
  row: AttentionQueueItem;
  canCreateProject: boolean;
  onCreateProject?: (item: DashboardItem) => void;
}) {
  const item = row.item;
  const visual = attentionVisual(row);
  const href = itemHref(item.entity_type, item.entity_id);
  const num = item.number?.trim() || null;
  const label = stateLabel(row);
  const context = item.customer_name || item.site_name || null;
  const createDirect = canCreateProjectAction(row, canCreateProject) && Boolean(onCreateProject);

  const tone = visualTone[visual.color];
  const interactive = createDirect || Boolean(href);

  const body = (
    <>
      <span className={cn("mt-2 size-2.5 shrink-0 rounded-full", dashToneDot[tone])} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold text-fg [overflow-wrap:anywhere]">
          {num ? (
            <>
              <bdi className="tabular-nums" dir="ltr">
                {num}
              </bdi>
              <span className="text-fg-subtle" aria-hidden>
                {" · "}
              </span>
            </>
          ) : null}
          <span>{label}</span>
        </span>
        {context ? <span className="text-body-sm text-fg-muted [overflow-wrap:anywhere]">{context}</span> : null}
        <AttentionMeta row={row} />
      </span>
      {interactive ? (
        <span className="shrink-0 self-center text-body-sm font-medium text-action-text" data-testid="attention-cta">
          {row.actionLabel}
        </span>
      ) : null}
    </>
  );

  const className = dashRowClass(interactive);
  const rowData = {
    "data-testid": "attention-row",
    "data-tone": tone,
    "data-urgency": visual.urgency,
  };

  if (createDirect) {
    return (
      <li>
        <button type="button" className={className} {...rowData} onClick={() => onCreateProject?.(item)}>
          {body}
        </button>
      </li>
    );
  }

  if (href && item.entity_type === "quote") {
    return (
      <li>
        <Link to="/app/quotes/$quoteId" params={{ quoteId: item.entity_id }} className={className} {...rowData}>
          {body}
        </Link>
      </li>
    );
  }
  if (href && item.entity_type === "lead") {
    return (
      <li>
        <Link to="/app/leads/$leadId" params={{ leadId: item.entity_id }} className={className} {...rowData}>
          {body}
        </Link>
      </li>
    );
  }
  if (href && item.entity_type === "project") {
    return (
      <li>
        <Link to="/app/projects/$projectId" params={{ projectId: item.entity_id }} className={className} {...rowData}>
          {body}
        </Link>
      </li>
    );
  }
  if (href) {
    return (
      <li>
        <a href={href} className={className} {...rowData}>
          {body}
        </a>
      </li>
    );
  }
  return (
    <li className={className} {...rowData}>
      {body}
    </li>
  );
}

export function AttentionList({
  groups,
  framed = true,
  canCreateProject = true,
  limit,
  onCreateProject,
}: {
  groups: AttentionGroup[];
  framed?: boolean;
  canCreateProject?: boolean;
  limit?: number;
  onCreateProject?: (item: DashboardItem) => void;
}) {
  const { items } = attentionQueueLimited(groups, { canCreateProject, limit });
  if (!items.length) return null;
  const body = (
    <ul className="flex flex-col divide-y divide-border" data-testid="attention-list">
      {items.map((row) => (
        <AttentionRow
          key={`${row.item.entity_type}-${row.item.entity_id}`}
          row={row}
          canCreateProject={canCreateProject}
          onCreateProject={onCreateProject}
        />
      ))}
    </ul>
  );
  if (!framed) return body;
  return (
    <section aria-labelledby="attention-heading">
      <Card className="flex flex-col gap-3 p-4 sm:p-5">
        <h2 id="attention-heading" className="text-h4 text-fg">
          {he.attentionTitle}
        </h2>
        {body}
      </Card>
    </section>
  );
}
