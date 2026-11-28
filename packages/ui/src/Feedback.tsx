import { CircleAlert, CircleCheck, Inbox, Info, LoaderCircle, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";
import type { StatusTone } from "./Display";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[var(--radius-control)] bg-bg-subtle motion-reduce:animate-none",
        className,
      )}
      aria-hidden
    />
  );
}

/**
 * Single source of truth for spinning loaders (Spinner, Button / IconButton `loading`).
 * Under `prefers-reduced-motion: reduce` the rotation stops; the glyph stays a static
 * open arc (LoaderCircle), which still reads as "loading" — state is also conveyed by
 * `aria-busy` / `role="status"`, never by motion alone.
 */
export const SPIN_CLASS = "animate-spin motion-reduce:animate-none";

export function Spinner({
  label,
  size = "md",
  className,
}: {
  /** When set, announced to assistive tech; otherwise decorative. */
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const icon = (
    <LoaderCircle
      className={cn(
        "shrink-0 text-fg-muted",
        SPIN_CLASS,
        size === "sm" ? "size-4" : size === "lg" ? "size-8" : "size-5",
        className,
      )}
      aria-hidden
    />
  );
  if (!label) return icon;
  return (
    <span role="status" className="inline-flex items-center">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

type EmptyVariant = "plain" | "card";

export function EmptyState({
  title,
  description,
  action,
  icon,
  variant = "plain",
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  variant?: EmptyVariant;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-4 px-6 py-16 text-center",
        variant === "card" &&
          "rounded-[var(--radius-panel)] border border-dashed border-border bg-bg-1 py-12",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-bg-subtle text-fg-muted [&_svg]:size-6" aria-hidden>
        {icon ?? <Inbox />}
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 text-fg">{title}</h2>
        {description ? <p className="max-w-md text-body text-fg-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-4 px-6 py-16 text-center", className)}>
      <CircleAlert className="size-8 text-danger" aria-hidden />
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 text-fg">{title}</h2>
        {description ? <p className="max-w-md text-body text-fg-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function SuccessState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-4 px-6 py-16 text-center", className)}>
      <span
        className="flex size-8 items-center justify-center rounded-full bg-success/15 text-success"
        aria-hidden
      >
        ✓
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 text-fg">{title}</h2>
        {description ? <p className="max-w-md text-body text-fg-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function LoadingBlock({ label = "טוען" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-body text-fg-muted" role="status">
      <Spinner size="sm" />
      {label}
    </div>
  );
}

export type AlertTone = Exclude<StatusTone, "neutral">;

const alertTone: Record<AlertTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "border-[color-mix(in_srgb,var(--color-info)_30%,transparent)] bg-info-subtle", icon: "text-info", Icon: Info },
  success: {
    box: "border-[color-mix(in_srgb,var(--color-success)_30%,transparent)] bg-success-subtle",
    icon: "text-success",
    Icon: CircleCheck,
  },
  warning: {
    box: "border-[color-mix(in_srgb,var(--color-warning)_30%,transparent)] bg-warning-subtle",
    icon: "text-warning",
    Icon: TriangleAlert,
  },
  danger: {
    box: "border-[color-mix(in_srgb,var(--color-danger)_30%,transparent)] bg-danger-subtle",
    icon: "text-danger",
    Icon: CircleAlert,
  },
};

/** Inline, in-flow message. Danger/warning are announced immediately; info/success politely. */
export function Alert({
  tone = "info",
  title,
  children,
  action,
  onDismiss,
  dismissLabel = "סגור",
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}) {
  const { box, icon, Icon } = alertTone[tone];
  const urgent = tone === "danger" || tone === "warning";
  return (
    <div
      role={urgent ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-[var(--radius-panel)] border p-4 text-fg", box, className)}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", icon)} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="text-h4 text-fg">{title}</p> : null}
        {children ? <div className="text-body text-fg-muted">{children}</div> : null}
        {action ? <div className="mt-2 flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-me-2 -mt-2 inline-flex size-[var(--tap-target)] shrink-0 items-center justify-center rounded-[var(--radius-control)] text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-focus"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
