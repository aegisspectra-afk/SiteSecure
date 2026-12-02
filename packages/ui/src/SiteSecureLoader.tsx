import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * SITE SECURE branded loader ("Sentinel Shield & Core Diamond").
 *
 * One animation core, three optical sizes, two layouts:
 * - the brand diamond (core) breathes — opacity + a 6% scale, never rotates;
 * - a short segment travels once around the perimeter (the shield for `large`, a diamond
 *   frame for `small` / `medium`) — a precise "system initialising" sweep, not a spinner.
 *
 * Geometry mirrors the BrandMark (shield + diamond) used in the app sidebar. All motion is pure
 * CSS (keyframes live next to the tokens in `@site-secure/design-system/tokens.css`) and stops
 * under `prefers-reduced-motion`, leaving a static brand mark. State is never conveyed by motion
 * alone: a `label` makes the loader a polite live region; without one the mark is decorative.
 */

export type SiteSecureLoaderSize = "small" | "medium" | "large";
export type SiteSecureLoaderVariant = "inline" | "fullscreen";
/** `brand` = brand blue (`--color-action-text`); `current` = inherit text colour (e.g. inside buttons). */
export type SiteSecureLoaderTone = "brand" | "current";

type CommonProps = {
  /** Optical size. Defaults to `large` for `fullscreen`, `medium` otherwise. */
  size?: SiteSecureLoaderSize;
  tone?: SiteSecureLoaderTone;
  /** Visible status text. Makes the loader a `role="status"` live region. */
  label?: string;
  className?: string;
};

export type SiteSecureLoaderProps =
  | (CommonProps & {
      /** Mark only (decorative) or mark + label on one line. */
      variant?: "inline";
      wordmark?: never;
      subtitle?: never;
      children?: never;
    })
  | (CommonProps & {
      /** Centered, viewport-high boot / initialisation screen on the page background. */
      variant: "fullscreen";
      /** Brand wordmark under the mark (Latin, letter-spaced). */
      wordmark?: string;
      subtitle?: string;
      /** Extra status content under the label, e.g. a list of initialisation stages. */
      children?: ReactNode;
    });

const SHIELD = "M12 2.75 20.25 8v5.2c0 4.35-3.35 8.05-8.25 9.8-4.9-1.75-8.25-5.45-8.25-9.8V8L12 2.75Z";
const BRAND_DIAMOND = "M12 7.25 16 11l-4 3.75L8 11l4-3.75Z";
const FRAME = "M12 2.5 21.5 12 12 21.5 2.5 12Z";
const CORE = "M12 8 16 12 12 16 8 12Z";

const GEOMETRY: Record<
  SiteSecureLoaderSize,
  { box: string; outline: string; core: string; stroke: number; track: boolean }
> = {
  /* 16px: core + travelling frame segment only (a hairline track would blur at this size). */
  small: { box: "size-4", outline: FRAME, core: CORE, stroke: 2.2, track: false },
  medium: { box: "size-10", outline: FRAME, core: CORE, stroke: 1.2, track: true },
  /* Full shield + the exact BrandMark diamond. */
  large: { box: "size-16", outline: SHIELD, core: BRAND_DIAMOND, stroke: 0.9, track: true },
};

function LoaderMark({
  size,
  tone,
  className,
}: {
  size: SiteSecureLoaderSize;
  tone: SiteSecureLoaderTone;
  className?: string;
}) {
  const g = GEOMETRY[size];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-size={size}
      className={cn("ss-loader inline-block shrink-0", tone === "brand" && "ss-loader--brand", g.box, className)}
    >
      {g.track ? <path className="ss-loader__track" d={g.outline} strokeWidth={g.stroke} /> : null}
      <path className="ss-loader__trace" d={g.outline} pathLength={100} strokeWidth={g.stroke} />
      <path className="ss-loader__core" d={g.core} strokeWidth={g.stroke} />
    </svg>
  );
}

export function SiteSecureLoader(props: SiteSecureLoaderProps) {
  const { tone = "brand", label, className } = props;

  if (props.variant === "fullscreen") {
    const { size = "large", wordmark, subtitle, children } = props;
    return (
      <div
        role="status"
        aria-live="polite"
        data-variant="fullscreen"
        className={cn(
          "flex min-h-dvh w-full flex-col items-center justify-center gap-5 bg-bg px-5 py-8 text-center text-fg",
          className,
        )}
      >
        <LoaderMark size={size} tone={tone} />
        {wordmark || subtitle ? (
          <div className="flex flex-col gap-1">
            {wordmark ? (
              <p className="ltr-meta text-label font-semibold tracking-[0.2em] text-fg">{wordmark}</p>
            ) : null}
            {subtitle ? <p className="text-caption text-fg-muted">{subtitle}</p> : null}
          </div>
        ) : null}
        {label ? <p className="text-body text-fg-muted">{label}</p> : null}
        {children}
      </div>
    );
  }

  const { size = "medium" } = props;
  if (!label) return <LoaderMark size={size} tone={tone} className={className} />;
  return (
    <span
      role="status"
      aria-live="polite"
      data-variant="inline"
      className={cn("inline-flex items-center gap-2 text-body text-fg-muted", className)}
    >
      <LoaderMark size={size} tone={tone} />
      <span>{label}</span>
    </span>
  );
}
