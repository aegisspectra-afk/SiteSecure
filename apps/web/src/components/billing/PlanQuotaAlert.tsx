import { Button } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { activeMembership } from "../../lib/active-membership";
import { can } from "../../lib/can";
import { trackMarketingEvent } from "../../lib/marketing-analytics";
import { BILLING_ROUTE, type PlanQuotaNotice } from "../../lib/plan-quota";
import { useSession } from "../../lib/session";
import { BillingUpgradeDialog } from "./BillingUpgradeDialog";

type PlanQuotaAlertProps = {
  notice?: PlanQuotaNotice | null;
  fallbackError?: string | null;
  workspaceId?: string | null;
  className?: string;
  testId?: string;
};

export function PlanQuotaAlert({ notice, fallbackError, className = "", testId, ...rest }: PlanQuotaAlertProps) {
  if (!notice) {
    if (!fallbackError) return null;
    return (
      <p className={`text-sm text-danger ${className}`.trim()} role="alert" data-testid={testId}>
        {fallbackError}
      </p>
    );
  }
  return <PlanQuotaUpgradeNotice notice={notice} className={className} testId={testId} {...rest} />;
}

function PlanQuotaUpgradeNotice({
  notice,
  workspaceId,
  className,
  testId,
}: Omit<PlanQuotaAlertProps, "notice" | "fallbackError"> & { notice: PlanQuotaNotice }) {
  const { session } = useSession();
  const membership = activeMembership(session);
  const resolvedWorkspaceId = workspaceId ?? membership?.workspace_id ?? null;
  const canBilling = can(
    membership?.role_key,
    "workspace.billing",
    membership?.features,
    membership?.permissions,
  );
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    trackMarketingEvent("upgrade_cta_viewed", {
      source: "plan_quota_alert",
      required_plan: notice.requiredPlanKey ?? "pro",
    });
  }, [notice.message, notice.requiredPlanKey]);

  return (
    <div
      className={`rounded-[var(--radius-card)] border border-border bg-bg-subtle p-3.5 text-sm ${className}`.trim()}
      role="alert"
      data-testid={testId ?? "plan-quota-alert"}
    >
      <p className="font-medium leading-6 text-fg">{notice.message}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-3">
        {canBilling && resolvedWorkspaceId ? (
          <Button
            type="button"
            variant="secondary"
            className="min-h-12"
            onClick={() => {
              trackMarketingEvent("upgrade_cta_clicked", {
                source: "plan_quota_alert",
                required_plan: notice.requiredPlanKey ?? "pro",
              });
              setDialogOpen(true);
            }}
          >
            {notice.ctaLabel}
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">
            לעדכון המסלול והרחבת המכסה ניתן לפנות למנהל/ת סביבת העבודה.
          </span>
        )}
        {canBilling ? (
          <Link
            to={BILLING_ROUTE}
            className="text-xs font-medium text-action hover:underline"
          >
            מעבר למנוי ושימוש
          </Link>
        ) : null}
      </div>
      {canBilling && resolvedWorkspaceId ? (
        <BillingUpgradeDialog
          workspaceId={resolvedWorkspaceId}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          defaultTargetPlan={notice.requiredPlanKey}
          reasonMessage={notice.message}
        />
      ) : null}
    </div>
  );
}
