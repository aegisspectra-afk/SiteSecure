import type { InputHTMLAttributes } from "react";
import { cn } from "./cn";

type BoxProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hideLabel?: boolean;
};

const rowClass =
  "inline-flex min-h-[var(--tap-target)] cursor-pointer items-center gap-2.5 text-body text-fg has-[:disabled]:cursor-not-allowed has-[:disabled]:text-fg-muted";

const boxClass =
  "size-[1.125rem] shrink-0 cursor-[inherit] border-border accent-[var(--color-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50";

export function Checkbox({ label, hideLabel, className, id, ...props }: BoxProps) {
  return (
    <label className={rowClass}>
      <input
        id={id}
        type="checkbox"
        aria-label={hideLabel ? label : undefined}
        className={cn(boxClass, "rounded-[3px]", className)}
        {...props}
      />
      {hideLabel ? null : <span>{label}</span>}
    </label>
  );
}

export function Radio({ label, className, id, ...props }: BoxProps) {
  return (
    <label className={rowClass}>
      <input id={id} type="radio" className={cn(boxClass, className)} {...props} />
      <span>{label}</span>
    </label>
  );
}

export function Switch({
  label,
  checked,
  onCheckedChange,
  disabled,
  id,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="group inline-flex min-h-[var(--tap-target)] items-center gap-2.5 rounded-[var(--radius-control)] text-body text-fg focus-visible:outline-none disabled:cursor-not-allowed disabled:text-fg-muted"
    >
      <span
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors duration-[var(--duration-base)] ease-standard group-focus-visible:shadow-[var(--focus-ring)]",
          checked ? "bg-action" : "bg-border",
          disabled && "opacity-50",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-bg shadow-subtle transition-[inset-inline-start] duration-[var(--duration-base)] ease-standard motion-reduce:transition-none",
            checked ? "start-[18px]" : "start-0.5",
          )}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}
