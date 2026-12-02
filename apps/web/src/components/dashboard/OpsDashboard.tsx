import type { DashboardResponse, LeadOut, WorkspaceUsage } from "@site-secure/api-client";
import { EmptyState, cn } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import {
  deriveActivation,
  quoteCountFromSummary,
  shouldShowActivationCard,
} from "../../lib/activation";
import {
  attentionEntityCount,
  filterLeadAttention,
  leadsToAttentionGroups,
} from "../../lib/attention-queue";
import { can } from "../../lib/can";
import { hasFeature, homeVariant } from "../../lib/home";
import { nextBestAction, type NextAction } from "../../lib/next-best-action";
import { peekPublicCctvDraft } from "../../lib/public-cctv-draft";
import { liveAdminActions, workspaceSetup } from "../../lib/workspace-setup";
import { ActiveWork } from "./ActiveWork";
import { CommandStatus } from "./CommandStatus";
import { DashboardActivity } from "./DashboardActivity";
import { buildCreateActions } from "./DashboardCreateMenu";
import { DashboardCommandHero } from "./DashboardCommandHero";
import { DashboardFreshness } from "./DashboardFreshness";
import { DashSection, dashSecondaryActionClass } from "./dash-ui";
import { NextBestAction } from "./NextBestAction";
import { OpsBoardCard } from "./OpsBoardCard";
import { QuotePipeline } from "./QuotePipeline";
import { RecentQuotes } from "./RecentQuotes";
import { UnscheduledWork } from "./UnscheduledWork";
import { UsageThresholdBanner, usageThresholdMeters } from "./UsageThresholdBanner";
import { WorkspaceSetup } from "./WorkspaceSetup";

/**
 * Daily overview — greeting, today's signals and quick actions, then ops and commercial panels.
 */
export function OpsDashboard({
  data,
  roleKey,
  features,
  memberCount = null,
  usage = null,
  leadAttention: _leadAttention = null,
  leadAttentionItems = [],
  displayName = null,
  workspaceName = null,
  customerCount = null,
  countsReady = true,
  workspaceId = null,
}: {
  data: DashboardResponse;
  roleKey: string | undefined;
  features: string[];
  memberCount?: number | null;
  usage?: WorkspaceUsage | null;
  workspaceStatus?: string;
  leadAttention?: LeadOut | null;
  leadAttentionItems?: LeadOut[];
  displayName?: string | null;
  workspaceName?: string | null;
  customerCount?: number | null;
  countsReady?: boolean;
  workspaceId?: string | null;
}) {
  const quoteCount = quoteCountFromSummary(data.summary);
  const activation = deriveActivation({
    customerCount,
    quoteCount,
    countsReady,
  });
  const setup = workspaceSetup({
    roleKey,
    features,
    customerCount: countsReady ? (customerCount ?? 0) : null,
    quoteCount: countsReady ? quoteCount : null,
    memberCount,
    pendingInvites: usage?.pending_invites,
  });
  const summary = data.summary;
  const canCreateQuote = can(roleKey, "quotes.create", features) && hasFeature(features, "quotes");
  const canCreateCustomer = can(roleKey, "crm.create", features) && hasFeature(features, "crm");
  const canCreateProject = can(roleKey, "projects.create", features);
  const quoteCta = canCreateQuote;
  const invite = liveAdminActions(roleKey, features).find((action) => action.href === "/app/settings/users");
  const showQuotes = Boolean(summary) && can(roleKey, "quotes.view", features) && hasFeature(features, "quotes");
  const showActivation = shouldShowActivationCard({
    activation,
    canCreateQuote,
    canCreateCustomer,
  });

  const leadRows = showActivation ? [] : filterLeadAttention(leadAttentionItems);
  const attentionGroups = [
    ...data.attention,
    ...(showActivation ? [] : leadsToAttentionGroups(leadRows)),
  ];
  const attentionTotal = attentionEntityCount(attentionGroups);
  // The API already leaves out quotes shown under "needs attention" (and falls back to the
  // newest when all of them are there). Filtering again here emptied the card.
  const recentQuotes = data.recent_quotes ?? [];
  const activityItems = data.activity ?? [];

  const setupProgress =
    !setup.complete && setup.total > 0
      ? { percent: setup.percent, done: setup.done, total: setup.total }
      : null;
  const todayItems = data.today.items;
  // The API sends ops_board only to owner/administrator/manager (who can assign jobs);
  // the same rule is applied here so a stray payload is never shown to other roles.
  const opsBoard = can(roleKey, "jobs.assign", features) ? (data.ops_board ?? null) : null;
  const hasAnyJobs = Boolean(
    opsBoard &&
      (opsBoard.technicians.length > 0 ||
        opsBoard.jobs_today > 0 ||
        opsBoard.unassigned_open > 0 ||
        (summary?.jobs_open ?? 0) > 0),
  );
  const showOpsBoard = Boolean(opsBoard && (!showActivation || hasAnyJobs));
  // Sales API returns empty today jobs by design — hide the empty Today tile (no /app/today ping-pong).
  const showToday =
    can(roleKey, "jobs.view", features) && homeVariant(roleKey) !== "sales";
  const thresholdMeters = usageThresholdMeters(usage);
  const canManageTeam = Boolean(invite) || can(roleKey, "users.view", features);
  const showUsageBanner = thresholdMeters.length > 0 && roleKey !== "sales" && canManageTeam;

  const cctvDraft = showActivation && canCreateQuote ? peekPublicCctvDraft() : null;
  const baseNextAction = showActivation
    ? nextBestAction({
        setup,
        summary,
        attention: attentionGroups,
        usage,
        canCreateQuote,
        canInvite: false,
        canViewQuotes: showQuotes,
        canCreateProject,
        leadAttention: _leadAttention,
      })
    : null;
  const effectiveNextAction: NextAction | null = cctvDraft && canCreateQuote
    ? {
        id: "resume-cctv-draft",
        title: he.dashboardCctvDraftTitle(cctvDraft.camera_count),
        body: he.dashboardCctvDraftBody,
        href: "/app/quotes/new",
        label: he.dashboardCctvDraftCta,
      }
    : showActivation && !activation.hasCustomer && canCreateCustomer && !canCreateQuote
      ? {
          id: "first-customer",
          title: he.activationCreateCustomerTitle,
          body: he.activationBodyCustomerOnly,
          href: "/app/customers",
          label: he.activationCreateCustomer,
        }
      : showActivation && activation.hasCustomer && canCreateQuote
        ? {
            id: "first-quote-with-customer",
            title: he.activationTitleWithCustomer,
            body: he.activationBodyWithCustomer,
            href: "/app/quotes/new",
            label: he.nextActionCreateQuote,
          }
        : baseNextAction;
  const showWorkspaceSetup =
    showActivation &&
    !setup.complete &&
    (roleKey === "owner" || roleKey === "administrator" || roleKey === "manager" || roleKey === "admin");

  const showTodaySection = showToday;
  // Always keep Attention + Activity rails visible (calm/empty states) outside activation.
  const showActivity = !showActivation;
  const showAttention = !showActivation;
  const showCommercial = showQuotes && Boolean(summary) && !showActivation;
  const unscheduledItems = data.unscheduled?.items ?? [];
  const showUnscheduled = showToday && !showActivation && unscheduledItems.length > 0;
  const showGettingStarted = showWorkspaceSetup || Boolean(showActivation && effectiveNextAction);

  const showPrimary = showTodaySection || showAttention || showOpsBoard || showUnscheduled;
  const showSecondary = showActivity || showCommercial;

  const isSparseWorkbench = !showAttention && !showSecondary && showTodaySection && showGettingStarted;

  const showCreateActions = buildCreateActions(roleKey, features).length > 0;

  const gettingStarted = (
    <>
      {showActivation && effectiveNextAction ? (
        <NextBestAction
          action={effectiveNextAction}
          setupProgress={setupProgress}
          showPreview
          startQuoteStep={activation.hasCustomer ? "menu" : "create"}
        />
      ) : null}
      {showWorkspaceSetup ? (
        <WorkspaceSetup
          steps={setup.steps}
          percent={setup.percent}
          canInvite={Boolean(invite)}
          businessConfigured={Boolean(workspaceName?.trim())}
        />
      ) : null}
    </>
  );

  return (
    <div
      className="@container mx-auto flex w-full max-w-[90rem] flex-col gap-6 pb-2"
      data-testid="dashboard"
      data-layout={isSparseWorkbench ? "workbench" : "zones"}
    >
      <DashboardCommandHero
        displayName={displayName}
        workspaceName={workspaceName}
        roleKey={roleKey}
        features={features}
        attentionCount={attentionTotal}
        todayCount={todayItems.length}
        quotesOpen={showQuotes ? (summary?.quotes_open ?? 0) : 0}
        showQuotes={showQuotes}
        showToday={showToday}
        showCreate={showCreateActions}
        activationMode={showActivation}
        summary={showQuotes ? summary : null}
        chart={data.business_chart ?? null}
        secondaryAction={
          !quoteCta && invite ? (
            <Link to={invite.href} className={dashSecondaryActionClass}>
              {invite.label}
            </Link>
          ) : undefined
        }
      />

      {showUsageBanner ? <UsageThresholdBanner meters={thresholdMeters} canManageTeam={canManageTeam} /> : null}

      {isSparseWorkbench ? (
        <div className="grid min-w-0 gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-testid="dash-workbench">
          <div className="flex min-w-0 flex-col gap-4" data-testid="dash-rail">
            {gettingStarted}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {showTodaySection ? <ActiveWork items={todayItems} compactEmpty /> : null}
            {showOpsBoard && opsBoard ? <OpsBoardCard board={opsBoard} /> : null}
          </div>
        </div>
      ) : (
        <>
          {showGettingStarted ? (
            <DashSection id="utility" label={he.dashZoneUtility}>
              <div
                className={cn(
                  "grid min-w-0 gap-4",
                  showWorkspaceSetup && showActivation && effectiveNextAction && "@4xl:grid-cols-2",
                )}
              >
                {gettingStarted}
              </div>
            </DashSection>
          ) : null}

          {showPrimary ? (
            <DashSection id="ops" label={he.dashZoneOps}>
              {showAttention || showTodaySection ? (
                <div
                  className={cn(
                    "grid min-w-0 gap-4",
                    showAttention && showTodaySection && "@4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
                  )}
                >
                  {showAttention ? (
                    <CommandStatus
                      attention={attentionGroups}
                      canCreateProject={canCreateProject}
                      workspaceId={workspaceId}
                    />
                  ) : null}
                  {showTodaySection ? <ActiveWork items={todayItems} compactEmpty /> : null}
                </div>
              ) : null}
              {showUnscheduled ? <UnscheduledWork items={unscheduledItems} /> : null}
              {showOpsBoard && opsBoard ? <OpsBoardCard board={opsBoard} /> : null}
            </DashSection>
          ) : null}

          {showSecondary ? (
            <DashSection id="commercial" label={he.dashZoneCommercial}>
              {showActivity || (showCommercial && summary) ? (
                <div className={cn("grid min-w-0 gap-4", showActivity && showCommercial && "@4xl:grid-cols-2")}>
                  {showActivity ? <DashboardActivity items={activityItems} /> : null}
                  {showCommercial && summary ? <QuotePipeline summary={summary} /> : null}
                </div>
              ) : null}
              {showCommercial ? <RecentQuotes quotes={recentQuotes} /> : null}
            </DashSection>
          ) : null}
        </>
      )}

      <DashboardFreshness generatedAt={data.generated_at} />
    </div>
  );
}

export function ObserveDashboard({
  data,
  roleKey,
  features = [],
  displayName = null,
  workspaceName = null,
  leadAttentionItems = [],
}: {
  data: DashboardResponse;
  workspaceStatus?: string;
  roleKey?: string;
  features?: string[];
  displayName?: string | null;
  workspaceName?: string | null;
  leadAttentionItems?: LeadOut[];
}) {
  const showQuotes = Boolean(data.summary) && can(roleKey, "quotes.view", features) && hasFeature(features, "quotes");
  const leadRows = filterLeadAttention(leadAttentionItems);
  const attentionGroups = [...data.attention, ...leadsToAttentionGroups(leadRows)];
  const attentionTotal = attentionEntityCount(attentionGroups);
  const canViewJobs = can(roleKey, "jobs.view", features);
  const showToday = canViewJobs;
  const recentQuotes = data.recent_quotes ?? [];
  const activityItems = data.activity ?? [];
  const unscheduledItems = data.unscheduled?.items ?? [];
  const empty =
    attentionTotal === 0 &&
    data.today.items.length === 0 &&
    activityItems.length === 0 &&
    recentQuotes.length === 0 &&
    unscheduledItems.length === 0;

  return (
    <div
      className="@container mx-auto flex w-full max-w-[90rem] flex-col gap-6 pb-2"
      data-testid="dashboard"
      data-layout="observe"
    >
      <DashboardCommandHero
        displayName={displayName}
        workspaceName={workspaceName}
        roleKey={roleKey}
        features={features}
        attentionCount={attentionTotal}
        todayCount={data.today.items.length}
        quotesOpen={showQuotes ? (data.summary?.quotes_open ?? 0) : 0}
        showQuotes={showQuotes}
        showToday={showToday}
        showCreate={false}
        summary={showQuotes ? data.summary : null}
        chart={data.business_chart ?? null}
      />

      <DashSection id="ops" label={he.dashZoneOps}>
        <div
          className={cn(
            "grid min-w-0 gap-4",
            showToday && "@4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
          )}
        >
          <CommandStatus attention={attentionGroups} canCreateProject={false} />
          {showToday ? <ActiveWork items={data.today.items} compactEmpty /> : null}
        </div>
        {unscheduledItems.length > 0 ? <UnscheduledWork items={unscheduledItems} /> : null}
      </DashSection>

      <DashSection id="commercial" label={he.dashZoneCommercial}>
        <div className={cn("grid min-w-0 gap-4", showQuotes && "@4xl:grid-cols-2")}>
          <DashboardActivity items={activityItems} />
          {showQuotes && data.summary ? <QuotePipeline summary={data.summary} linked={false} /> : null}
        </div>
        {showQuotes ? <RecentQuotes quotes={recentQuotes} /> : null}
      </DashSection>

      {empty ? (
        <EmptyState variant="card" title={he.dashboardEmptyTitle} description={he.viewerEmptyBody} />
      ) : null}

      <DashboardFreshness generatedAt={data.generated_at} />
    </div>
  );
}
