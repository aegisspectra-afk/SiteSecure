import {
  ApiClientError,
  type DocumentOut,
  type EquipmentOut,
  type JobOut,
} from "@site-secure/api-client";
import { planHasCapability } from "@site-secure/authz";
import { Button, ErrorState, Status } from "@site-secure/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Camera,
  ChevronLeft,
  FolderOpen,
  MapPin,
  MoreHorizontal,
  Phone,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { he } from "../../i18n/he";
import { can } from "../../lib/can";
import { mapsSearchUrl } from "../../lib/address";
import { isFiniteCoord } from "../../lib/geo";
import { planQuotaNotice, type PlanQuotaNotice } from "../../lib/plan-quota";
import { useAutoArriveOnSite } from "../../lib/use-auto-arrive";
import { useOnlineStatus } from "../../lib/use-online-status";
import { useSession } from "../../lib/session";
import { PlanQuotaAlert } from "../billing/PlanQuotaAlert";
import { FieldActionSheet } from "./FieldActionSheet";
import { JobAssignForm } from "../jobs/JobAssignForm";
import { formatScheduleHe } from "../../lib/job-schedule";
import { JobSignatureSection } from "../jobs/JobSignatureSection";
import { JobChecklist } from "../jobs/JobChecklist";
import { JobHandoverPanel } from "../jobs/JobHandoverPanel";
import {
  HandoverDeliveryForm,
  buildDeliveryPayload,
  deliverySignatureSatisfied,
  emptyDeliveryDraft,
  validateDeliveryDraft,
  type HandoverDeliveryDraft,
} from "../jobs/HandoverDeliveryForm";
import { uploadJobFile } from "../../lib/job-upload";
import { isValidIsraeliMobile } from "../../lib/quote-recipient-phone";
import {
  openSharePlaceholderTab,
  resolveWhatsAppOpen,
} from "../../lib/quote-whatsapp-share";

function jobStatusLabel(status: string): string {
  return he.jobStatuses[status as keyof typeof he.jobStatuses] ?? status;
}

function jobStatusTone(status: string): "success" | "warning" | "info" | "neutral" {
  if (status === "completed") return "success";
  if (status === "in_progress" || status === "en_route" || status === "arrived" || status === "blocked") {
    return "warning";
  }
  if (status === "scheduled") return "info";
  return "neutral";
}

function equipmentCategoryLabel(category: string): string {
  return he.equipmentCategories[category as keyof typeof he.equipmentCategories] ?? category;
}

const EQUIPMENT_CATEGORY_KEYS = Object.keys(he.equipmentCategories);

type EquipmentCatalogOption = {
  id: string;
  name: string;
  sku?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  kind?: string | null;
  category_key?: string | null;
  category_name?: string | null;
};

function categoryFromCatalogProduct(product: EquipmentCatalogOption): string {
  const candidates = [product.category_key, product.kind, product.category_name]
    .map((v) => (v || "").trim().toLowerCase())
    .filter(Boolean);
  for (const value of candidates) {
    if (EQUIPMENT_CATEGORY_KEYS.includes(value)) return value;
    if (value.includes("camera") || value.includes("cctv") || value.includes("מצלמ")) return "camera";
    if (value.includes("nvr")) return "nvr";
    if (value.includes("dvr")) return "dvr";
    if (value.includes("switch") || value.includes("מתג")) return "switch";
    if (value.includes("pir") || value.includes("גלאי")) return "pir";
    if (value.includes("panel") || value.includes("לוח")) return "panel";
    if (value.includes("reader") || value.includes("קורא")) return "reader";
    if (value.includes("lock") || value.includes("מנעול")) return "lock";
    if (value.includes("cable") || value.includes("כבל")) return "cable";
    if (value.includes("power") || value.includes("חשמל")) return "power";
    if (value.includes("sim")) return "sim";
  }
  return "other";
}

function formatTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("he-IL");
}

function formatSiteAddress(address: unknown): string {
  if (!address) return "";
  if (typeof address === "string") return address.trim();
  if (typeof address === "object" && address) {
    const row = address as Record<string, unknown>;
    return [row.line || row.street || row.formatted, row.city]
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

export function FieldJob({ jobId }: { jobId: string }) {
  const { session, api } = useSession();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const online = useOnlineStatus();
  const membership = session?.memberships[0];
  const workspaceId = membership?.workspace_id;
  const features = membership?.features ?? [];
  const roleKey = membership?.role_key;
  const canUpload = can(roleKey, "documents.upload", features);
  const canViewDocs = can(roleKey, "documents.view", features);
  const canSystems = can(roleKey, "systems.view", features);
  const canEditSystems = can(roleKey, "systems.edit", features);
  const canStart = can(roleKey, "jobs.start", features);
  const canComplete = can(roleKey, "jobs.complete", features);
  const canAssign = can(roleKey, "jobs.assign", features);
  const canChecklist = planHasCapability(membership?.plan_key, "jobs.checklist");


  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [quotaNotice, setQuotaNotice] = useState<PlanQuotaNotice | null>(null);
  const [completing, setCompleting] = useState(false);
  const [handoverUrl, setHandoverUrl] = useState<string | null>(null);
  const completeKeyRef = useRef<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [equipOpen, setEquipOpen] = useState(false);
  const [equipSource, setEquipSource] = useState<"catalog" | "manual">("catalog");
  const [equipCatalogQ, setEquipCatalogQ] = useState("");
  const [equipCatalogQDebounced, setEquipCatalogQDebounced] = useState("");
  const [equipProductId, setEquipProductId] = useState<string | null>(null);
  const [equipName, setEquipName] = useState("");
  const [equipCategory, setEquipCategory] = useState("camera");
  const [equipManufacturer, setEquipManufacturer] = useState("");
  const [equipModel, setEquipModel] = useState("");
  const [equipSerial, setEquipSerial] = useState("");
  const [equipLocation, setEquipLocation] = useState("");
  const [equipFormError, setEquipFormError] = useState<string | null>(null);
  const [deliveryDraft, setDeliveryDraft] = useState<HandoverDeliveryDraft>(() => emptyDeliveryDraft());
  const [recipientPad, setRecipientPad] = useState<string | null>(null);
  const [delivererPad, setDelivererPad] = useState<string | null>(null);

  const jobQuery = useQuery({
    queryKey: ["job", workspaceId, jobId],
    enabled: Boolean(workspaceId),
    queryFn: () => api.getJob(workspaceId!, jobId),
  });

  const membersQuery = useQuery({
    queryKey: ["members-assign", workspaceId],
    enabled: Boolean(workspaceId && canAssign),
    queryFn: () => api.listMembers(workspaceId!),
  });

  const checklistQuery = useQuery({
    queryKey: ["job-checklist", workspaceId, jobId],
    enabled: Boolean(workspaceId && canChecklist),
    queryFn: () => api.listJobChecklist(workspaceId!, jobId),
  });

  const siteId = jobQuery.data?.site_id ?? null;

  const siteQuery = useQuery({
    queryKey: ["job-site", workspaceId, siteId],
    enabled: Boolean(workspaceId && siteId),
    queryFn: () => api.getSite(workspaceId!, siteId!),
  });

  const jobStatus = jobQuery.data?.status;
  const siteNeedsGeocode =
    Boolean(workspaceId && siteId && jobStatus === "en_route") &&
    siteQuery.isSuccess &&
    !(isFiniteCoord(siteQuery.data?.latitude) && isFiniteCoord(siteQuery.data?.longitude));

  const geocodeQuery = useQuery({
    queryKey: ["job-site-geocode", workspaceId, siteId],
    enabled: siteNeedsGeocode,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const site = await api.geocodeSite(workspaceId!, siteId!);
      void queryClient.invalidateQueries({ queryKey: ["job-site", workspaceId, siteId] });
      return site;
    },
  });

  const customerQuery = useQuery({
    queryKey: ["job-customer", workspaceId, jobQuery.data?.customer_id],
    enabled: Boolean(workspaceId && jobQuery.data?.customer_id),
    queryFn: () => api.getCustomer(workspaceId!, jobQuery.data!.customer_id!),
  });

  const serviceQuery = useQuery({
    queryKey: ["job-service-call", workspaceId, jobQuery.data?.service_call_id],
    enabled: Boolean(workspaceId && jobQuery.data?.service_call_id),
    queryFn: () => api.getServiceCall(workspaceId!, jobQuery.data!.service_call_id!),
  });

  const equipmentQuery = useQuery({
    queryKey: ["job-equipment", workspaceId, siteId],
    enabled: Boolean(workspaceId && siteId && canSystems),
    queryFn: () => api.listEquipment(workspaceId!, siteId!),
  });

  useEffect(() => {
    const handle = window.setTimeout(() => setEquipCatalogQDebounced(equipCatalogQ.trim()), 250);
    return () => window.clearTimeout(handle);
  }, [equipCatalogQ]);

  const catalogEquipQuery = useQuery({
    queryKey: ["field-equip-catalog", workspaceId, equipCatalogQDebounced],
    enabled: Boolean(workspaceId && canEditSystems && equipOpen && equipSource === "catalog"),
    queryFn: () =>
      api.listEquipmentCatalogOptions(workspaceId!, {
        q: equipCatalogQDebounced || undefined,
        limit: 12,
      }),
  });

  const docsQuery = useQuery({
    queryKey: ["job-docs", workspaceId, jobId],
    enabled: Boolean(workspaceId && canViewDocs),
    queryFn: () => api.listDocuments(workspaceId!, { entity_type: "job", entity_id: jobId, limit: 50 }),
  });

  const invalidateJob = () => {
    setError(null);
    void queryClient.invalidateQueries({ queryKey: ["job", workspaceId, jobId] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard", workspaceId] });
    if (siteId) void queryClient.invalidateQueries({ queryKey: ["site", workspaceId, siteId] });
  };

  const enRoute = useMutation({
    mutationFn: () => api.enRouteJob(workspaceId!, jobId),
    onSuccess: invalidateJob,
    onError: (err) => setError(err instanceof ApiClientError ? err.message : he.jobLoadError),
  });
  const arrivedMut = useMutation({
    mutationFn: () => api.arrivedJob(workspaceId!, jobId),
    onSuccess: invalidateJob,
    onError: (err) => setError(err instanceof ApiClientError ? err.message : he.jobLoadError),
  });

  const siteLat = siteQuery.data?.latitude ?? geocodeQuery.data?.latitude ?? null;
  const siteLng = siteQuery.data?.longitude ?? geocodeQuery.data?.longitude ?? null;
  const autoArrive = useAutoArriveOnSite({
    enabled: Boolean(canStart && jobQuery.data?.status === "en_route" && online),
    siteLat,
    siteLng,
    online,
    onArrive: () => {
      if (!arrivedMut.isPending) arrivedMut.mutate();
    },
  });

  const start = useMutation({
    mutationFn: () => api.startJob(workspaceId!, jobId),
    onSuccess: invalidateJob,
    onError: (err) => setError(err instanceof ApiClientError ? err.message : he.jobLoadError),
  });

  const complete = useMutation({
    mutationFn: () => {
      if (!completeKeyRef.current) {
        completeKeyRef.current =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? `complete-${crypto.randomUUID()}`
            : `complete-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const delivererName = session?.profile?.full_name || undefined;
      const draftForSubmit: HandoverDeliveryDraft = {
        ...deliveryDraft,
        location: {
          ...deliveryDraft.location,
          address:
            deliveryDraft.location.address.trim() ||
            formatSiteAddress(siteQuery.data?.address) ||
            "",
        },
      };
      const deliveryError = validateDeliveryDraft(draftForSubmit, { recipientPad });
      if (deliveryError) {
        throw new ApiClientError(400, "VALIDATION_ERROR", deliveryError);
      }
      return api.completeJob(
        workspaceId!,
        jobId,
        {
          completion_notes: notes.trim() || undefined,
          delivery: buildDeliveryPayload(draftForSubmit, {
            recipientPad,
            delivererPad,
            delivererName,
          }),
        },
        { idempotencyKey: completeKeyRef.current },
      );
    },
    onSuccess: (result) => {
      setCompleting(false);
      setNotes("");
      setHandoverUrl(result.handover_url || null);
      completeKeyRef.current = null;
      setDeliveryDraft(emptyDeliveryDraft());
      setRecipientPad(null);
      setDelivererPad(null);
      invalidateJob();
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === "COMPLETION_BLOCKED") {
        const missing = Array.isArray(err.details?.missing) ? (err.details.missing as string[]) : [];
        setError(missing.length ? `${he.fieldCompleteBlocked}: ${missing.join(" · ")}` : err.message);
        return;
      }
      setError(err instanceof ApiClientError ? err.message : he.jobLoadError);
    },
  });

  // DEMO-4.3: one item update (done / N/A / notes / photo); errors show on the row.
  const patchItem = async (
    itemId: string,
    body: { completed?: boolean; not_applicable?: boolean; notes?: string | null; photo_document_id?: string | null },
  ) => {
    await api.patchJobChecklistItem(workspaceId!, jobId, itemId, body);
    await queryClient.invalidateQueries({ queryKey: ["job-checklist", workspaceId, jobId] });
  };
  const uploadItemPhoto = async (file: File) => {
    const documentId = await uploadJobFile(api, workspaceId!, jobId, file);
    void queryClient.invalidateQueries({ queryKey: ["job-docs", workspaceId, jobId] });
    return documentId;
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      await uploadJobFile(api, workspaceId!, jobId, file);
    },
    onSuccess: () => {
      setQuotaNotice(null);
      void queryClient.invalidateQueries({ queryKey: ["job-docs", workspaceId, jobId] });
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (err) => {
      const notice = planQuotaNotice(err, membership?.plan_key);
      setQuotaNotice(notice);
      setError(notice ? null : (err instanceof Error ? err.message : he.sitesError));
    },
  });

  function resetEquipForm(nextSource: "catalog" | "manual" = canEditSystems ? "catalog" : "manual") {
    setEquipSource(nextSource);
    setEquipCatalogQ("");
    setEquipCatalogQDebounced("");
    setEquipProductId(null);
    setEquipName("");
    setEquipManufacturer("");
    setEquipModel("");
    setEquipSerial("");
    setEquipLocation("");
    setEquipCategory("camera");
    setEquipFormError(null);
  }

  function applyCatalogProduct(product: EquipmentCatalogOption) {
    setEquipProductId(product.id);
    setEquipName(product.name);
    setEquipManufacturer((product.manufacturer || "").trim());
    setEquipModel((product.model || "").trim());
    setEquipCategory(categoryFromCatalogProduct(product));
    setEquipFormError(null);
  }

  const createEquipment = useMutation({
    mutationFn: () => {
      if (!siteId) throw new ApiClientError(400, "VALIDATION_ERROR", he.jobLoadError);
      if (equipSource === "catalog" && canEditSystems && !equipProductId) {
        throw new ApiClientError(400, "VALIDATION_ERROR", he.fieldEquipmentCatalogNeedPick);
      }
      const name = equipName.trim();
      if (!name) throw new ApiClientError(400, "VALIDATION_ERROR", he.fieldEquipmentNameRequired);
      return api.createEquipment(workspaceId!, {
        site_id: siteId,
        name,
        category: equipCategory,
        status: "installed",
        manufacturer: equipManufacturer.trim() || undefined,
        model: equipModel.trim() || undefined,
        serial: equipSerial.trim() || undefined,
        location_note: equipLocation.trim() || undefined,
        product_id: equipProductId || undefined,
        project_id: jobQuery.data?.project_id || undefined,
        installed_at: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      setEquipOpen(false);
      resetEquipForm();
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["job-equipment", workspaceId, siteId] });
    },
    onError: (err) => {
      const message = err instanceof ApiClientError ? err.message : he.sitesError;
      setEquipFormError(message);
      setError(message);
    },
  });

  if (!workspaceId) return <ErrorState title={he.jobLoadError} />;
  if (jobQuery.isError) {
    const msg = jobQuery.error instanceof ApiClientError ? jobQuery.error.message : he.jobLoadError;
    return <ErrorState title={msg} />;
  }
  if (jobQuery.isLoading || !jobQuery.data) return <p className="text-sm text-fg-muted">{he.loading}</p>;

  const job = jobQuery.data;
  const items = checklistQuery.data ?? [];
  const equipment = equipmentQuery.data?.items ?? [];
  const photos = docsQuery.data?.items ?? [];
  // DEMO-3.1: date and time window, e.g. "ה׳ 20.11 · 08:00–10:00".
  const scheduledWindow = formatScheduleHe(job.scheduled_for, job.scheduled_end);
  const assignee = job.assignees?.[0];
  // Presentation mirrors existing client gating (server remains authoritative).
  const canEnRoute = canStart && job.status === "scheduled";
  const canArrive = canStart && job.status === "en_route";
  const canStartJob = canStart && job.status === "arrived";
  const checklistItems = checklistQuery.data ?? [];
  const checklistReady = checklistItems.every((item) => {
    if (!item.required) return true;
    return Boolean(item.completed) || Boolean(item.not_applicable);
  });
  const photosReady = checklistItems.every((item) => {
    if (!item.photo_required || item.not_applicable) return true;
    if (!item.completed) return true;
    return Boolean(item.photo_document_id);
  });
  // Dual signing: delivery pad / physical print path satisfy the gate; legacy job signature still counts.
  const signatureReady =
    Boolean(job.customer_signature_document_id) ||
    deliverySignatureSatisfied(deliveryDraft, recipientPad);
  const completionReady = checklistReady && photosReady && signatureReady;
  const canCompleteJob = canComplete && job.status === "in_progress";
  const jobDone = job.status === "completed";
  const mapsHref = mapsSearchUrl(siteQuery.data?.address as Record<string, unknown> | null);
  const phone = customerQuery.data?.phone ?? null;
  const techMembers = (membersQuery.data ?? []).filter(
    (m) => m.status === "active" && (m.role_key === "technician" || m.role_key === "manager"),
  );

  let primaryAction: ReactNode = null;
  if (canEnRoute) {
    primaryAction = (
      <Button type="button" loading={enRoute.isPending} disabled={!online} onClick={() => enRoute.mutate()}>
        {he.startRoute}
      </Button>
    );
  } else if (canArrive) {
    primaryAction = (
      <Button type="button" loading={arrivedMut.isPending} disabled={!online} onClick={() => arrivedMut.mutate()}>
        {he.markArrived}
      </Button>
    );
  } else if (canStartJob) {
    primaryAction = (
      <Button type="button" loading={start.isPending} disabled={!online} onClick={() => start.mutate()}>
        {he.startJob}
      </Button>
    );
  } else if (canCompleteJob && !completing) {
    primaryAction = (
      <Button type="button" data-testid="job-complete-open" disabled={!online} onClick={() => setCompleting(true)}>
        {he.completeJob}
      </Button>
    );
  }

  const quickItems: { key: string; label: string; icon: ReactNode; href?: string; onClick?: () => void; external?: boolean }[] = [];
  if (mapsHref) {
    quickItems.push({
      key: "maps",
      label: he.navigateMaps,
      icon: <MapPin className="size-4" aria-hidden />,
      href: mapsHref,
      external: true,
    });
  }
  if (phone) {
    quickItems.push({
      key: "call",
      label: he.siteFieldCall,
      icon: <Phone className="size-4" aria-hidden />,
      href: `tel:${phone}`,
    });
  }
  if (siteId) {
    quickItems.push({
      key: "site",
      label: he.fieldOpenSite,
      icon: <FolderOpen className="size-4" aria-hidden />,
      href: `/app/sites/${siteId}`,
    });
  }
  if (canUpload && !jobDone) {
    quickItems.push({
      key: "photo",
      label: he.fieldAddPhoto,
      icon: <Camera className="size-4" aria-hidden />,
      onClick: () => fileRef.current?.click(),
    });
  }

  const moreLinks: { key: string; label: string; href?: string; onClick?: () => void }[] = [];
  if (job.project_id) {
    moreLinks.push({ key: "project", label: he.openProject, href: `/app/projects/${job.project_id}` });
  }
  if (siteId && !quickItems.some((q) => q.key === "site")) {
    moreLinks.push({ key: "site", label: he.fieldOpenSite, href: `/app/sites/${siteId}` });
  }
  if (mapsHref && !quickItems.some((q) => q.key === "maps")) {
    moreLinks.push({ key: "maps", label: he.navigateMaps, href: mapsHref });
  }
  if (phone && !quickItems.some((q) => q.key === "call")) {
    moreLinks.push({ key: "call", label: he.siteFieldCall, href: `tel:${phone}` });
  }

  const showMore = moreLinks.length > 0 || Boolean(canAssign && !jobDone);

  const quickPrimary = quickItems.slice(0, 3);

  return (
    <div className="field-job">
      <div className="field-job-nav">
        <Link to="/app/today" className="field-job-back">
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
          {he.navToday}
        </Link>
        {siteId ? (
          <Link to="/app/sites/$siteId" params={{ siteId }} className="text-sm text-fg-muted hover:text-fg">
            {he.sitesDetail}
          </Link>
        ) : null}
      </div>

      {!online ? (
        <div className="field-offline-banner" role="status">
          <p className="field-offline-title">{he.fieldOfflineTitle}</p>
          <p className="field-offline-detail">{he.fieldOfflineBody}</p>
        </div>
      ) : null}

      <div className="field-job-layout">
        <div className="field-job-main">
          <header className="field-job-object">
            <div className="field-job-object-top">
              <p className="public-mono text-[10px] tracking-[0.16em] text-fg-subtle">{he.fieldJobKicker}</p>
              <Status label={jobStatusLabel(job.status)} tone={jobStatusTone(job.status)} />
            </div>
            <p className="public-mono mt-2 text-xs text-fg-muted" dir="ltr">
              <bdi>{job.number}</bdi>
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-[-0.03em] text-fg sm:text-2xl">{job.title}</h1>
            <p className="mt-2 text-sm font-medium text-fg">{siteQuery.data?.name || he.fieldSiteUnknown}</p>
            {customerQuery.data?.display_name ? (
              <p className="mt-0.5 text-sm text-fg-muted">{customerQuery.data.display_name}</p>
            ) : null}
            <div className="field-job-object-meta">
              {scheduledWindow ? (
                <p className="text-sm text-fg" data-testid="job-schedule-window">
                  <bdi>{scheduledWindow}</bdi>
                </p>
              ) : (
                <p className="text-sm text-fg-muted">{he.fieldNoSchedule}</p>
              )}
              {job.priority ? (
                <Status
                  label={he.jobPriority[job.priority as keyof typeof he.jobPriority] ?? job.priority}
                  tone="neutral"
                />
              ) : null}
            </div>
            {job.service_call_id ? (
              <p className="mt-2 text-xs text-fg-muted">
                {he.serviceCallNumber}
                {serviceQuery.data?.number ? ` ${serviceQuery.data.number}` : ""}
                <span>{` · ${he.fieldJobNumber} ${job.number}`}</span>
              </p>
            ) : null}
          </header>

          <PlanQuotaAlert notice={quotaNotice} fallbackError={error} workspaceId={workspaceId} />

          {primaryAction && !completing ? (
            <div className="field-job-primary field-job-primary-cta" role="group" aria-label={he.fieldPrimaryAria}>
              {primaryAction}
              {canArrive ? (
                <p className="mt-2 text-center text-sm text-fg-muted" role="status">
                  {autoArrive.status === "watching" || autoArrive.status === "resolving"
                    ? autoArrive.distanceM != null
                      ? he.fieldAutoArriveNear(autoArrive.distanceM)
                      : he.fieldAutoArriveWatching
                    : autoArrive.status === "arrived"
                      ? he.fieldAutoArriveTriggered
                      : autoArrive.status === "denied"
                        ? he.fieldAutoArriveDenied
                        : autoArrive.status === "no_coords" || geocodeQuery.isError
                          ? he.fieldAutoArriveNoCoords
                          : geocodeQuery.isFetching
                            ? he.fieldAutoArriveWatching
                            : null}
                </p>
              ) : null}
            </div>
          ) : null}

          {(quickPrimary.length > 0 || showMore) && (
            <nav className="field-quick" aria-label={he.fieldQuickAria}>
              {quickPrimary.map((item) => {
                if (item.key === "site" && siteId) {
                  return (
                    <Link key={item.key} to="/app/sites/$siteId" params={{ siteId }} className="field-quick-tile">
                      {item.icon}
                      <span>{item.label}</span>
                    </Link>
                  );
                }
                if (item.href) {
                  return (
                    <a
                      key={item.key}
                      className="field-quick-tile"
                      href={item.href}
                      {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </a>
                  );
                }
                return (
                  <button key={item.key} type="button" className="field-quick-tile" onClick={item.onClick}>
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
              {showMore ? (
                <button type="button" className="field-quick-tile" onClick={() => setMoreOpen(true)}>
                  <MoreHorizontal className="size-4" aria-hidden />
                  <span>{he.fieldMore}</span>
                </button>
              ) : null}
            </nav>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf,.pdf"
            capture="environment"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
            }}
          />

          {canChecklist ? (
            <JobChecklist
              api={api}
              workspaceId={workspaceId!}
              items={items}
              locked={jobDone || !canStart}
              online={online}
              onPatch={patchItem}
              onUploadPhoto={uploadItemPhoto}
            />
          ) : null}

          <EquipmentSection
            items={equipment}
            loading={equipmentQuery.isLoading}
            canAdd={Boolean(canEditSystems && siteId && !jobDone)}
            online={online}
            adding={createEquipment.isPending}
            onAdd={() => {
              resetEquipForm(canEditSystems ? "catalog" : "manual");
              setEquipOpen(true);
            }}
          />

          <PhotosSection
            photos={photos}
            canUpload={Boolean(canUpload && !jobDone)}
            uploading={upload.isPending}
            online={online}
            onPick={() => fileRef.current?.click()}
          />

          <JobSignatureSection
            api={api}
            workspaceId={workspaceId!}
            job={job}
            canSign={canStart}
            online={online}
            onSigned={invalidateJob}
          />

          {jobDone ? (
            <section className="field-section">
              <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldCompleteKicker}</p>
              <p className="mt-2 text-sm text-fg">{he.fieldJobCompleted}</p>
              {job.completed_at ? (
                <p className="mt-1 text-xs text-fg-muted">{formatDate(job.completed_at)}</p>
              ) : null}
              {job.completion_notes ? (
                <p className="mt-3 whitespace-pre-wrap text-sm text-fg-muted">{job.completion_notes}</p>
              ) : null}
              <JobHandoverPanel
                workspaceId={workspaceId!}
                jobId={jobId}
                canManage={Boolean(canAssign)}
                initialUrl={handoverUrl || job.handover_url || null}
              />
              <JobWhatsAppShare
                customerName={customerQuery.data?.display_name || ""}
                phone={phone}
                pageUrl={
                  handoverUrl ||
                  job.handover_url ||
                  (typeof window !== "undefined" ? window.location.href : "")
                }
              />
            </section>
          ) : null}

          <JobMetaFoot job={job} />
        </div>

        <aside className="field-job-rail" aria-label={he.fieldWorkDetails}>
          <section className="field-rail-card">
            <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldAssignKicker}</p>
            <p className="mt-1 text-sm text-fg">
              {assignee?.display_name || assignee?.user_id || he.unassignedJob}
            </p>
            {assignee?.assigned_at ? (
              <p className="mt-1 text-xs text-fg-muted">
                {he.assignedAt} {formatTime(assignee.assigned_at) || formatDate(assignee.assigned_at)}
                {assignee.assigned_by_name ? ` · ${he.assignedBy} ${assignee.assigned_by_name}` : ""}
              </p>
            ) : null}
            {canAssign && !jobDone ? (
              <JobAssignForm
                key={`rail-${job.scheduled_for ?? ""}-${job.scheduled_end ?? ""}-${assignee?.user_id ?? ""}`}
                className="mt-3"
                api={api}
                workspaceId={workspaceId!}
                job={job}
                members={techMembers}
                hasAssignee={Boolean(assignee)}
                online={online}
                onDone={invalidateJob}
              />
            ) : null}
          </section>

          <section className="field-rail-card field-rail-card-desktop-only">
            <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldWhereKicker}</p>
            <p className="mt-1 text-sm font-medium text-fg">{siteQuery.data?.name || he.fieldSiteUnknown}</p>
            {customerQuery.data?.display_name ? (
              <p className="mt-0.5 text-sm text-fg-muted">{customerQuery.data.display_name}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {mapsHref ? (
                <a className="field-chip" href={mapsHref} target="_blank" rel="noreferrer">
                  <MapPin className="size-4" aria-hidden />
                  {he.navigateMaps}
                </a>
              ) : null}
              {phone ? (
                <a className="field-chip" href={`tel:${phone}`}>
                  <Phone className="size-4" aria-hidden />
                  {he.siteFieldCall}
                </a>
              ) : null}
            </div>
          </section>
        </aside>
      </div>

      <FieldActionSheet
        open={completing && canCompleteJob}
        onClose={() => setCompleting(false)}
        title={he.completeJob}
      >
        <div className="field-complete-sheet" data-testid="job-complete-sheet">
          <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldCompleteKicker}</p>
          <HandoverDeliveryForm
            value={{
              ...deliveryDraft,
              location: {
                ...deliveryDraft.location,
                address:
                  deliveryDraft.location.address || formatSiteAddress(siteQuery.data?.address),
              },
            }}
            onChange={setDeliveryDraft}
            onRecipientPad={setRecipientPad}
            onDelivererPad={setDelivererPad}
            defaultAddress={formatSiteAddress(siteQuery.data?.address)}
            delivererName={session?.profile?.full_name}
          />
          <label className="field-complete-label" htmlFor="completion-notes">
            {he.fieldCompletionNotes}
          </label>
          <textarea
            id="completion-notes"
            className="field-notes"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={he.fieldCompletionNotesHint}
          />
          {!completionReady ? (
            <p className="field-complete-blocker" role="alert">
              {!signatureReady
                ? he.fieldCompleteNeedSignature
                : !checklistReady
                  ? he.fieldCompleteNeedChecklist
                  : he.fieldCompleteNeedPhotos}
            </p>
          ) : null}
          <div className="field-complete-actions">
            <Button
              type="button"
              data-testid="job-complete-submit"
              loading={complete.isPending}
              disabled={!online || !completionReady || complete.isPending}
              onClick={() => complete.mutate()}
            >
              {he.fieldConfirmComplete}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setCompleting(false)}>
              {he.cancel}
            </Button>
          </div>
        </div>
      </FieldActionSheet>

      <FieldActionSheet
        open={equipOpen && Boolean(canEditSystems && siteId && !jobDone)}
        onClose={() => {
          if (!createEquipment.isPending) setEquipOpen(false);
        }}
        title={he.fieldEquipmentAddTitle}
      >
        <div className="field-complete-sheet" data-testid="field-equipment-sheet">
          <p className="text-sm text-fg-muted">{he.fieldEquipmentAddLead}</p>

          {canEditSystems ? (
            <fieldset className="flex flex-col gap-2" data-testid="field-equipment-source">
              <legend className="field-complete-label">{he.fieldEquipmentAdd}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  className={`min-h-12 rounded-md border px-3 py-2 text-start text-sm ${
                    equipSource === "catalog"
                      ? "border-action bg-action/10 text-fg"
                      : "border-border bg-surface text-fg-muted"
                  }`}
                  onClick={() => {
                    setEquipSource("catalog");
                    setEquipProductId(null);
                    setEquipFormError(null);
                  }}
                >
                  {he.fieldEquipmentFromCatalog}
                </button>
                <button
                  type="button"
                  className={`min-h-12 rounded-md border px-3 py-2 text-start text-sm ${
                    equipSource === "manual"
                      ? "border-action bg-action/10 text-fg"
                      : "border-border bg-surface text-fg-muted"
                  }`}
                  onClick={() => {
                    setEquipSource("manual");
                    setEquipProductId(null);
                    setEquipFormError(null);
                  }}
                >
                  {he.fieldEquipmentManual}
                </button>
              </div>
            </fieldset>
          ) : null}

          {equipSource === "catalog" && canEditSystems ? (
            <>
              <label className="field-complete-label" htmlFor="field-equip-catalog-q">
                {he.fieldEquipmentCatalogSearch}
              </label>
              <input
                id="field-equip-catalog-q"
                className="field-notes min-h-12"
                value={equipCatalogQ}
                onChange={(e) => setEquipCatalogQ(e.target.value)}
                placeholder={he.catalogSearch}
                autoComplete="off"
                data-autofocus
              />
              {catalogEquipQuery.isLoading ? (
                <p className="text-sm text-fg-muted">{he.loading}</p>
              ) : null}
              <ul className="field-row-list" data-testid="field-equipment-catalog-results">
                {(catalogEquipQuery.data?.items ?? []).map((product) => {
                  const selected = equipProductId === product.id;
                  return (
                    <li key={product.id}>
                      <button
                        type="button"
                        className={`field-info-row w-full text-start ${
                          selected ? "border-action bg-action/10" : ""
                        }`}
                        onClick={() => applyCatalogProduct(product)}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-fg">{product.name}</p>
                          <p className="mt-0.5 text-xs text-fg-muted">
                            {[product.sku, product.manufacturer, product.model, product.category_name]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        {selected ? (
                          <span className="shrink-0 text-xs text-action">{he.fieldEquipmentCatalogPick}</span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
                {!catalogEquipQuery.isLoading && !(catalogEquipQuery.data?.items?.length ?? 0) ? (
                  <li className="field-row-empty">{he.fieldEquipmentCatalogEmpty}</li>
                ) : null}
              </ul>
            </>
          ) : (
            <>
              <label className="field-complete-label" htmlFor="field-equip-name">
                {he.equipmentName}
              </label>
              <input
                id="field-equip-name"
                className="field-notes min-h-12"
                value={equipName}
                onChange={(e) => {
                  setEquipName(e.target.value);
                  setEquipProductId(null);
                }}
                autoComplete="off"
                data-autofocus={equipSource === "manual" ? true : undefined}
              />
              <label className="field-complete-label" htmlFor="field-equip-category">
                {he.equipmentCategory}
              </label>
              <select
                id="field-equip-category"
                className="field-notes min-h-12"
                value={equipCategory}
                onChange={(e) => setEquipCategory(e.target.value)}
              >
                {Object.entries(he.equipmentCategories).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <label className="field-complete-label" htmlFor="field-equip-maker">
                {he.fieldEquipmentManufacturer}
              </label>
              <input
                id="field-equip-maker"
                className="field-notes min-h-12"
                value={equipManufacturer}
                onChange={(e) => setEquipManufacturer(e.target.value)}
              />
              <label className="field-complete-label" htmlFor="field-equip-model">
                {he.fieldEquipmentModel}
              </label>
              <input
                id="field-equip-model"
                className="field-notes min-h-12"
                value={equipModel}
                onChange={(e) => setEquipModel(e.target.value)}
              />
            </>
          )}

          {equipSource === "catalog" && canEditSystems && equipProductId ? (
            <p className="text-xs text-fg-muted">
              {he.fieldEquipmentCatalogPick}: {equipName}
              {[equipManufacturer, equipModel].filter(Boolean).length
                ? ` · ${[equipManufacturer, equipModel].filter(Boolean).join(" ")}`
                : ""}
            </p>
          ) : null}

          <label className="field-complete-label" htmlFor="field-equip-serial">
            {he.equipmentSerial}
          </label>
          <input
            id="field-equip-serial"
            className="field-notes min-h-12"
            value={equipSerial}
            onChange={(e) => setEquipSerial(e.target.value)}
          />
          <label className="field-complete-label" htmlFor="field-equip-location">
            {he.equipmentLocation}
          </label>
          <input
            id="field-equip-location"
            className="field-notes min-h-12"
            value={equipLocation}
            onChange={(e) => setEquipLocation(e.target.value)}
            placeholder={he.equipmentLocationHint}
          />
          {equipFormError ? (
            <p className="field-complete-blocker" role="alert">
              {equipFormError}
            </p>
          ) : null}
          <div className="field-complete-actions">
            <Button
              type="button"
              data-testid="field-equipment-save"
              loading={createEquipment.isPending}
              disabled={
                !online ||
                createEquipment.isPending ||
                (equipSource === "catalog" && canEditSystems
                  ? !equipProductId
                  : !equipName.trim())
              }
              onClick={() => createEquipment.mutate()}
            >
              {he.fieldEquipmentSave}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={createEquipment.isPending}
              onClick={() => setEquipOpen(false)}
            >
              {he.cancel}
            </Button>
          </div>
        </div>
      </FieldActionSheet>

      <FieldActionSheet open={moreOpen} onClose={() => setMoreOpen(false)} title={he.fieldMoreTitle}>
        <ul className="field-sheet-list">
          {moreLinks.map((link) => (
            <li key={link.key}>
              {link.href ? (
                <a
                  className="field-sheet-row"
                  href={link.href}
                  data-autofocus={link.key === moreLinks[0]?.key ? true : undefined}
                  onClick={() => setMoreOpen(false)}
                  {...(link.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                >
                  {link.label}
                </a>
              ) : (
                <button type="button" className="field-sheet-row" onClick={link.onClick}>
                  {link.label}
                </button>
              )}
            </li>
          ))}
          {canAssign && !jobDone ? (
            <li className="field-sheet-assign">
              <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldAssignKicker}</p>
              <JobAssignForm
                key={`sheet-${job.scheduled_for ?? ""}-${job.scheduled_end ?? ""}-${assignee?.user_id ?? ""}`}
                className="mt-2"
                api={api}
                workspaceId={workspaceId!}
                job={job}
                members={techMembers}
                hasAssignee={Boolean(assignee)}
                online={online}
                onDone={() => {
                  invalidateJob();
                  setMoreOpen(false);
                }}
              />
            </li>
          ) : null}
        </ul>
      </FieldActionSheet>
    </div>
  );
}

function EquipmentSection({
  items,
  loading,
  canAdd,
  online,
  adding,
  onAdd,
}: {
  items: EquipmentOut[];
  loading: boolean;
  canAdd: boolean;
  online: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  return (
    <section className="field-section" aria-labelledby="field-equipment">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldEquipmentKicker}</p>
          <h2 id="field-equipment" className="mt-1 flex items-center gap-2 text-base font-semibold text-fg">
            <Wrench className="size-4 text-fg-muted" aria-hidden />
            {he.fieldEquipmentTitle}
          </h2>
        </div>
        {canAdd ? (
          <Button
            type="button"
            variant="secondary"
            loading={adding}
            disabled={!online}
            onClick={onAdd}
            data-testid="field-equipment-add"
            className="min-h-12"
          >
            {he.fieldEquipmentAdd}
          </Button>
        ) : null}
      </div>
      {loading ? <p className="mt-3 text-sm text-fg-muted">{he.loading}</p> : null}
      <ul className="field-row-list mt-2">
        {items.slice(0, 12).map((row) => (
          <li key={row.id} className="field-info-row">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-fg">{row.name}</p>
              <p className="mt-0.5 text-xs text-fg-muted">
                {[
                  equipmentCategoryLabel(row.category),
                  [row.manufacturer, row.model].filter(Boolean).join(" "),
                  row.location_note,
                  row.serial,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <Status label={he.equipmentStatuses[row.status as keyof typeof he.equipmentStatuses] ?? row.status} />
          </li>
        ))}
        {!loading && !items.length ? <li className="field-row-empty">{he.equipmentEmpty}</li> : null}
      </ul>
    </section>
  );
}

function PhotosSection({
  photos,
  canUpload,
  uploading,
  online,
  onPick,
}: {
  photos: DocumentOut[];
  canUpload: boolean;
  uploading: boolean;
  online: boolean;
  onPick: () => void;
}) {
  return (
    <section className="field-section" aria-labelledby="field-photos">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="public-mono text-[10px] tracking-[0.14em] text-fg-muted">{he.fieldEvidence}</p>
          <h2 id="field-photos" className="mt-1 text-base font-semibold text-fg">
            {he.fieldPhotosTitle}
          </h2>
        </div>
        {canUpload ? (
          <Button type="button" variant="secondary" loading={uploading} disabled={!online} onClick={onPick}>
            <Camera className="size-4" aria-hidden />
            {he.fieldAddPhoto}
          </Button>
        ) : null}
      </div>
      <ul className="field-row-list mt-2">
        {photos.slice(0, 8).map((doc) => (
          <li key={doc.id} className="field-info-row">
            <Camera className="size-4 shrink-0 text-fg-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-sm">{doc.original_filename || doc.id}</span>
            <span className="shrink-0 text-xs text-fg-muted">{formatDate(doc.created_at)}</span>
          </li>
        ))}
        {!photos.length ? <li className="field-row-empty">{he.fieldPhotosEmpty}</li> : null}
      </ul>
    </section>
  );
}

function JobWhatsAppShare({
  customerName,
  phone,
  pageUrl,
}: {
  customerName: string;
  phone: string | null;
  pageUrl: string;
}) {
  const mobileOk = isValidIsraeliMobile(phone);
  return (
    <div className="mt-3 flex flex-col gap-1">
      <Button
        type="button"
        variant="secondary"
        data-testid="job-whatsapp-share"
        disabled={!mobileOk || !pageUrl}
        title={!mobileOk ? he.jobWhatsAppDisabledHint : undefined}
        onClick={() => {
          if (!mobileOk || !pageUrl) return;
          const placeholder = openSharePlaceholderTab();
          resolveWhatsAppOpen(
            {
              customerName,
              publicUrl: pageUrl,
              phoneDigits: phone || "",
              message: he.jobWhatsAppMessage(customerName, pageUrl),
            },
            placeholder,
          );
        }}
      >
        {he.jobWhatsApp}
      </Button>
      {!mobileOk ? <p className="text-xs text-fg-muted">{he.jobWhatsAppDisabledHint}</p> : null}
    </div>
  );
}

function JobMetaFoot({ job }: { job: JobOut }) {
  if (!job.started_at && !job.completed_at) return null;
  return (
    <p className="text-xs text-fg-subtle" data-testid="job-meta-foot">
      {[
        job.started_at ? he.fieldStartedAt(formatTime(job.started_at) || formatDate(job.started_at) || "") : null,
        job.completed_at ? he.fieldDoneAt(formatTime(job.completed_at) || formatDate(job.completed_at) || "") : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}
