import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";

export function AuthHeader({
  kicker,
  stepOf,
  title,
  description,
}: {
  kicker?: string;
  stepOf?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      {/* Desktop shows the brand in AuthBrandPanel. */}
      <div className="flex flex-col gap-1 lg:hidden">
        <Link
          to="/"
          className="ltr-meta w-fit text-label font-semibold tracking-[0.2em] text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {he.brand}
        </Link>
        <p className="text-caption text-fg-muted">{he.authPlatformLabel}</p>
      </div>
      <div className="flex flex-col gap-2">
        {kicker || stepOf ? (
          <p className="flex flex-wrap items-center gap-x-2 text-label">
            {kicker ? <span className="font-semibold text-info">{kicker}</span> : null}
            {kicker && stepOf ? (
              <span className="text-fg-subtle" aria-hidden>
                ·
              </span>
            ) : null}
            {stepOf ? <span className="text-fg-muted">{stepOf}</span> : null}
          </p>
        ) : null}
        <h1 className="text-h1 text-balance text-fg">{title}</h1>
        {description ? <p className="text-body text-pretty text-fg-muted">{description}</p> : null}
      </div>
    </div>
  );
}
