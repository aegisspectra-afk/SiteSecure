import { Card, cn, type StatusTone } from "@site-secure/ui";
import type { HTMLAttributes, ReactNode } from "react";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Hover tint on top of a panel. Nested surfaces use the same fg mix: --color-bg-subtle
 * equals --color-bg-1 in the dark theme and would disappear there.
 */
const dashHover = "hover:bg-[color-mix(in_srgb,var(--color-fg)_6%,transparent)]";

/** Quiet text action in a panel header ("show all"). */
export const dashLinkClass = cn(
  "-me-2 inline-flex min-h-[var(--tap-target)] shrink-0 items-center rounded-[var(--radius-control)] px-2",
  "text-body-sm font-medium text-action-text no-underline transition-colors duration-[var(--duration-fast)] hover:bg-action-subtle",
  focusRing,
);

/** Secondary action that sits under panel content. */
export const dashSecondaryActionClass = cn(
  "inline-flex min-h-[var(--tap-target)] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-border bg-bg-1 px-4",
  "text-body-sm font-medium text-fg no-underline transition-colors duration-[var(--duration-fast)]",
  dashHover,
  focusRing,
);

/** Row inside a panel list; negative inline margin keeps text aligned with the panel heading. */
export function dashRowClass(interactive: boolean) {
  return cn(
    "-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-start gap-3 rounded-[var(--radius-control)] px-2 py-3 text-start no-underline",
    interactive && cn("transition-colors duration-[var(--duration-fast)]", dashHover, focusRing),
  );
}

export const dashToneDot: Record<StatusTone, string> = {
  neutral: "bg-fg-subtle",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export function DashPanel({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <section className="min-w-0" {...props}>
      <Card className={cn("flex h-full min-w-0 flex-col gap-3 p-4 sm:p-5", className)}>{children}</Card>
    </section>
  );
}

export function DashPanelHeader({
  title,
  titleId,
  count,
  action,
  level = 2,
}: {
  title: ReactNode;
  titleId: string;
  count?: ReactNode;
  action?: ReactNode;
  level?: 1 | 2 | 3;
}) {
  const Heading = level === 1 ? "h1" : level === 3 ? "h3" : "h2";
  return (
    <div className="flex min-h-[var(--tap-target)] items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <Heading id={titleId} className={cn(level === 1 ? "text-h2" : "text-h4", "text-fg")}>
          {title}
        </Heading>
        {count != null ? <span className="text-body-sm text-fg-muted tabular-nums">{count}</span> : null}
      </div>
      {action}
    </div>
  );
}

/** Calm empty copy inside a panel; the panel keeps its heading. */
export function DashEmpty({ title, body, action }: { title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body font-medium text-fg">{title}</p>
      {body ? <p className="text-body-sm text-fg-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Named group of panels. The label is presentational; each panel keeps its own heading. */
export function DashSection({
  id,
  label,
  children,
  className,
}: {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={label} data-testid={`dash-zone-${id}`} className={cn("flex min-w-0 flex-col gap-3", className)}>
      <p className="text-label text-fg-muted">{label}</p>
      {children}
    </section>
  );
}
