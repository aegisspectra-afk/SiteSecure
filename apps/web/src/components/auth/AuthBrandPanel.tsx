import { Link } from "@tanstack/react-router";
import { he } from "../../i18n/he";
import { AuthProductFlow } from "./AuthProductFlow";

/** Brand identity stays navy in light and dark: `.dark` pulls the navy tokens for this panel only. */
export function AuthBrandPanel() {
  return (
    <aside
      aria-label={he.brand}
      className="dark auth-brand-panel relative hidden min-h-dvh w-[44%] shrink-0 flex-col justify-between gap-10 overflow-hidden bg-navy-950 px-10 py-10 text-fg lg:flex xl:px-14 xl:py-12"
      dir="rtl"
    >
      <div className="relative flex max-w-md flex-col gap-10">
        <div className="flex flex-col gap-1">
          <Link
            to="/"
            className="ltr-meta w-fit text-label font-semibold tracking-[0.2em] text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {he.brand}
          </Link>
          <p className="text-caption text-fg-muted">{he.authPlatformLabel}</p>
        </div>

        <p className="text-h1 text-balance text-fg xl:text-[2.25rem] xl:leading-[1.2]">
          <span className="block">{he.authHeadlineLine1}</span>
          <span className="block text-fg-muted">{he.authHeadlineLine2}</span>
        </p>

        <AuthProductFlow />
      </div>

      <p className="ltr-meta relative text-caption text-fg-subtle">{he.authAttribution}</p>
    </aside>
  );
}
