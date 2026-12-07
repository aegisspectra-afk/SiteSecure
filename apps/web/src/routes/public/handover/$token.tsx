import { Button, ErrorState, LoadingBlock } from "@site-secure/ui";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { HandoverDocument } from "../../../components/public/HandoverDocument";
import { he } from "../../../i18n/he";
import { downloadAndOpenPdf } from "../../../lib/download-blob";
import { useSession } from "../../../lib/session";

export const Route = createFileRoute("/public/handover/$token")({
  component: PublicHandoverPage,
});

function PublicHandoverPage() {
  const { token } = Route.useParams();
  const { api } = useSession();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["public-handover", token],
    queryFn: () => api.getPublicHandover(token),
    staleTime: 30_000,
  });

  async function onPdf() {
    setPdfBusy(true);
    setPdfError(null);
    try {
      const { blob, filename } = await api.downloadPublicHandoverPdf(token);
      downloadAndOpenPdf(blob, filename);
    } catch {
      setPdfError(he.quotePdfFailed);
    } finally {
      setPdfBusy(false);
    }
  }

  if (query.isLoading) return <LoadingBlock />;
  if (query.isError || !query.data) {
    return (
      <div className="handover-page public-root" dir="rtl">
        <div className="handover-page-frame">
          <ErrorState title={he.quotePublicError} />
        </div>
      </div>
    );
  }

  const doc = query.data;
  return (
    <div className="handover-page public-root" dir="rtl" data-testid="public-handover-page">
      <div className="handover-page-frame">
        <div className="handover-toolbar no-print">
          <Button
            variant="secondary"
            loading={pdfBusy}
            onClick={() => void onPdf()}
            className="min-h-12"
          >
            {he.handoverDownloadPdf}
          </Button>
        </div>
        {pdfError ? <p className="no-print text-sm text-danger">{pdfError}</p> : null}
        <HandoverDocument
          data={{
            company: doc.company,
            number: doc.number,
            title: doc.title,
            kind: doc.kind,
            status_label: doc.status_label,
            customer_name: doc.customer?.display_name,
            customer_phone: doc.customer?.phone,
            customer_email: doc.customer?.email,
            site_name: doc.site?.name,
            site_address: doc.site?.address,
            project_name: doc.project?.name,
            project_number: doc.project?.number,
            technician_name: doc.technician_name,
            team: doc.team,
            started_at_display: doc.started_at_display,
            completed_at: doc.completed_at,
            completed_at_display: doc.completed_at_display,
            issued_at_display: doc.issued_at_display,
            warranty_label: doc.warranty_label,
            warranty: doc.warranty,
            equipment: (doc.equipment || [])
              .filter((row) => row.name)
              .map((row) => ({
                name: row.name || "ציוד",
                category: row.category,
                manufacturer: row.manufacturer,
                model: row.model,
                serial: row.serial,
                asset_code: row.asset_code,
                location_note: row.location_note,
                qty: row.qty,
              })),
            checklist: (doc.checklist || [])
              .filter((item) => item.label)
              .map((item) => ({
                label: item.label || "",
                status: item.status,
                done: item.done,
                not_applicable: item.not_applicable,
              })),
            customer_notes: doc.customer_notes,
            signer_name: doc.signer_name,
            signed_at_display: doc.signed_at_display,
            technician_signed_name: doc.technician_signed_name,
            technician_signed_at_display: doc.technician_signed_at_display,
            delivery: doc.delivery,
            legal: doc.legal,
          }}
        />
      </div>
    </div>
  );
}
