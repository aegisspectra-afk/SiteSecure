import { Check } from "lucide-react";
import { cn } from "@site-secure/ui";
import type { ButtonHTMLAttributes, HTMLAttributes, KeyboardEvent, ReactNode } from "react";

type AuthChoiceProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "role" | "type"> & {
  selected: boolean;
  /** `radio` must sit inside an AuthChoiceGroup; `toggle` is a standalone on/off chip. */
  kind?: "radio" | "toggle";
  hint?: ReactNode;
  leading?: ReactNode;
  /** Shrinks to content (chips) instead of filling the row. */
  inline?: boolean;
};

export function AuthChoice({
  selected,
  kind = "radio",
  hint,
  leading,
  inline = false,
  className,
  children,
  ...props
}: AuthChoiceProps) {
  return (
    <button
      type="button"
      role={kind === "radio" ? "radio" : undefined}
      aria-checked={kind === "radio" ? selected : undefined}
      aria-pressed={kind === "toggle" ? selected : undefined}
      className={cn(
        "flex min-h-[var(--tap-target)] items-center gap-3 rounded-[var(--radius-control)] border px-3.5 py-2.5 text-start text-body text-fg",
        "transition-[border-color,background-color,box-shadow] duration-[var(--duration-fast)] ease-standard motion-reduce:transition-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        "disabled:cursor-not-allowed disabled:opacity-60",
        selected
          ? "border-action bg-action-subtle shadow-[inset_0_0_0_1px_var(--color-action)]"
          : "border-border bg-bg hover:border-fg-subtle hover:bg-bg-subtle",
        inline ? "inline-flex" : "w-full",
        className,
      )}
      {...props}
    >
      {leading}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{children}</span>
        {hint ? <span className="text-body-sm text-fg-muted">{hint}</span> : null}
      </span>
      <Check className={cn("size-4 shrink-0 text-action", !selected && "invisible")} aria-hidden />
    </button>
  );
}

const NEXT_KEYS = new Set(["ArrowDown", "ArrowLeft"]);
const PREV_KEYS = new Set(["ArrowUp", "ArrowRight"]);

/** role="radiogroup" with arrow-key movement (RTL: left = next). */
export function AuthChoiceGroup({ onKeyDown, ...props }: HTMLAttributes<HTMLDivElement>) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const step = NEXT_KEYS.has(event.key) ? 1 : PREV_KEYS.has(event.key) ? -1 : 0;
    if (!step) return;
    const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
    const index = radios.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || radios.length < 2) return;
    event.preventDefault();
    const target = radios[(index + step + radios.length) % radios.length];
    target.focus();
    target.click();
  }
  return <div role="radiogroup" onKeyDown={handleKeyDown} {...props} />;
}
