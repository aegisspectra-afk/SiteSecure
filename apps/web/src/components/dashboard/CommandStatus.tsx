import type { AttentionGroup, DashboardItem } from "@site-secure/api-client";
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { he } from "../../i18n/he";
import { ATTENTION_DISPLAY_LIMIT, attentionEntityCount, attentionQueueLimited } from "../../lib/attention-queue";
import { AttentionList } from "./AttentionList";
import { DashboardCreateProjectDialog } from "./DashboardCreateProjectDialog";
import { DashPanel, DashPanelHeader, dashLinkClass } from "./dash-ui";

export function CommandStatus({
  attention = [],
  canCreateProject = true,
  viewAllTo = "/app/attention",
  workspaceId,
}: {
  attention?: AttentionGroup[];
  canCreateProject?: boolean;
  /** "Show all" opens the unified list (quotes, jobs and leads), not one module's list. */
  viewAllTo?: "/app/attention";
  workspaceId?: string | null;
}) {
  const [projectItem, setProjectItem] = useState<DashboardItem | null>(null);
  const count = attentionEntityCount(attention);
  const { hasMore } = attentionQueueLimited(attention, {
    canCreateProject,
    limit: ATTENTION_DISPLAY_LIMIT,
  });

  if (!count) {
    return (
      <DashPanel id="command-attention" aria-labelledby="command-heading" data-testid="dash-attention" data-state="calm">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-success-subtle text-success">
            <CheckCircle2 className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="command-heading" className="text-h4 text-fg">
              {he.commandTitle}
            </h2>
            <p className="text-body-sm text-fg-muted" role="status">
              {he.commandQuietBody}
            </p>
          </div>
        </div>
      </DashPanel>
    );
  }

  return (
    <DashPanel id="command-attention" aria-labelledby="command-heading" data-testid="dash-attention" data-state="active">
      <DashPanelHeader
        title={he.dashCommandQueueCount(count)}
        titleId="command-heading"
        action={
          hasMore ? (
            <Link to={viewAllTo} className={dashLinkClass} data-testid="attention-view-all">
              {he.attentionShowAll}
            </Link>
          ) : null
        }
      />
      <AttentionList
        groups={attention}
        framed={false}
        canCreateProject={canCreateProject}
        limit={ATTENTION_DISPLAY_LIMIT}
        onCreateProject={
          canCreateProject && workspaceId ? (item) => setProjectItem(item) : undefined
        }
      />
      {projectItem && workspaceId ? (
        <DashboardCreateProjectDialog
          item={projectItem}
          workspaceId={workspaceId}
          onClose={() => setProjectItem(null)}
        />
      ) : null}
    </DashPanel>
  );
}
