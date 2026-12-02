import { Link, Navigate, createFileRoute } from "@tanstack/react-router";
import type { PortalHome } from "@site-secure/api-client";
import type { ReactNode } from "react";
import { PortalShell } from "../../components/portal/PortalShell";
import { he } from "../../i18n/he";
import { usePortalContext } from "../../lib/use-portal-context";

export const Route = createFileRoute("/portal/")({
  component: PortalHomePage,
  head: () => ({
    meta: [{ name: "robots", content: "noindex,nofollow" }],
  }),
});

function PortalHomePage() {
  const ctx = usePortalContext();
  if (!ctx.authed) return <Navigate to="/portal/login" />;
  if (ctx.sessionQuery.isLoading || ctx.homeQuery.isLoading) {
    return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;
  }
  if (!ctx.sessionQuery.isLoading && ctx.grants.length === 0) {
    return <p className="p-6 text-base text-fg">{he.portalEmpty}</p>;
  }
  const home = ctx.home;
  if (!home || !ctx.accessId) return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;

  const name = home.profile?.display_name || home.customer_name || he.portalDefaultBrand;

  return (
    <PortalShell
      title={he.portalDashHello(name)}
      subtitle={he.portalDashSubtitle}
      brand={home.installer_brand || undefined}
      onSignOut={ctx.signOut}
    >
      {ctx.grants.length > 1 ? (
        <label className="text-base text-fg">
          {he.portalSwitchCustomer}
          <select
            className="mt-1 block min-h-12 w-full rounded-[var(--radius-control)] border border-border bg-bg px-3 py-2 text-base"
            value={ctx.accessId}
            onChange={(event) => ctx.setSelected(event.target.value)}
          >
            {ctx.grants.map((grant) => (
              <option key={grant.access_id} value={grant.access_id}>
                {grant.customer_name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <PortalDashboard home={home} />
    </PortalShell>
  );
}

function PortalDashboard({ home }: { home: PortalHome }) {
  const systems = home.systems ?? [];
  const pendingQuotes = home.quotes.filter((q) => q.status === "sent" || q.status === "viewed").length;
  const openService = home.service.filter((s) => {
    const st = (s.status || "").toLowerCase();
    return !["closed", "completed", "done", "cancelled", "resolved"].includes(st);
  }).length;

  return (
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-3">
        <StatCard label={he.portalDashPendingQuotes} value={pendingQuotes} to="/portal/quotes" />
        <StatCard label={he.portalDashOpenService} value={openService} to="/portal/service" />
        <StatCard label={he.portalDashSystems} value={systems.length} to="/portal/systems" />
        <StatCard label={he.portalDashDocuments} value={home.documents.length} to="/portal/documents" />
      </section>

      <Section title={he.portalSectionQuotes}>
        {pendingQuotes === 0 ? (
          <Empty text={he.portalEmptyQuotes} />
        ) : (
          <Link to="/portal/quotes" className="inline-flex min-h-12 items-center text-base text-action underline">
            {he.portalBuildQuotesAmount(pendingQuotes)} · {he.portalQuoteView}
          </Link>
        )}
      </Section>

      <Section title={he.portalSectionSystems}>
        {systems.length === 0 ? (
          <Empty text={he.portalEmptySystems} />
        ) : (
          <ul className="space-y-2 text-base text-fg">
            {systems.slice(0, 3).map((sys) => (
              <li key={sys.id}>{sys.name}</li>
            ))}
            <li>
              <Link to="/portal/systems" className="text-action underline">
                {he.portalSectionSystems}
              </Link>
            </li>
          </ul>
        )}
      </Section>

      <Section title={he.portalSectionService}>
        {home.service.length === 0 ? (
          <Empty text={he.portalEmptyService} />
        ) : (
          <Link to="/portal/service" className="inline-flex min-h-12 items-center text-base text-action underline">
            {he.portalServiceHistory}
          </Link>
        )}
      </Section>
    </div>
  );
}

function StatCard({ label, value, to }: { label: string; value: number; to: "/portal/quotes" | "/portal/service" | "/portal/systems" | "/portal/documents" }) {
  return (
    <Link
      to={to}
      className="rounded-[var(--radius-card)] border border-border bg-bg p-4 text-fg"
    >
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </Link>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-bg p-4">
      <h2 className="mb-2 text-base font-semibold text-fg">{title}</h2>
      <div className="space-y-1 text-base text-fg-muted">{children}</div>
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-base text-fg-muted">{text}</p>;
}
