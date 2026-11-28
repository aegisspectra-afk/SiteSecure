import type { WorkspaceUsage, WorkspaceUsageMeter } from "@site-secure/api-client";
import { Alert } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { meterTone, usageMeterQuotaLine } from "../../lib/ux-metrics";
import { dashSecondaryActionClass } from "./dash-ui";

/** Meters that need a compact dashboard warning (approaching / at / over limit). */
export function usageThresholdMeters(usage: WorkspaceUsage | null | undefined): WorkspaceUsageMeter[] {
  if (!usage) return [];
  return usage.meters.filter((meter) => {
    if (meter.unlimited || meter.limit <= 0) return false;
    const tone = meterTone(meter);
    return tone === "warning" || tone === "danger";
  });
}

/** Compact actionable quota warning row — not a Dashboard module. */
export function UsageThresholdBanner({
  meters,
  canManageTeam = false,
}: {
  meters: WorkspaceUsageMeter[];
  canManageTeam?: boolean;
}) {
  if (!meters.length) return null;
  const primary = meters[0];
  const line = usageMeterQuotaLine(primary);
  const primaryTone = meterTone(primary);
  const over = !primary.unlimited && primary.limit > 0 && primary.current > primary.limit;
  const title = over
    ? he.usageThresholdMeterOver(primary.label_he)
    : primary.at_limit
      ? he.usageThresholdMeterFull(primary.label_he)
      : he.usageThresholdTitle;

  return (
    <Alert
      tone={primaryTone === "danger" ? "danger" : "warning"}
      action={
        canManageTeam ? (
          <Link to="/app/settings/users" className={dashSecondaryActionClass}>
            {he.usageManageUsers}
          </Link>
        ) : (
          <Link to="/app/settings" className={dashSecondaryActionClass}>
            {he.settingsTitle}
          </Link>
        )
      }
    >
      <section aria-labelledby="usage-threshold-heading" data-testid="usage-threshold" data-tone={primaryTone}>
        <h2 id="usage-threshold-heading" className="text-h4 text-fg">
          {title}
        </h2>
        <p className="tabular-nums" data-testid="usage-threshold-line">
          {line}
        </p>
      </section>
    </Alert>
  );
}
