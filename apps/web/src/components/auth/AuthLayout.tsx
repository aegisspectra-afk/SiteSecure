import type { ReactNode } from "react";
import { cn } from "@site-secure/ui";
import { he } from "../../i18n/he";
import { useDocumentMeta } from "../../lib/document-meta";
import { AuthBrandPanel } from "./AuthBrandPanel";
import { AuthHeader } from "./AuthHeader";
import { AuthStepRail, type AuthStepStatus } from "./AuthStepRail";
import { AuthTrust } from "./AuthTrust";
import { LegalNav } from "../public/LegalNav";

/** Auth, onboarding and invitation shell; follows the light / dark / system theme. */
export function AuthLayout({
  title,
  kicker,
  heading,
  description,
  steps,
  children,
  footer,
  showTrust = true,
  variant = "default",
}: {
  title: string;
  kicker?: string;
  heading?: string;
  description?: string;
  steps?: readonly { n: string; label: string; status: AuthStepStatus }[];
  children: ReactNode;
  footer?: ReactNode;
  showTrust?: boolean;
  variant?: "default" | "login";
}) {
  useDocumentMeta({
    title: `${title} — ${he.brand}`,
    robots: "noindex, nofollow",
  });
  const currentIndex = steps?.findIndex((step) => step.status === "current") ?? -1;
  const stepOf =
    steps && currentIndex >= 0 ? he.authStepOf(currentIndex + 1, steps.length) : undefined;
  const slideKey = steps?.[currentIndex]?.n ?? "form";
  return (
    <div className="auth-root auth-adaptive flex min-h-dvh flex-col lg:flex-row" dir="ltr">
      <a href="#auth-form" className="skip-link">
        {he.skipToForm}
      </a>
      <AuthBrandPanel />
      <main className="auth-main flex flex-1 flex-col justify-center px-5 py-8 sm:px-8 lg:px-12 lg:py-16">
        <div className="auth-form-column mx-auto flex w-full max-w-[440px] flex-col gap-6">
          <div
            className={cn(
              "auth-panel px-5 py-7 sm:px-8 sm:py-8 lg:px-10 lg:py-10",
              variant === "login" && "auth-panel-login",
            )}
            dir="rtl"
          >
            <div className="flex flex-col gap-7">
              <AuthHeader kicker={kicker} stepOf={stepOf} title={heading ?? title} description={description} />
              {steps ? <AuthStepRail steps={steps} /> : null}
              <div id="auth-form" tabIndex={-1} className="auth-form-body outline-none">
                {steps ? (
                  <div key={slideKey} className="auth-form-slide">
                    {children}
                  </div>
                ) : (
                  children
                )}
              </div>
              {footer ? <div className="auth-form-footer">{footer}</div> : null}
            </div>
          </div>
          <div className="flex flex-col items-center gap-3" dir="rtl">
            {showTrust ? <AuthTrust /> : null}
            <LegalNav compact className="justify-center" />
            <p className="public-mono text-center text-caption text-fg-muted">{he.authFooterLegal}</p>
          </div>
        </div>
      </main>
    </div>
  );
}
