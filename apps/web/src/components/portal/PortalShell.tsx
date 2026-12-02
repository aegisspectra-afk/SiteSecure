import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { he } from "../../i18n/he";

const PRIMARY_NAV = [
  { to: "/portal" as const, label: he.portalNavHome },
  { to: "/portal/quotes" as const, label: he.portalSectionQuotes },
  { to: "/portal/systems" as const, label: he.portalSectionSystems },
  { to: "/portal/service" as const, label: he.portalSectionService },
] as const;

const MORE_NAV = [
  { to: "/portal/documents" as const, label: he.portalSectionDocuments },
  { to: "/portal/profile" as const, label: he.portalSectionProfile },
  { to: "/portal/installations" as const, label: he.portalSectionInstallations },
  { to: "/portal/warranties" as const, label: he.portalSectionWarranties },
] as const;

export function PortalShell({
  title,
  brand,
  children,
  onSignOut,
  subtitle,
}: {
  title: string;
  brand?: string;
  children: ReactNode;
  onSignOut?: () => void;
  subtitle?: string;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const moreActive = MORE_NAV.some((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-6">
      <header className="mb-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.14em] text-fg-muted">{brand || he.portalDefaultBrand}</p>
            <h1 className="text-xl font-semibold text-fg">{title}</h1>
            {subtitle ? <p className="mt-1 text-base text-fg-muted">{subtitle}</p> : null}
          </div>
          {onSignOut ? (
            <button
              type="button"
              className="inline-flex min-h-12 items-center rounded-[var(--radius-control)] border border-border px-3 py-2 text-base text-fg"
              onClick={onSignOut}
            >
              {he.portalSignOut}
            </button>
          ) : null}
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-4">{children}</main>
      <footer className="mt-8 border-t border-border pt-4 text-center text-xs text-fg-muted">
        {he.portalFooterCreated}
      </footer>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/95 backdrop-blur supports-[backdrop-filter]:bg-bg/90"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        aria-label={he.portalNavLabel}
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5 gap-1 px-2 py-2">
          {PRIMARY_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex min-h-12 flex-col items-center justify-center rounded-[var(--radius-control)] px-1 text-center text-[13px] leading-tight text-fg"
              activeOptions={{ exact: item.to === "/portal" }}
              activeProps={{ className: "bg-action text-action-fg" }}
            >
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            className={`inline-flex min-h-12 flex-col items-center justify-center rounded-[var(--radius-control)] px-1 text-center text-[13px] leading-tight text-fg ${
              moreActive || moreOpen ? "bg-action text-action-fg" : ""
            }`}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            {he.portalSectionMore}
          </button>
        </div>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={he.portalSectionMore}>
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="סגירה"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-border bg-bg p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg">
            <p className="mb-3 text-base font-semibold text-fg">{he.portalSectionMore}</p>
            <ul className="flex flex-col gap-2">
              {MORE_NAV.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="flex min-h-12 items-center rounded-[var(--radius-control)] border border-border px-3 text-base text-fg"
                    onClick={() => setMoreOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
