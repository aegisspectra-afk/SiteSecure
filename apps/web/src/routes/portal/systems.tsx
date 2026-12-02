import { Navigate, createFileRoute } from "@tanstack/react-router";
import { PortalShell } from "../../components/portal/PortalShell";
import { he } from "../../i18n/he";
import { portalSystemTypeLabel } from "../../lib/portal-labels";
import { usePortalContext } from "../../lib/use-portal-context";

export const Route = createFileRoute("/portal/systems")({
  component: PortalSystemsPage,
});

function PortalSystemsPage() {
  const ctx = usePortalContext();
  if (!ctx.authed) return <Navigate to="/portal/login" />;
  const home = ctx.home;
  if (!home) return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;

  const systems = home.systems ?? [];
  const siteName = (siteId?: string | null) => home.sites.find((s) => s.id === siteId)?.name || "";

  return (
    <PortalShell title={he.portalSectionSystems} brand={home.installer_brand} onSignOut={ctx.signOut}>
      {systems.length === 0 ? <p className="text-base text-fg-muted">{he.portalEmptySystems}</p> : null}
      <ul className="space-y-3">
        {systems.map((sys) => {
          const linked = home.equipment.filter((e) => e.system_id === sys.id);
          const warranties = home.warranties.filter((w) => w.site_id === sys.site_id);
          return (
            <li key={sys.id} className="rounded-[var(--radius-card)] border border-border p-4 text-base text-fg">
              <p className="font-semibold">{sys.name}</p>
              <p className="mt-1 text-fg-muted">{portalSystemTypeLabel(sys.type)}</p>
              {siteName(sys.site_id) ? <p className="text-fg-muted">{siteName(sys.site_id)}</p> : null}
              {(sys.manufacturer || sys.model) && (
                <p className="text-fg-muted">
                  {[sys.manufacturer, sys.model].filter(Boolean).join(" · ")}
                </p>
              )}
              {linked.length > 0 ? (
                <ul className="mt-3 space-y-1 border-t border-border pt-3 text-fg-muted">
                  {linked.map((eq) => (
                    <li key={eq.id}>
                      {eq.name}
                      {eq.installed_at ? ` · ${eq.installed_at}` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
              {warranties.length > 0 ? (
                <p className="mt-2 text-[13px] text-fg-muted">
                  {he.portalSectionWarranties}: {warranties.map((w) => w.number || w.type).join(", ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </PortalShell>
  );
}
