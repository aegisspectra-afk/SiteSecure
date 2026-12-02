import { ActivityRow } from "@site-secure/ui";
import { Activity } from "lucide-react";
import { he } from "../../i18n/he";
import { DashPanel, DashPanelHeader } from "./dash-ui";

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false });
}

const MAX = 5;

/**
 * Limited activity from dashboard.activity only: quote_events + job completions.
 * Not a workspace-wide feed — copy must stay semantically honest.
 */
export function DashboardActivity({
  items,
}: {
  items: { entity_type: string; entity_id: string; title_he: string; occurred_at: string }[];
}) {
  const rows = items.slice(0, MAX);

  return (
    <DashPanel
      aria-labelledby="dash-activity-heading"
      data-testid="dash-activity"
      data-state={rows.length ? "list" : "empty"}
    >
      <div className="flex flex-col gap-0.5">
        <DashPanelHeader title={he.activityTitleLimited} titleId="dash-activity-heading" />
        <p className="text-body-sm text-fg-muted">{he.activityLeadLimited}</p>
      </div>
      {rows.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((item) => (
            <li
              key={`${item.entity_type}-${item.entity_id}-${item.occurred_at}`}
              className="py-2.5"
              data-testid="dash-activity-row"
            >
              <ActivityRow
                leading={<Activity aria-hidden strokeWidth={1.75} />}
                title={<span className="text-body">{item.title_he}</span>}
                trailing={
                  <bdi className="text-body-sm font-normal tabular-nums text-fg-muted" dir="ltr">
                    {formatWhen(item.occurred_at)}
                  </bdi>
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-body-sm text-fg-muted" role="status">
          <span className="font-medium text-fg">{he.activityEmptyTitleDash}</span>
          <span className="mt-1 block">{he.activityEmptyBodyDash}</span>
        </p>
      )}
    </DashPanel>
  );
}
