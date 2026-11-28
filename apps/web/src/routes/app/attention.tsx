import type { DashboardItem } from "@site-secure/api-client";
import { Button, Card, ErrorState } from "@site-secure/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AttentionList } from "../../components/dashboard/AttentionList";
import { DashboardCreateProjectDialog } from "../../components/dashboard/DashboardCreateProjectDialog";
import { DashboardSkeleton } from "../../components/dashboard/DashboardSkeleton";
import { dashLinkClass } from "../../components/dashboard/dash-ui";
import { he } from "../../i18n/he";
import { activeMembership } from "../../lib/active-membership";
import { attentionEntityCount, filterLeadAttention, leadsToAttentionGroups } from "../../lib/attention-queue";
import { can } from "../../lib/can";
import { useSession } from "../../lib/session";

export const Route = createFileRoute("/app/attention")({
  component: AttentionPage,
});

/** "הצג הכל" from the dashboard: every item that needs attention, quotes, jobs and leads together. */
export function AttentionPage() {
  const { session, api } = useSession();
  const membership = activeMembership(session);
  const workspaceId = membership?.workspace_id;
  const roleKey = membership?.role_key;
  const features = membership?.features ?? [];
  const allowed = can(roleKey, "dashboard.view", features);
  const canLeads = can(roleKey, "leads.view", features);
  const canCreateProject = can(roleKey, "projects.create", features);
  const [projectItem, setProjectItem] = useState<DashboardItem | null>(null);

  const query = useQuery({
    queryKey: ["dashboard-attention-full", workspaceId],
    enabled: Boolean(workspaceId) && allowed,
    queryFn: () => api.getDashboard(workspaceId!, { attention: "full" }),
    staleTime: 30_000,
  });
  const leads = useQuery({
    queryKey: ["dashboard-lead-next", workspaceId],
    enabled: Boolean(workspaceId) && allowed && canLeads,
    queryFn: () => api.listLeads(workspaceId!, { limit: 20 }),
    staleTime: 30_000,
  });

  if (!allowed) return <ErrorState title={he.noDashboardPermission} />;
  if (!workspaceId) return <ErrorState title={he.dashboardError} />;
  if (query.isLoading) return <DashboardSkeleton />;
  if (query.isError || !query.data) {
    return (
      <ErrorState
        title={he.attentionPageError}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {he.retry}
          </Button>
        }
      />
    );
  }

  const groups = [...query.data.attention, ...leadsToAttentionGroups(filterLeadAttention(leads.data?.items ?? []))];
  const count = attentionEntityCount(groups);

  return (
    <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-4" data-testid="attention-page">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-h1 text-fg">{he.attentionPageTitle(count)}</h1>
        <Link to="/app/dashboard" className={dashLinkClass}>
          {he.attentionPageBack}
        </Link>
      </div>
      {count === 0 ? (
        <Card className="p-4 sm:p-5" data-testid="attention-page-empty">
          <p className="text-body text-fg-muted" role="status">
            {he.commandQuietBody}
          </p>
        </Card>
      ) : (
        <section aria-label={he.attentionPageTitle(count)}>
          <Card className="p-4 sm:p-5">
            <AttentionList
              groups={groups}
              framed={false}
              canCreateProject={canCreateProject}
              limit={Number.MAX_SAFE_INTEGER}
              onCreateProject={canCreateProject ? (item) => setProjectItem(item) : undefined}
            />
          </Card>
        </section>
      )}
      {leads.isError ? (
        <p className="text-body-sm text-fg-muted" role="status">
          {he.attentionPageLeadsError}
        </p>
      ) : null}
      {projectItem ? (
        <DashboardCreateProjectDialog item={projectItem} workspaceId={workspaceId} onClose={() => setProjectItem(null)} />
      ) : null}
    </div>
  );
}
