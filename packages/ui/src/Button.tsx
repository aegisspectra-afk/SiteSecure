import { LoaderCircle } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import { SPIN_CLASS } from "./Feedback";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "pill" | "link";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
};

const variants: Record<ButtonVariant, string> = {
  primary: "bg-action text-action-fg hover:bg-action-hover active:bg-action-active",
  secondary: "bg-bg text-fg border border-border hover:bg-bg-subtle active:bg-bg-0",
  ghost: "bg-transparent text-fg hover:bg-bg-subtle active:bg-bg-0",
  danger: "bg-danger text-danger-fg hover:opacity-90 active:opacity-80",
  pill: "ss-btn-pill bg-action text-action-fg hover:bg-action-hover active:bg-action-active",
  /* Text action. --color-action-text keeps ≥4.5:1 on cards in light AND dark (plain --color-action does not in dark). */
  link: "bg-transparent font-medium text-action-text hover:bg-action-subtle hover:underline active:bg-action-subtle",
};

const disabledVisual: Record<ButtonVariant, string> = {
  primary: "bg-bg-subtle text-fg-muted border border-border hover:bg-bg-subtle",
  secondary: "bg-bg-subtle text-fg-muted border border-border hover:bg-bg-subtle",
  ghost: "bg-transparent text-fg-muted hover:bg-transparent",
  danger: "bg-bg-subtle text-fg-muted border border-border hover:bg-bg-subtle",
  pill: "ss-btn-pill bg-bg-subtle text-fg-muted border border-border hover:bg-bg-subtle",
  link: "bg-transparent text-fg-muted hover:bg-transparent hover:no-underline",
};

/* Touch screens always get the full --tap-target (48px ≤768px), whatever the size. */
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-9 max-md:min-h-[var(--tap-target)] min-w-16 px-3 text-body-sm font-medium",
  md: "min-h-[var(--tap-target)] min-w-24 px-4 text-label",
  lg: "min-h-12 min-w-28 px-6 text-body-lg font-semibold",
};

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    loadingLabel,
    className,
    disabled,
    children,
    type = "button",
    ...props
  },
  ref,
) {
  const isDisabled = Boolean(disabled) || loading;
  const showDisabledLook = Boolean(disabled) && !loading;
  const showLoadingLabel = loading && Boolean(loadingLabel);
  const isPill = variant === "pill";
  const isLink = variant === "link";
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] transition-colors duration-[var(--duration-fast)] ease-standard",
        sizes[size],
        isLink && "min-w-0 px-2",
        focusRing,
        isPill &&
          "min-h-[var(--premium-cta-height)] rounded-[var(--radius-pill)] px-6 text-base font-semibold tracking-[-0.02em] transition-transform duration-[var(--motion-press)] [transition-timing-function:var(--ease-out-cubic)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
        isDisabled && "cursor-not-allowed",
        showDisabledLook ? disabledVisual[variant] : variants[variant],
        className,
      )}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-disabled={isDisabled || undefined}
      aria-label={showLoadingLabel ? loadingLabel : undefined}
      {...props}
    >
      {showLoadingLabel ? (
        <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
          <LoaderCircle className={cn("size-4 shrink-0", SPIN_CLASS)} aria-hidden />
          <span>{loadingLabel}</span>
        </span>
      ) : (
        <>
          {loading ? <LoaderCircle className={cn("absolute size-4 shrink-0", SPIN_CLASS)} aria-hidden /> : null}
          <span
            className={cn(
              "inline-flex items-center justify-center gap-2 whitespace-nowrap [&_svg]:size-4 [&_svg]:shrink-0",
              loading && "invisible",
            )}
          >
            {children}
          </span>
        </>
      )}
    </button>
  );
});

export type IconButtonVariant = "ghost" | "secondary" | "primary" | "danger";

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> & {
  /** Required: icon-only controls have no visible text. */
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  loading?: boolean;
};

const iconVariants: Record<IconButtonVariant, string> = {
  ghost: "bg-transparent text-fg-muted hover:bg-bg-subtle hover:text-fg active:bg-bg-0",
  secondary: "bg-bg text-fg border border-border hover:bg-bg-subtle active:bg-bg-0",
  primary: "bg-action text-action-fg hover:bg-action-hover active:bg-action-active",
  danger: "bg-transparent text-danger hover:bg-danger-subtle active:bg-danger-subtle",
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = "ghost", loading = false, disabled, className, type = "button", ...props },
  ref,
) {
  const isDisabled = Boolean(disabled) || loading;
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-busy={loading || undefined}
      disabled={isDisabled}
      className={cn(
        "inline-flex size-[var(--tap-target)] shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-[var(--duration-fast)] ease-standard [&_svg]:size-[1.125rem] [&_svg]:shrink-0",
        focusRing,
        iconVariants[variant],
        isDisabled && "cursor-not-allowed opacity-50",
        className,
      )}
      {...props}
    >
      {loading ? <LoaderCircle className={SPIN_CLASS} aria-hidden /> : icon}
    </button>
  );
});
