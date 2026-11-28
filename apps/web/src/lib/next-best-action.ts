import type { AttentionGroup, DashboardSummary, LeadOut, WorkspaceUsage } from "@site-secure/api-client";
import { he } from "../i18n/he";
import { attentionEntityCount } from "./attention-queue";
import { quoteConversion } from "./ux-metrics";
import { leadDisplayTitle, leadRequirementsSummary } from "./leads";
import type { SetupStep } from "./workspace-setup";

export type NextActionHref =
  | "/app/customers"
  | "/app/quotes"
  | "/app/quotes/new"
  | `/app/quotes/${string}`
  | `/app/leads/${string}`
  | "/app/settings/users"
  | "/app/settings"
  | "/app/settings/roles"
  | "/app/settings/security";

export type NextAction = {
  id: string;
  title: string;
  body: string;
  href: NextActionHref;
  label: string;
};

/**
 * Operational decision engine: live work beats onboarding setup.
 * Invite/team setup only surfaces when there is nothing operational to do.
 */
export function nextBestAction(opts: {
  /** Kept for callers; activation progress lives on ActivationCard / workspaceSetup. */
  setup: { complete: boolean; steps: SetupStep[] };
  summary: DashboardSummary | null;
  attention: AttentionGroup[];
  usage: WorkspaceUsage | null;
  canCreateQuote: boolean;
  canInvite: boolean;
  canViewQuotes: boolean;
  canCreateProject?: boolean;
  leadAttention?: LeadOut | null;
}): NextAction | null {
  void opts.setup;
  if (opts.leadAttention) {
    const lead = opts.leadAttention;
    const name = lead.contact_name || leadDisplayTitle(lead);
    return {
      id: `lead-attention-${lead.id}`,
      title: he.leadNextActionVisit(name),
      body: `${leadRequirementsSummary(lead)} · ${he.leadNextActionVisitBody}`,
      href: `/app/leads/${lead.id}` as NextActionHref,
      label: he.leadNextActionOpenLead,
    };
  }

  const pendingProject = opts.attention.find((group) => group.kind === "quote_approved_pending_project");
  if (opts.canViewQuotes && pendingProject && pendingProject.count > 0) {
    const first = pendingProject.items[0];
    return {
      id: "approved-pending-project",
      title: he.nextActionPendingProjects(pendingProject.count),
      body: he.nextActionPendingProjectsBody,
      href: first ? (`/app/quotes/${first.entity_id}` as NextActionHref) : "/app/quotes",
      label: opts.canCreateProject ? he.nextActionCreateProject : he.kpiViewQuotes,
    };
  }

  const quoteAttention = opts.attention.find((group) => group.items.some((item) => item.entity_type === "quote"));
  if (opts.canViewQuotes && quoteAttention && quoteAttention.count > 0) {
    return {
      id: "quote-attention",
      title: he.nextActionOpenQuotes(quoteAttention.count),
      body: quoteAttention.label_he,
      href: "/app/quotes",
      label: he.kpiViewQuotes,
    };
  }

  if (opts.canViewQuotes && (opts.summary?.quotes_open ?? 0) > 0) {
    return {
      id: "open-quotes",
      title: he.nextActionOpenQuotes(opts.summary!.quotes_open),
      body: he.kpiQuotesOpenHint(
        opts.summary?.quotes_draft ?? 0,
        opts.summary?.quotes_sent ?? 0,
        opts.summary?.quotes_viewed ?? 0,
      ),
      href: "/app/quotes",
      label: he.kpiViewQuotes,
    };
  }

  const conversion = quoteConversion(opts.summary);
  if (opts.canCreateQuote && conversion.total === 0) {
    return {
      id: "first-quote",
      title: he.uxStartFirstQuote,
      body: he.nextActionFirstQuoteBody,
      href: "/app/quotes/new",
      label: he.nextActionCreateQuote,
    };
  }

  // Invite is optional team growth — never the primary activation signal.
  // Only surface after the workspace already has commercial quote activity.
  if (conversion.total > 0) {
    const field = opts.usage?.meters.find((meter) => meter.key === "seats_field");
    if (
      opts.canInvite &&
      field &&
      !field.unlimited &&
      !field.at_limit &&
      !field.capability_unavailable &&
      field.limit > 0 &&
      field.current === 0
    ) {
      return {
        id: "invite-field",
        title: he.uxInviteField,
        body: he.uxSeatEmpty,
        href: "/app/settings/users",
        label: he.inviteUser,
      };
    }
  }

  return null;
}

export function attentionCount(groups: AttentionGroup[]): number {
  return attentionEntityCount(groups);
}
