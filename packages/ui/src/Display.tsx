import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export type CardAppearance = "default" | "premium";

export function Card({
  className,
  appearance = "default",
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  appearance?: CardAppearance;
  /** Whole card is a click/link target: hover lift + focus ring on the focused child. */
  interactive?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-panel)] border border-border bg-bg-1 p-6 shadow-card",
        appearance === "premium" &&
          "ss-premium-card rounded-[var(--radius-premium)] border-[color:var(--color-premium-hairline,var(--color-border))] bg-[var(--color-premium-surface,var(--color-bg-1))] p-5 shadow-[var(--shadow-premium)]",
        interactive &&
          "cursor-pointer transition-[border-color,box-shadow] duration-[var(--duration-fast)] ease-standard hover:border-[color-mix(in_srgb,var(--color-action)_40%,var(--color-border))] hover:shadow-elevated focus-within:shadow-[var(--focus-ring)]",
        className,
      )}
      {...props}
    />
  );
}

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

const badgeTone: Record<StatusTone, string> = {
  neutral: "border-border bg-bg-subtle text-fg-muted",
  info: "border-transparent bg-info-subtle text-info",
  success: "border-transparent bg-success-subtle text-success",
  warning: "border-transparent bg-warning-subtle text-warning",
  danger: "border-transparent bg-danger-subtle text-danger",
};

export function Badge({
  children,
  className,
  tone = "neutral",
}: {
  children: ReactNode;
  className?: string;
  tone?: StatusTone;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2 py-0.5 text-caption font-medium",
        badgeTone[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const toneDot: Record<StatusTone, string> = {
  neutral: "bg-fg-muted",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export function Status({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: StatusTone;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-caption font-medium text-fg">
      <span className={cn("size-2 rounded-full", toneDot[tone])} aria-hidden />
      {label}
    </span>
  );
}

const toneText: Record<StatusTone, string> = {
  neutral: "text-fg-muted",
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: StatusTone;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-[var(--radius-panel)] border border-border bg-bg-1 p-4 shadow-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-label text-fg-muted">{label}</span>
        {icon ? (
          <span className="text-fg-subtle [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
        ) : null}
      </div>
      <span className="text-h2 tabular-nums text-fg">{value}</span>
      {hint ? <span className={cn("text-caption", toneText[tone])}>{hint}</span> : null}
    </div>
  );
}
