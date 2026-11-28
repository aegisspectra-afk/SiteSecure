import type { BusinessChart, DashboardSummary } from "@site-secure/api-client";
import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { formatDashboardMoney } from "../../lib/quotes";
import { DashboardMoney } from "./DashboardMoney";

/**
 * A sparkline needs a real series. One positive bucket on a zero baseline
 * draws a flat stroke and a cliff — hide that instead of inventing points.
 */
export function meaningfulSparkline(values: number[]): number[] | null {
  const clean = values.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 0));
  if (clean.length < 2) return null;
  const positive = clean.filter((v) => v > 0).length;
  if (positive < 2) return null;
  return clean;
}

function MiniSparkline({ values }: { values: number[] }) {
  const clean = meaningfulSparkline(values);
  if (!clean) return null;

  const width = 120;
  const height = 40;
  const padY = 4;
  const max = Math.max(...clean);
  const min = Math.min(...clean);
  const span = Math.max(max - min, 1);
  const step = width / (clean.length - 1);
  const points = clean
    .map((value, index) => {
      const x = index * step;
      const y = height - padY - ((value - min) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const last = clean[clean.length - 1] ?? 0;
  const first = clean[0] ?? 0;
  const rising = last >= first;

  return (
    <svg
      className="h-10 w-28 shrink-0 self-end"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden
      data-testid="dash-balance-spark"
    >
      <polyline
        fill="none"
        stroke={rising ? "var(--color-action)" : "var(--color-fg-muted)"}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

/**
 * Open pipeline balance next to today's signals.
 * Uses only DashboardSummary + BusinessChart — no invented metrics.
 */
export function DashboardCommandBalance({
  summary,
  chart = null,
}: {
  summary: DashboardSummary;
  chart?: BusinessChart | null;
}) {
  const openValue = summary.quotes_open_value ?? 0;
  const openCount = summary.quotes_open ?? 0;
  const approvedValue = summary.quotes_approved_value ?? 0;
  const sparkValues = chart?.revenue?.length ? chart.revenue : null;
  const openLabel = formatDashboardMoney(openValue);

  return (
    <Link
      to="/app/analytics"
      className="flex min-h-[5.5rem] min-w-0 items-stretch justify-between gap-4 rounded-[var(--radius-panel)] border border-border bg-bg-1 p-4 text-fg no-underline transition-colors duration-[var(--duration-fast)] hover:border-[color-mix(in_srgb,var(--color-action)_40%,var(--color-border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      aria-label={`${he.snapshotOpenValue}: ${openLabel.title}`}
      data-testid="dash-balance"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-body-sm text-fg-muted">{he.snapshotOpenValue}</p>
        <p className="text-h2 tabular-nums text-fg" data-testid="dash-balance-value">
          <DashboardMoney value={openValue} />
        </p>
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-body-sm text-fg-muted">
          <span>{he.dashBalanceOpenCount(openCount)}</span>
          <span>
            {he.snapshotApprovedValue} <DashboardMoney value={approvedValue} className="font-medium text-fg" />
          </span>
        </p>
      </div>
      {sparkValues ? <MiniSparkline values={sparkValues} /> : null}
    </Link>
  );
}
