import type { BusinessChart, DashboardSummary } from "@site-secure/api-client";
import { cn } from "@site-secure/ui";
import { useEffect, useState, type ReactNode } from "react";
import { he } from "../../i18n/he";
import { dayPeriod, greetingForPeriod, msUntilNextDayPeriod, type DayPeriod } from "../../lib/greeting";
import { givenName } from "../../lib/workspace-header";
import { DashboardCommandBalance } from "./DashboardCommandBalance";
import { DashboardQuickActions } from "./DashboardQuickActions";

function formatOpsDateHeader(now = new Date()): string {
  return new Intl.DateTimeFormat("he-IL", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}

/** Boundary-aware period — updates only when crossing morning/afternoon/evening/night. */
function useDayPeriod(): DayPeriod {
  const [period, setPeriod] = useState<DayPeriod>(() => dayPeriod());

  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const now = new Date();
      setPeriod(dayPeriod(now));
      timer = window.setTimeout(tick, msUntilNextDayPeriod(now));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, []);

  return period;
}

type Signal = { key: string; value: number; label: string; href?: string };

const tileClass = "flex min-h-[5.5rem] min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-panel)] border bg-bg-1 p-4";

function SignalTile({ signal }: { signal: Signal }) {
  const warn = signal.key === "attention" && signal.value > 0;
  const body = (
    <>
      <span className={cn("text-body-sm", warn ? "font-medium text-warning" : "text-fg-muted")}>{signal.label}</span>
      <span className="text-h2 tabular-nums text-fg" aria-hidden>
        {signal.value}
      </span>
      <span className="sr-only">
        {signal.label}: {signal.value}
      </span>
    </>
  );
  const className = cn(
    tileClass,
    warn
      ? "border-[color-mix(in_srgb,var(--color-warning)_40%,var(--color-border))] no-underline transition-colors duration-[var(--duration-fast)] hover:bg-warning-subtle"
      : "border-border no-underline transition-colors duration-[var(--duration-fast)] hover:bg-bg-muted",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
  );
  if (signal.href) {
    return (
      <a
        href={signal.href}
        data-testid={`dash-signal-${signal.key}`}
        className={className}
        aria-label={`${signal.label}: ${signal.value}`}
      >
        {body}
      </a>
    );
  }
  return (
    <div data-testid={`dash-signal-${signal.key}`} className={cn(tileClass, "border-border")}>
      {body}
    </div>
  );
}

/**
 * Daily overview — greeting, today's signals, pipeline balance, Quick Actions.
 */
export function DashboardCommandHero({
  displayName,
  workspaceName,
  roleKey,
  features,
  attentionCount = 0,
  todayCount = 0,
  quotesOpen = 0,
  showQuotes = false,
  showToday = false,
  showCreate = true,
  activationMode = false,
  summary = null,
  chart = null,
  secondaryAction,
}: {
  displayName?: string | null;
  workspaceName?: string | null;
  roleKey?: string;
  features?: string[];
  attentionCount?: number;
  todayCount?: number;
  quotesOpen?: number;
  showQuotes?: boolean;
  showToday?: boolean;
  showCreate?: boolean;
  activationMode?: boolean;
  summary?: DashboardSummary | null;
  chart?: BusinessChart | null;
  secondaryAction?: ReactNode;
}) {
  const period = useDayPeriod();
  const greeting = greetingForPeriod(period);
  const rawName = givenName(displayName);
  // Never greet with email locals or QA technical identifiers.
  const looksTechnical =
    !rawName ||
    rawName.includes("@") ||
    /^phase\d/i.test(rawName) ||
    /\d{6,}/.test(rawName) ||
    rawName.includes(".");
  const shortName = looksTechnical ? "" : rawName;
  const featureList = features ?? [];
  const isQuiet = attentionCount === 0;
  const statusLine = activationMode
    ? he.dashboardFirstTimeWelcome
    : isQuiet
      ? he.commandQuiet
      : he.dashboardStatusBusy(attentionCount, todayCount);
  const showBalance = Boolean(showQuotes && summary);

  const signals: Signal[] = [];
  signals.push({
    key: "attention",
    value: attentionCount,
    label: he.dashSignalAttention,
    href: "#command-attention",
  });
  if (showToday) {
    signals.push({
      key: "today",
      value: todayCount,
      label: he.todayTitle,
      href: "#dash-today-anchor",
    });
  }
  if (showQuotes) {
    signals.push({
      key: "quotes",
      value: quotesOpen,
      label: he.dashSignalQuotes,
      href: "/app/quotes",
    });
  }
  const signalRow = signals.slice(0, 3);

  return (
    <header
      className="flex min-w-0 flex-col gap-5"
      data-testid="dash-hero"
      data-time-period={period}
      data-balance={showBalance ? "true" : "false"}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-body-sm text-fg-muted">
          <span>{formatOpsDateHeader()}</span>
          {workspaceName?.trim() ? (
            <>
              <span aria-hidden> · </span>
              <bdi className="font-medium text-fg">{workspaceName.trim()}</bdi>
            </>
          ) : null}
        </p>
        <h1 className="text-h1 text-fg" data-testid="dash-greeting">
          <span>{greeting}</span>
          {shortName ? (
            <>
              <span aria-hidden>,{"\u00A0"}</span>
              <bdi>{shortName}</bdi>
            </>
          ) : null}
        </h1>
        <p className="max-w-2xl text-body text-fg-muted" role="status" data-testid="dash-status-line">
          {statusLine}
        </p>
        {!activationMode && isQuiet ? (
          <p className="max-w-2xl text-body-sm text-fg-muted">{he.dashboardStatusLead}</p>
        ) : null}
      </div>

      <div
        className={cn("grid min-w-0 gap-3", showBalance && "@4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}
        data-testid="dash-overview"
      >
        {signalRow.length > 0 ? (
          <ul
            className={cn(
              "grid min-w-0 gap-3",
              signalRow.length === 3 ? "grid-cols-3" : signalRow.length === 2 ? "grid-cols-2" : "grid-cols-1",
            )}
            aria-label={he.commandHeaderChipsAria}
            data-testid="dash-signals"
          >
            {signalRow.map((signal) => (
              <li key={signal.key} className="flex min-w-0 flex-col [&>*]:flex-1">
                <SignalTile signal={signal} />
              </li>
            ))}
          </ul>
        ) : null}
        {showBalance && summary ? <DashboardCommandBalance summary={summary} chart={chart} /> : null}
      </div>

      {showCreate || secondaryAction ? (
        <div className="flex min-w-0 flex-col gap-3 @3xl:flex-row @3xl:flex-wrap @3xl:items-center">
          <DashboardQuickActions roleKey={roleKey} features={featureList} showCreate={showCreate} />
          {secondaryAction ? <div className="flex flex-wrap gap-2">{secondaryAction}</div> : null}
        </div>
      ) : null}
    </header>
  );
}
