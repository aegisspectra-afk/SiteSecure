import { Navigate, createFileRoute } from "@tanstack/react-router";
import { PortalShell } from "../../components/portal/PortalShell";
import { he } from "../../i18n/he";
import { usePortalContext } from "../../lib/use-portal-context";

export const Route = createFileRoute("/portal/profile")({
  component: PortalProfilePage,
});

function PortalProfilePage() {
  const ctx = usePortalContext();
  if (!ctx.authed) return <Navigate to="/portal/login" />;
  const home = ctx.home;
  if (!home) return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;

  const profile = home.profile;
  if (!profile) {
    return (
      <PortalShell title={he.portalSectionProfile} brand={home.installer_brand} onSignOut={ctx.signOut}>
        <p className="text-base text-fg-muted">{he.portalEmptyProfile}</p>
      </PortalShell>
    );
  }

  return (
    <PortalShell title={he.portalSectionProfile} brand={home.installer_brand} onSignOut={ctx.signOut}>
      <dl className="space-y-4 rounded-[var(--radius-card)] border border-border p-4 text-base text-fg">
        <div>
          <dt className="text-[13px] text-fg-muted">שם</dt>
          <dd className="mt-1 font-medium">{profile.display_name || home.customer_name || "—"}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-fg-muted">{he.portalOtpPhone}</dt>
          <dd className="mt-1" dir="ltr">
            {profile.phone || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[13px] text-fg-muted">אימייל</dt>
          <dd className="mt-1 break-all" dir="ltr">
            {profile.email || "—"}
          </dd>
        </div>
      </dl>
      <p className="text-base text-fg-muted">{he.portalProfileReadonlyHint}</p>
    </PortalShell>
  );
}
