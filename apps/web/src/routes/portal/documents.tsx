import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PortalShell } from "../../components/portal/PortalShell";
import { he } from "../../i18n/he";
import { usePortalContext } from "../../lib/use-portal-context";

export const Route = createFileRoute("/portal/documents")({
  component: PortalDocumentsPage,
});

function PortalDocumentsPage() {
  const ctx = usePortalContext();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!ctx.authed) return <Navigate to="/portal/login" />;
  const home = ctx.home;
  if (!home || !ctx.accessId) return <p className="p-6 text-base text-fg-muted">{he.loading}</p>;

  async function openDoc(docId: string) {
    if (!ctx.accessId) return;
    setBusyId(docId);
    setError(null);
    try {
      const result = await ctx.api.getPortalDocumentUrl(ctx.accessId, docId);
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      setError(he.portalQuoteOpenFailed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalShell title={he.portalSectionDocuments} brand={home.installer_brand} onSignOut={ctx.signOut}>
      {home.documents.length === 0 ? <p className="text-base text-fg-muted">{he.portalEmptyDocuments}</p> : null}
      {error ? <p className="text-base text-danger">{error}</p> : null}
      <ul className="space-y-3">
        {home.documents.map((doc) => (
          <li key={doc.id} className="rounded-[var(--radius-card)] border border-border p-4">
            <p className="text-base font-medium text-fg">{doc.filename || he.portalOpenDocument}</p>
            <button
              type="button"
              className="mt-2 inline-flex min-h-12 items-center rounded-[var(--radius-control)] border border-border px-3 text-base text-action"
              disabled={busyId === doc.id}
              onClick={() => void openDoc(doc.id)}
            >
              {he.portalOpenDocument}
            </button>
          </li>
        ))}
      </ul>
    </PortalShell>
  );
}
