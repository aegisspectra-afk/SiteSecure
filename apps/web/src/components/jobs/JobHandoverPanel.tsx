import { Button } from "@site-secure/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { he } from "../../i18n/he";
import { uploadJobFileWithChecksum } from "../../lib/job-upload";
import { useSession } from "../../lib/session";
import { ApiClientError } from "@site-secure/api-client";

type DeliveryView = {
  status?: string;
  status_label?: string;
  signing_mode?: string;
  signing_mode_label?: string;
  print?: { printed_at_display?: string | null; form_variant?: string | null } | null;
  physical_copies?: Array<{
    uploaded_at_display?: string | null;
    original_filename?: string | null;
    checksum?: string | null;
    authenticity_note_he?: string | null;
    document_id?: string | null;
  }>;
};

/** Office/field management for the public handover certificate link + dual signing. */
export function JobHandoverPanel({
  workspaceId,
  jobId,
  canManage,
  initialUrl,
}: {
  workspaceId: string;
  jobId: string;
  canManage: boolean;
  initialUrl?: string | null;
}) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [uploadNotes, setUploadNotes] = useState("");
  const [panelError, setPanelError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ["job-handover", workspaceId, jobId],
    queryFn: () => api.getJobHandover(workspaceId, jobId),
  });

  const remint = useMutation({
    mutationFn: () => api.createJobHandoverLink(workspaceId, jobId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["job-handover", workspaceId, jobId] });
      await queryClient.invalidateQueries({ queryKey: ["job", workspaceId, jobId] });
    },
  });

  const revoke = useMutation({
    mutationFn: () => api.revokeJobHandoverLink(workspaceId, jobId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["job-handover", workspaceId, jobId] });
      await queryClient.invalidateQueries({ queryKey: ["job", workspaceId, jobId] });
    },
  });

  const printPhysical = useMutation({
    mutationFn: async () => {
      setPanelError(null);
      const marked = await api.markJobHandoverPhysicalPrint(workspaceId, jobId);
      const blob = await api.downloadJobHandoverPdf(workspaceId, jobId, "physical");
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `handover-physical-${jobId}.pdf`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
      return marked;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["job-handover", workspaceId, jobId] });
    },
    onError: (err) => {
      setPanelError(err instanceof ApiClientError ? err.message : he.handoverPhysicalPrintError);
    },
  });

  const uploadSigned = useMutation({
    mutationFn: async (file: File) => {
      setPanelError(null);
      const uploaded = await uploadJobFileWithChecksum(api, workspaceId, jobId, file);
      return api.attachJobHandoverPhysicalSignedCopy(workspaceId, jobId, {
        document_id: uploaded.documentId,
        checksum: uploaded.checksum,
        original_filename: uploaded.originalFilename,
        mime_type: uploaded.mimeType,
        notes: uploadNotes.trim() || undefined,
      });
    },
    onSuccess: async () => {
      setUploadNotes("");
      if (fileRef.current) fileRef.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["job-handover", workspaceId, jobId] });
      await queryClient.invalidateQueries({ queryKey: ["job-docs", workspaceId, jobId] });
    },
    onError: (err) => {
      setPanelError(err instanceof ApiClientError ? err.message : he.handoverPhysicalUploadError);
    },
  });

  const data = query.data;
  const url = data?.handover_url || initialUrl || null;
  const issues = data?.issues ?? [];
  const ready = data?.ready_for_final ?? issues.length === 0;
  const delivery = (data?.delivery_public || data?.delivery || null) as DeliveryView | null;
  const deliveryLabel = delivery?.status_label || null;
  const signingMode = delivery?.signing_mode || "digital";
  const status = delivery?.status || "";
  const copies = delivery?.physical_copies || [];
  const canUploadPhysical =
    canManage &&
    (signingMode === "physical" ||
      status === "printed_for_physical" ||
      status === "awaiting_physical_signed_copy" ||
      status === "ready_for_handover");
  const physicallyDone = status === "physically_signed_uploaded" || status === "completed";

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="field-section" data-testid="job-handover-panel">
      <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.handoverManageTitle}</p>
      <p className={`mt-2 text-sm ${ready ? "text-fg" : "text-warning"}`}>
        {ready ? he.handoverManageReady : he.handoverManageIssues}
      </p>
      {deliveryLabel ? (
        <p className="mt-1 text-sm text-fg-muted">
          {he.handoverDeliveryOutcome}: {deliveryLabel}
        </p>
      ) : null}
      {delivery?.signing_mode_label ? (
        <p className="mt-1 text-sm text-fg-muted">
          {he.handoverSigningMode}: {delivery.signing_mode_label}
        </p>
      ) : null}
      {issues.length ? (
        <ul className="mt-2 list-disc pr-5 text-sm text-fg-muted">
          {issues.map((issue) => (
            <li key={issue.code}>{issue.message}</li>
          ))}
        </ul>
      ) : null}

      {url ? (
        <p className="mt-3 text-sm">
          <a className="text-action underline" href={url} target="_blank" rel="noreferrer">
            {he.handoverOpenCertificate}
          </a>
        </p>
      ) : (
        <p className="mt-3 text-sm text-fg-muted">{he.handoverLinkInactive}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {url ? (
          <Button type="button" variant="secondary" className="min-h-12" onClick={() => void copyLink()}>
            {copied ? he.handoverCopied : he.handoverCopyLink}
          </Button>
        ) : null}
        {canManage ? (
          <>
            <Button
              type="button"
              variant="secondary"
              className="min-h-12"
              loading={remint.isPending}
              disabled={remint.isPending || revoke.isPending}
              onClick={() => remint.mutate()}
            >
              {he.handoverRemintLink}
            </Button>
            {url ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12"
                loading={revoke.isPending}
                disabled={remint.isPending || revoke.isPending}
                onClick={() => revoke.mutate()}
              >
                {he.handoverRevokeLink}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>

      {canManage ? (
        <div className="mt-4 flex flex-col gap-3" data-testid="handover-physical-panel">
          <p className="text-sm font-medium text-fg">{he.handoverPhysicalTitle}</p>
          <p className="text-xs text-fg-muted">{he.handoverPhysicalLead}</p>
          <Button
            type="button"
            className="min-h-12"
            loading={printPhysical.isPending}
            disabled={printPhysical.isPending || uploadSigned.isPending}
            onClick={() => printPhysical.mutate()}
            data-testid="handover-print-physical"
          >
            {he.handoverPrintPhysical}
          </Button>
          {delivery?.print?.printed_at_display ? (
            <p className="text-xs text-fg-muted">
              {he.handoverPrintedAt}: {delivery.print.printed_at_display}
            </p>
          ) : null}

          {canUploadPhysical && !physicallyDone ? (
            <div className="flex flex-col gap-2">
              <label className="field-complete-label" htmlFor="handover-signed-copy">
                {he.handoverUploadSignedCopy}
              </label>
              <input
                ref={fileRef}
                id="handover-signed-copy"
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                className="field-notes min-h-12"
                disabled={uploadSigned.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadSigned.mutate(file);
                }}
              />
              <label className="field-complete-label" htmlFor="handover-upload-notes">
                {he.handoverUploadNotes}
              </label>
              <textarea
                id="handover-upload-notes"
                className="field-notes"
                rows={2}
                value={uploadNotes}
                onChange={(e) => setUploadNotes(e.target.value)}
              />
              <p className="text-xs text-fg-muted">{he.handoverUploadAuthenticityNote}</p>
            </div>
          ) : null}

          {copies.length > 0 ? (
            <ul className="flex flex-col gap-2 text-sm" data-testid="handover-physical-copies">
              {copies.map((copy, index) => (
                <li key={`${copy.document_id || index}-${copy.checksum || index}`} className="rounded-md border border-border p-3">
                  <p className="font-medium text-fg">{copy.original_filename || he.handoverSignedCopyFallback}</p>
                  {copy.uploaded_at_display ? (
                    <p className="text-xs text-fg-muted">
                      {he.handoverUploadedAt}: {copy.uploaded_at_display}
                    </p>
                  ) : null}
                  {copy.checksum ? (
                    <p className="ltr-meta break-all text-xs text-fg-muted" dir="ltr">
                      SHA-256: {copy.checksum}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs text-fg-muted">
                    {copy.authenticity_note_he || he.handoverUploadAuthenticityNote}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {panelError ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {panelError}
        </p>
      ) : null}
    </section>
  );
}
