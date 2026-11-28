import { Button, Card, ErrorState } from "@site-secure/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Navigate, createFileRoute } from "@tanstack/react-router";
import { ObserveDashboard, OpsDashboard } from "../../components/dashboard/OpsDashboard";
import { filterLeadAttention } from "../../components/dashboard/LeadsAttention";
import { DashboardSkeleton } from "../../components/dashboard/DashboardSkeleton";
import { he } from "../../i18n/he";
import { activeMembership } from "../../lib/active-membership";
import { can } from "../../lib/can";
import { homeVariant } from "../../lib/home";
import { useSession } from "../../lib/session";

export const Route = createFileRoute("/app/dashboard")({
  component: DashboardPage,
});

export function DashboardPage() {
  const { session, api } = useSession();
  const membership = activeMembership(session);
  const variant = homeVariant(membership?.role_key);
  const workspaceId = membership?.workspace_id;
  const features = membership?.features ?? [];
  const roleKey = membership?.role_key;

  if (variant === "today") return <Navigate to="/app/today" />;
  if (variant === "workforce") return <Navigate to="/app/workforce" />;
  if (!can(roleKey, "dashboard.view", features)) {
    return <ErrorState title={he.noDashboardPermission} />;
  }

  return (
    <DashboardBody
      workspaceId={workspaceId}
      roleKey={roleKey}
      features={features}
      variant={variant}
      workspaceStatus={membership?.workspace_status}
      workspaceName={membership?.workspace_name ?? null}
      displayName={session?.profile?.full_name?.trim() || session?.email || null}
      api={api}
    />
  );
}

function DashboardBody({
  workspaceId,
  roleKey,
  features,
  variant,
  workspaceStatus,
  workspaceName,
  displayName,
  api,
}: {
  workspaceId: string | undefined;
  roleKey: string | undefined;
  features: string[];
  variant: "ops" | "sales" | "observe" | "today";
  workspaceStatus?: string;
  workspaceName?: string | null;
  displayName?: string | null;
  api: ReturnType<typeof useSession>["api"];
}) {
  const canTeam = can(roleKey, "users.view", features) || can(roleKey, "workspace.billing", features);
  const canProbeCustomers = can(roleKey, "crm.view", features) || can(roleKey, "crm.create", features);

  const query = useQuery({
    queryKey: ["dashboard", workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => api.getDashboard(workspaceId!),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const usage = useQuery({
    queryKey: ["usage", workspaceId],
    enabled: Boolean(workspaceId) && canTeam,
    queryFn: () => api.getUsage(workspaceId!),
    staleTime: 60_000,
  });
  const leadAttentionQuery = useQuery({
    queryKey: ["dashboard-lead-next", workspaceId],
    // Defer until core dashboard settles — leads are secondary attention, not first paint.
    enabled: Boolean(workspaceId) && can(roleKey, "leads.view", features) && query.isSuccess,
    queryFn: () => api.listLeads(workspaceId!, { limit: 20 }),
    staleTime: 30_000,
  });
  // Only probe customers when usage cannot supply quota_clients (non-team, or usage failed).
  const customersProbe = useQuery({
    queryKey: ["activation-customers", workspaceId],
    enabled: Boolean(workspaceId) && canProbeCustomers && (!canTeam || usage.isError),
    queryFn: () => api.listCustomers(workspaceId!, { limit: 1 }),
    staleTime: 60_000,
  });

  const leadAttention =
    (leadAttentionQuery.data?.items ?? []).find(
      (row) => row.status === "visit_scheduling" || row.status === "new" || row.status === "contacted",
    ) ?? null;
  const leadAttentionItems = filterLeadAttention(leadAttentionQuery.data?.items ?? []);

  if (!workspaceId) return <ErrorState title={he.dashboardError} />;
  // Core Dashboard payload gates the skeleton. Secondary surfaces (usage/leads) must not.
  if (query.isLoading) return <DashboardSkeleton />;
  if (query.isError || !query.data) {
    return (
      <div className="mx-auto w-full max-w-[90rem]" role="alert" data-testid="dashboard-error">
        <Card className="p-0">
          <ErrorState
            title={he.dashboardError}
            action={
              <Button variant="secondary" loading={query.isFetching} onClick={() => void query.refetch()}>
                {he.retry}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const memberCount = canTeam ? (usage.data?.active_members ?? null) : null;
  const usageData = canTeam ? (usage.data ?? null) : null;

  let customerCount: number | null = null;
  let countsReady = true;
  if (canTeam) {
    if (usage.isLoading) {
      countsReady = false;
    } else if (usage.data) {
      customerCount = usage.data.meters.find((m) => m.key === "quota_clients")?.current ?? 0;
    } else if (usage.isError) {
      if (customersProbe.isLoading) {
        countsReady = false;
      } else {
        customerCount = customersProbe.isError ? 0 : (customersProbe.data?.items.length ?? 0);
      }
    } else {
      customerCount = 0;
    }
  } else if (canProbeCustomers) {
    if (customersProbe.isLoading) {
      countsReady = false;
    } else {
      customerCount = customersProbe.isError ? 0 : (customersProbe.data?.items.length ?? 0);
    }
  }

  if (variant === "observe") {
    return (
      <ObserveDashboard
        data={query.data}
        workspaceStatus={workspaceStatus}
        roleKey={roleKey}
        features={features}
        displayName={displayName}
        workspaceName={workspaceName}
        leadAttentionItems={leadAttentionItems}
      />
    );
  }
  return (
    <OpsDashboard
      data={query.data}
      roleKey={roleKey}
      features={features}
      memberCount={memberCount}
      usage={usageData}
      workspaceStatus={workspaceStatus}
      leadAttention={leadAttention}
      leadAttentionItems={leadAttentionItems}
      displayName={displayName}
      workspaceName={workspaceName}
      customerCount={customerCount}
      countsReady={countsReady}
      workspaceId={workspaceId}
    />
  );
}
