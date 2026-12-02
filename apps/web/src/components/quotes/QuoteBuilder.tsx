import { Button, Input, Select, Textarea } from "@site-secure/ui";
import { ApiClientError, type QuoteGap, type QuoteOut } from "@site-secure/api-client";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { he } from "../../i18n/he";
import { trackActivationMilestone } from "../../lib/marketing-analytics";
import { planQuotaNotice, type PlanQuotaNotice } from "../../lib/plan-quota";
import { PlanQuotaAlert } from "../billing/PlanQuotaAlert";
import { can, roleDefaultScope } from "../../lib/can";
import {
  draftHasContent,
  goToQuoteField,
  headerFromQuote,
  headerPatch,
  headersEqual,
  quotePrimaryCtaKind,
  type QuoteHeaderDraft,
} from "../../lib/quote-builder";
import { MoreHorizontal } from "lucide-react";
import {
  canSendWithGaps,
  completenessScore,
  filterEmptyQuoteMarginGaps,
  mergeQuoteGaps,
  neighborSortOrders,
  quoteScopeBreakdown,
  softQuoteAdvisories,
} from "../../lib/quote-cpq";
import { resolveSystemSectionName } from "../../lib/system-section";
import {
  CCTV_PLANNED_PACKAGE_PREFIX,
  engineeringRequirementForPlannedItem,
  isCctvPlannedQuoteItem,
  linesFingerprint,
  remainingLinesAfterPartial,
  type CctvBuildQuoteLine,
  type CctvPlannedQuoteLine,
  type PartialApplyRecovery,
} from "../../lib/cctv-recommend-projection";
import { CCTV_LABOR_PACKAGE_PREFIX, componentKeyFromPlannedPackage } from "../../lib/cctv-component-keys";
import { pickActiveCctvDesign } from "../../lib/cctv-design-persistence";
import { peekPublicCctvDraft } from "../../lib/public-cctv-draft";
import { formatMoney } from "../../lib/quotes";
import { downloadAndOpenPdf, downloadBlob, openPdfBlob } from "../../lib/download-blob";
import { planHasCapability } from "@site-secure/authz";
import { useSession } from "../../lib/session";
import { resolveQuoteContext } from "../../lib/workflow-context";
import { LeadRequirementsCard } from "./cpq/LeadRequirementsCard";
import { QuoteAuditStrip } from "./cpq/QuoteAuditStrip";
import { QuoteLinesPanel } from "./cpq/QuoteLinesPanel";
import { TemplateFastPath } from "./cpq/TemplateFastPath";
import { QuoteSummaryAside } from "./cpq/QuoteSummaryAside";
import { RevisionComparePanel } from "./cpq/RevisionComparePanel";
import { SystemBuilderDrawer } from "./cpq/SystemBuilderDrawer";
import { SystemPickerModal } from "./cpq/SystemPickerModal";
import { TemplateApplyModal } from "./cpq/TemplateApplyModal";
import { QuoteContextCard } from "./quote-creation/QuoteContextCard";
import { CustomerSelector } from "./quote-creation/CustomerSelector";
import { QuoteShareDialog } from "./QuoteShareDialog";
import { QuoteSentHonesty } from "./QuoteSentHonesty";
import { SendQuoteConfirm, type SendChannel } from "./SendQuoteConfirm";
import { QuoteAlternativesBar } from "./cpq/QuoteAlternativesBar";
import { QuoteSiteTourPhotos } from "./cpq/QuoteSiteTourPhotos";
import { QuoteQuickAdd, type QuickAddActionId } from "./cpq/QuoteQuickAdd";
import { QuoteDocument } from "./document/QuoteDocument";
import { ProjectFromQuoteDialog } from "../workflow/ProjectFromQuoteDialog";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { addressLine } from "../modules/ModuleKit";
import { canWhatsAppRecipientPhone, resolveQuoteRecipientPhone } from "../../lib/quote-recipient-phone";
import {
  closeSharePlaceholder,
  openSharePlaceholderTab,
  resolveWhatsAppOpen,
} from "../../lib/quote-whatsapp-share";
import { liveQuoteToPublicDocument } from "../../lib/quote-live-document";
import { buildQuoteReadiness, buildUnifiedReadinessItems } from "../../lib/quote-readiness";
import { QuoteContextBar } from "./workspace/QuoteContextBar";
import { DisabledReason } from "./workspace/DisabledReason";
import { QuoteHeader } from "./workspace/QuoteHeader";
import { QuoteMobileSheet } from "./workspace/QuoteMobileSheet";
import { QuoteMobileActionsBar } from "./workspace/QuoteMobileActionsBar";
import { QuoteMobileAddMenu, type QuoteMobileAddAction } from "./workspace/QuoteMobileAddMenu";
import { QuoteLifecycleBanner } from "./workspace/QuoteLifecycleBanner";
import {
  quoteLifecycleShowsBanner,
  quoteLifecycleStatusLabel,
  resolveQuoteLifecyclePrimary,
} from "../../lib/quote-lifecycle";
import { QuoteSidebar } from "./workspace/QuoteSidebar";
import { QuoteSidebarPanel } from "./workspace/QuoteSidebarPanel";
import { UnifiedReadiness } from "./workspace/UnifiedReadiness";
import { QuoteStagePanel } from "./workspace/QuoteStagePanel";
import {
  adjacentQuoteWorkspaceStep,
  initialQuoteWorkspaceStep,
  quoteWorkspaceStepIndex,
  type QuoteWorkspaceStep,
  QUOTE_WORKSPACE_STEPS,
} from "./workspace/types";

const HISTORY_LIMIT = 40;

function catalogProductImageUrl(product: {
  attributes?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}): string | null {
  const bags = [product.attributes, product.metadata];
  for (const bag of bags) {
    if (!bag || typeof bag !== "object") continue;
    for (const key of ["image_url", "thumbnail_url", "photo_url", "imageUrl", "thumbnailUrl"] as const) {
      const value = bag[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return null;
}

type Props = {
  quote: QuoteOut;
  workspaceId: string;
  roleKey?: string;
  features: string[];
  workspaceName?: string;
  initialCustomerId?: string;
  initialSiteId?: string;
  initialLeadId?: string;
};

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : true,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

export function QuoteBuilder({
  quote,
  workspaceId,
  roleKey,
  features,
  workspaceName,
  initialCustomerId,
  initialSiteId,
  initialLeadId,
}: Props) {
  const { api, session } = useSession();
  const planKey = session?.memberships[0]?.plan_key ?? "free";
  const isDesktopLayout = useMinWidth(1024);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const startedUnsaved = useRef(!quote.id);
  const routed = useRef(Boolean(quote.id));
  const [live, setLive] = useState(quote);
  const liveRef = useRef(live);
  liveRef.current = live;
  const canCreate = can(roleKey, "quotes.create", features);
  const canEdit =
    live.status === "draft" && (live.id ? can(roleKey, "quotes.edit", features) : canCreate);
  const canSend = can(roleKey, "quotes.send", features);
  const canDelete = can(roleKey, "quotes.delete", features);
  const canViewCost = can(roleKey, "quotes.view_cost", features);
  const canOverridePrice = can(roleKey, "quotes.override_price", features);
  const canCrm = can(roleKey, "crm.view", features);
  // Owned-scope roles (sales) cannot open CRM records (customers carry no owner); the quote
  // response carries a read-only customer summary instead, so no 403 request is made.
  const canOpenCustomerRecord = canCrm && roleDefaultScope(roleKey) !== "owned";
  const canCrmCreate = can(roleKey, "crm.create", features);
  const canLeads = can(roleKey, "leads.view", features);
  const canSites = can(roleKey, "sites.view", features);
  const canSitesCreate = can(roleKey, "sites.create", features);
  const canCatalog = can(roleKey, "catalog.view", features);
  const canCreateProject = can(roleKey, "projects.create", features);
  const canViewProjects = can(roleKey, "projects.view", features);

  const [draft, setDraft] = useState<QuoteHeaderDraft>(() => headerFromQuote(quote));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [history, setHistory] = useState<QuoteHeaderDraft[]>([headerFromQuote(quote)]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error" | "local">(
    quote.id ? "saved" : "local",
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [quotaNotice, setQuotaNotice] = useState<PlanQuotaNotice | null>(null);
  const [gaps, setGaps] = useState<QuoteGap[]>(quote.validation?.gaps ?? []);
  const [publicUrl, setPublicUrl] = useState(quote.public_url ?? "");
  const [justSent, setJustSent] = useState(false);
  const [shareOutcome, setShareOutcome] = useState<null | {
    linkCreated: boolean;
    whatsappOpened?: boolean;
    pdfDownloaded?: boolean;
    popupBlocked?: boolean;
  }>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [projectDialog, setProjectDialog] = useState(false);
  const [projectSitePick, setProjectSitePick] = useState("");
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectToast, setProjectToast] = useState(false);
  const [catalogQ, setCatalogQ] = useState("");
  const [customerLabel, setCustomerLabel] = useState(quote.customer_name ?? "");
  const [newCustomer, setNewCustomer] = useState({ display_name: "", email: "", phone: "" });
  const [newSite, setNewSite] = useState({ name: "", address: "" });
  const [templatesReady, setTemplatesReady] = useState(
    Boolean(quote.template_id) || (Boolean(quote.customer_id) && !(quote.items?.length ?? 0)),
  );
  const [fastPathTemplateId, setFastPathTemplateId] = useState("");
  const [systemBuilderOpen, setSystemBuilderOpen] = useState(false);
  const [systemBuilderFocusKey, setSystemBuilderFocusKey] = useState<string | null>(null);
  // D3: after marketing calculator → register, open CCTV wizard with saved input.
  useEffect(() => {
    if (live.status !== "draft") return;
    if (!peekPublicCctvDraft()) return;
    setSystemBuilderOpen(true);
  }, [live.status]);
  const [systemPickerOpen, setSystemPickerOpen] = useState(false);
  const [templateApplyOpen, setTemplateApplyOpen] = useState(false);
  const [applyingSystemId, setApplyingSystemId] = useState<string | null>(null);
  const [applyingTemplatePickId, setApplyingTemplatePickId] = useState<string | null>(null);
  const [buildSystemApplying, setBuildSystemApplying] = useState(false);
  const [buildSystemApplyError, setBuildSystemApplyError] = useState<string | null>(null);
  const [buildSystemRecovery, setBuildSystemRecovery] = useState<PartialApplyRecovery | null>(null);
  const [buildSystemLastFingerprint, setBuildSystemLastFingerprint] = useState<string | null>(null);
  const buildSystemApplyLock = useRef(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [projectDetailsOpen, setProjectDetailsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [reviseConfirmOpen, setReviseConfirmOpen] = useState(false);
  const [morePlacement, setMorePlacement] = useState<"down" | "up">("down");
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [revokedToast, setRevokedToast] = useState(false);
  const [busyAction, setBusyAction] = useState<null | "pdf" | "share" | "whatsapp" | "print">(null);
  const [whatsappPrompt, setWhatsappPrompt] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [replacingCustomer, setReplacingCustomer] = useState(false);
  /** Mobile/desktop progressive disclosure for customer pick — presentation only. */
  const [customerEntryMode, setCustomerEntryMode] = useState<"choose" | "search" | "create">(() =>
    quote.customer_id ? "choose" : "choose",
  );
  const [workspaceTab, setWorkspaceTab] = useState<"quote" | "profit" | "checks" | "history">("quote");
  const [activeStep, setActiveStep] = useState<QuoteWorkspaceStep>(() =>
    // Only customer + site that arrive in the URL skip step 1; an existing quote keeps its
    // usual entry (step 1 still offers "start from template" for an empty scoped quote).
    initialQuoteWorkspaceStep(quote.items?.length ?? 0, {
      customerId: initialCustomerId,
      siteId: initialSiteId,
    }),
  );
  const [detailsExpanded, setDetailsExpanded] = useState(() => !quote.customer_id);
  /** Mobile-only accordion; desktop always shows context body via CSS. Default closed for compact mobile. */
  const [contextAccordionOpen, setContextAccordionOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAddOpen, setMobileAddOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const [readinessHighlight, setReadinessHighlight] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [livePreviewOpen, setLivePreviewOpen] = useState(false);
  const [quickCatalogQ, setQuickCatalogQ] = useState("");
  const [quickCatalogKind, setQuickCatalogKind] = useState<string | null>(null);
  const [activeAlternativeId, setActiveAlternativeId] = useState<string | null>(null);
  const activeAlternativeIdRef = useRef<string | null>(null);
  activeAlternativeIdRef.current = activeAlternativeId;
  const [savedAt, setSavedAt] = useState<number | null>(() => {
    if (!quote.id) return null;
    const at = quote.updated_at ? Date.parse(quote.updated_at) : Number.NaN;
    return Number.isFinite(at) ? at : null;
  });
  const [siteMismatchPending, setSiteMismatchPending] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const actionLock = useRef(false);
  const skipHistory = useRef(false);
  const createGate = useRef<Promise<QuoteOut> | null>(null);
  /** Line ids removed optimistically — suppress applyRow/patch from resurrecting them. */
  const pendingDeletedItemIds = useRef(new Set<string>());
  const debouncedCatalogQ = useDebouncedValue(catalogQ, 350);

  useEffect(() => {
    if (!quote.id) return;
    if (
      quote.id === liveRef.current.id &&
      quote.status === liveRef.current.status &&
      quote.version === liveRef.current.version
    ) {
      return;
    }
    setLive(quote);
    liveRef.current = quote;
    const next = headerFromQuote(quote);
    setDraft(next);
    setHistory([next]);
    setHistoryIndex(0);
    setGaps(quote.validation?.gaps ?? []);
    if (quote.public_url) setPublicUrl(quote.public_url);
    if (quote.customer_name) setCustomerLabel(quote.customer_name);
    if (quote.template_id) setTemplatesReady(true);
  }, [quote]);

  function touchQuoteList() {
    void queryClient.invalidateQueries({ queryKey: ["quotes", workspaceId] });
  }

  const touchQuoteListTimer = useRef<number | null>(null);
  function scheduleTouchQuoteList() {
    if (touchQuoteListTimer.current != null) window.clearTimeout(touchQuoteListTimer.current);
    touchQuoteListTimer.current = window.setTimeout(() => {
      touchQuoteListTimer.current = null;
      touchQuoteList();
    }, 1200);
  }

  function applyRow(row: QuoteOut, opts?: { syncList?: boolean }) {
    const customerChanged = row.customer_id !== liveRef.current.customer_id;
    const siteChanged = row.site_id !== liveRef.current.site_id;
    const deleted = pendingDeletedItemIds.current;
    const items =
      deleted.size > 0
        ? (row.items ?? []).filter((item) => !deleted.has(item.id))
        : row.items;
    const merged: QuoteOut = {
      ...row,
      ...(items !== row.items ? { items } : {}),
      customer_name: customerChanged
        ? row.customer_name
        : (row.customer_name ?? liveRef.current.customer_name),
      site_name: siteChanged ? row.site_name : (row.site_name ?? liveRef.current.site_name),
    };
    liveRef.current = merged;
    setLive(merged);
    setGaps(merged.validation?.gaps ?? []);
    if (merged.public_url) setPublicUrl(merged.public_url);
    if (customerChanged) {
      setCustomerLabel(merged.customer_name ?? "");
    } else if (merged.customer_name) {
      setCustomerLabel(merged.customer_name);
    }
    queryClient.setQueryData(["quote", workspaceId, merged.id], merged);
    if (opts?.syncList) touchQuoteList();
    else scheduleTouchQuoteList();
  }

  async function createOnce(): Promise<QuoteOut> {
    if (liveRef.current.id) return liveRef.current;
    if (!createGate.current) {
      createGate.current = api
        .createQuote(workspaceId, headerPatch(draftRef.current))
        .then((row) => {
          trackActivationMilestone(workspaceId, "first_quote_created", { source: "quote_builder" });
          applyRow(row);
          return row;
        })
        .finally(() => {
          createGate.current = null;
        });
    }
    return createGate.current;
  }

  /**
   * /app/quotes/new -> /app/quotes/$id once the draft exists. Navigating remounts the
   * builder, so while the system designer is open the move waits until it closes
   * (otherwise the CCTV window closed right after its first save on a new quote).
   */
  const deferRouteRef = useRef(false);
  const pendingRouteRef = useRef<string | null>(null);
  function commitRoute(id: string) {
    if (!startedUnsaved.current || routed.current || !id) return;
    if (deferRouteRef.current) {
      pendingRouteRef.current = id;
      return;
    }
    routed.current = true;
    void navigate({ to: "/app/quotes/$quoteId", params: { quoteId: id }, replace: true });
  }
  function releaseDeferredRoute() {
    deferRouteRef.current = false;
    const pending = pendingRouteRef.current ?? liveRef.current.id;
    pendingRouteRef.current = null;
    if (pending) commitRoute(pending);
  }

  async function persistHeader(opts?: { skipRoute?: boolean }): Promise<QuoteOut> {
    let current = liveRef.current;
    if (!current.id) {
      current = await createOnce();
    }
    const draftNow = draftRef.current;
    if (JSON.stringify(headerPatch(draftNow)) !== JSON.stringify(headerPatch(headerFromQuote(current)))) {
      current = await api.patchQuote(workspaceId, current.id, headerPatch(draftNow));
      applyRow(current);
    }
    if (!opts?.skipRoute) commitRoute(current.id);
    return current;
  }

  const catalogQuery = useQuery({
    queryKey: ["cpq-catalog", workspaceId, debouncedCatalogQ],
    enabled: canCatalog && debouncedCatalogQ.trim().length >= 1,
    queryFn: () => api.listCatalogProducts(workspaceId, { q: debouncedCatalogQ.trim(), limit: 20 }),
  });
  const debouncedQuickCatalogQ = useDebouncedValue(quickCatalogQ, 200);
  const quickCatalogQuery = useQuery({
    queryKey: ["cpq-catalog-quick", workspaceId, debouncedQuickCatalogQ, quickCatalogKind],
    enabled:
      canCatalog &&
      quickAddOpen &&
      (debouncedQuickCatalogQ.trim().length >= 1 || quickCatalogKind === "service"),
    queryFn: () =>
      api.listCatalogProducts(workspaceId, {
        q: debouncedQuickCatalogQ.trim() || undefined,
        kind: quickCatalogKind || undefined,
        limit: 12,
      }),
  });
  const quickRecentCatalogQuery = useQuery({
    queryKey: ["cpq-catalog-recent", workspaceId],
    enabled: canCatalog && quickAddOpen && debouncedQuickCatalogQ.trim().length < 1 && !quickCatalogKind,
    queryFn: () => api.listCatalogProducts(workspaceId, { sort: "recent", limit: 5 }),
    staleTime: 60_000,
  });
  const catalogProbeQuery = useQuery({
    queryKey: ["cpq-catalog-probe", workspaceId],
    enabled: canCatalog && quickAddOpen,
    // Probe a few rows: B7 may leave SS-SVC-MAINT-ANNUAL without a starter/user catalog.
    queryFn: () => api.listCatalogProducts(workspaceId, { limit: 5 }),
    staleTime: 60_000,
  });
  const catalogIsEmpty =
    canCatalog &&
    !catalogProbeQuery.isLoading &&
    !catalogProbeQuery.isFetching &&
    !(catalogProbeQuery.data?.items ?? []).some((p) => {
      if ((p.metadata || {}).starter_catalog === "v1") return true;
      // Platform quote-terms template SKU is not a user/starter catalog.
      if (p.sku === "SS-SVC-MAINT-ANNUAL") return false;
      return true;
    });
  const alternativesQuery = useQuery({
    queryKey: ["quote-alternatives", workspaceId, live.id],
    enabled: Boolean(workspaceId && live.id),
    queryFn: () => api.listQuoteAlternatives(workspaceId, live.id),
    staleTime: 15_000,
  });
  const alternatives = alternativesQuery.data?.items ?? [];
  useEffect(() => {
    if (!alternatives.length) {
      setActiveAlternativeId(null);
      return;
    }
    setActiveAlternativeId((prev) => {
      if (prev && alternatives.some((a) => a.id === prev)) return prev;
      const recommended = alternatives.find((a) => a.is_recommended);
      return recommended?.id ?? alternatives[0]?.id ?? null;
    });
  }, [alternatives]);
  const enableAlternatives = useMutation({
    mutationFn: () => api.enableQuoteAlternatives(workspaceId, live.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote-alternatives", workspaceId, live.id] });
      await queryClient.invalidateQueries({ queryKey: ["quote", workspaceId, live.id] });
    },
  });
  const markRecommendedAlternative = useMutation({
    mutationFn: (alternativeId: string) =>
      api.patchQuoteAlternative(workspaceId, live.id, alternativeId, { is_recommended: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote-alternatives", workspaceId, live.id] });
    },
  });
  const generateCctvAlternatives = useMutation({
    mutationFn: () => api.generateCctvAlternatives(workspaceId, live.id, { variant_axis: "resolution" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote-alternatives", workspaceId, live.id] });
      await queryClient.invalidateQueries({ queryKey: ["quote", workspaceId, live.id] });
    },
  });
  // Must be before itemsForActiveAlternative — TDZ if declared later (B3 e104c511).
  const items = live.items ?? [];
  const itemsForActiveAlternative = useMemo(() => {
    if (!activeAlternativeId || !alternatives.length) return items;
    return items.filter((item) => {
      const alt = (item as { alternative_id?: string | null }).alternative_id;
      if (alt == null || alt === "") return true; // shared narrative lines
      return String(alt) === String(activeAlternativeId);
    });
  }, [items, activeAlternativeId, alternatives.length]);
  const customerQuery = useQuery({
    queryKey: ["customer", workspaceId, draft.customer_id],
    enabled: canOpenCustomerRecord && Boolean(draft.customer_id),
    queryFn: () => api.getCustomer(workspaceId, draft.customer_id),
    staleTime: 60_000,
  });
  const customerContactsQuery = useQuery({
    queryKey: ["customer-contacts", workspaceId, draft.customer_id],
    enabled: canOpenCustomerRecord && Boolean(draft.customer_id),
    queryFn: () => api.listCustomerContacts(workspaceId, draft.customer_id),
    staleTime: 60_000,
  });
  const customerData =
    customerQuery.data ??
    (live.customer_summary && live.customer_summary.id === draft.customer_id ? live.customer_summary : undefined);
  const sitesQuery = useQuery({
    queryKey: ["cpq-sites", workspaceId, draft.customer_id || live.customer_id],
    enabled: canSites && Boolean(draft.customer_id || live.customer_id),
    queryFn: () =>
      api.listSites(workspaceId, { customer_id: draft.customer_id || live.customer_id || undefined, limit: 50 }),
  });
  const linkedProjectQuery = useQuery({
    queryKey: ["project-by-quote", workspaceId, live.id],
    enabled: Boolean(live.id) && live.status === "approved" && canViewProjects,
    queryFn: async () => {
      const page = await api.listProjects(workspaceId, { source_quote_id: live.id, limit: 1 });
      return page.items[0] ?? null;
    },
  });
  const templatesQuery = useQuery({
    queryKey: ["cpq-templates", workspaceId],
    enabled: canCatalog && (templatesReady || templateApplyOpen),
    queryFn: () => api.listQuoteTemplates(workspaceId),
    staleTime: 60_000,
  });
  const systemsQuery = useQuery({
    queryKey: ["cpq-systems", workspaceId],
    enabled: canEdit && systemPickerOpen,
    queryFn: () => api.listQuotePackages(workspaceId),
    staleTime: 60_000,
  });
  const leadsQuery = useQuery({
    queryKey: ["cpq-leads", workspaceId],
    enabled: canLeads,
    queryFn: () => api.listLeads(workspaceId, { limit: 100 }),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (customerData?.id === draft.customer_id && customerData.display_name) {
      setCustomerLabel(customerData.display_name);
    }
  }, [customerData, draft.customer_id]);

  const contextSeeded = useRef(false);
  useEffect(() => {
    if (quote.id || contextSeeded.current) return;
    if (!initialCustomerId && !initialSiteId && !initialLeadId) return;
    contextSeeded.current = true;
    const patch: Partial<QuoteHeaderDraft> = {};
    if (initialCustomerId) patch.customer_id = initialCustomerId;
    if (initialSiteId) patch.site_id = initialSiteId;
    if (initialLeadId) patch.lead_id = initialLeadId;
    skipHistory.current = true;
    setDraft((prev) => ({ ...prev, ...patch }));
    setHistory((prev) => [{ ...prev[0], ...patch }]);
    skipHistory.current = false;
  }, [initialCustomerId, initialSiteId, initialLeadId, quote.id]);

  function pushHistory(next: QuoteHeaderDraft) {
    if (skipHistory.current) return;
    setHistory((prev) => {
      const clipped = prev.slice(0, historyIndex + 1);
      const last = clipped[clipped.length - 1];
      if (last && headersEqual(last, next)) return clipped;
      const rows = [...clipped, next].slice(-HISTORY_LIMIT);
      setHistoryIndex(rows.length - 1);
      return rows;
    });
  }

  function updateDraft(patch: Partial<QuoteHeaderDraft>) {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      pushHistory(next);
      return next;
    });
  }

  const autoSiteApplied = useRef(false);
  useEffect(() => {
    if (!initialCustomerId || initialSiteId || autoSiteApplied.current) return;
    if (!sitesQuery.data) return;
    const sites = sitesQuery.data.items ?? [];
    const resolved = resolveQuoteContext({ customerId: initialCustomerId, sites });
    if (resolved.siteId && !draftRef.current.site_id) {
      autoSiteApplied.current = true;
      updateDraft({ site_id: resolved.siteId });
      return;
    }
    if (resolved.needsSiteSelection && !draftRef.current.site_id) {
      autoSiteApplied.current = true;
      goToQuoteField("site_id");
    }
  }, [initialCustomerId, initialSiteId, sitesQuery.data]);

  const skipRouteRef = useRef(false);
  const save = useMutation({
    mutationFn: () => persistHeader({ skipRoute: skipRouteRef.current }),
    onMutate: () => setSaveState("saving"),
    onSuccess: () => {
      setSaveState("saved");
      setSavedAt(Date.now());
      setQuotaNotice(null);
    },
    onError: (err) => {
      setSaveState("error");
      const notice = planQuotaNotice(err, planKey);
      setQuotaNotice(notice);
      setFormError(notice ? null : (err instanceof ApiClientError ? err.message : he.quoteSaveError));
    },
  });

  const saveRef = useRef(save);
  saveRef.current = save;

  const baseline = headerFromQuote(live);
  const dirty = !headersEqual(draft, baseline);

  useEffect(() => {
    if (!canEdit || !dirty) return;
    if (!live.id && !draftHasContent(draft)) return;
    const timer = window.setTimeout(() => {
      saveRef.current.mutate();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [draft, canEdit, dirty, live.id]);

  const addItem = useMutation({
    mutationFn: async (body: Parameters<typeof api.addQuoteItem>[2]) => {
      const current = await createOnce();
      const altId = body.alternative_id ?? activeAlternativeIdRef.current;
      const payload =
        altId && !(body.item_type === "note")
          ? { ...body, alternative_id: altId }
          : body;
      const row = await api.addQuoteItem(workspaceId, current.id, payload);
      applyRow(row);
      commitRoute(row.id);
      return row;
    },
    onMutate: (body) => {
      const prev = liveRef.current;
      // Skip optimistic rows until the quote exists — createOnce replace would wipe them.
      if (!prev.id) return { snapshot: prev };
      const tempId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const qty = Number(body.qty ?? 1) || 1;
      const unitPrice = Number(body.unit_price ?? 0) || 0;
      const altId = body.alternative_id ?? activeAlternativeIdRef.current;
      const optimistic = {
        id: tempId,
        quote_id: prev.id,
        product_id: body.product_id ?? null,
        description: body.description ?? "",
        sku: body.sku ?? "",
        qty,
        unit_price: unitPrice,
        discount: Number(body.discount ?? 0) || 0,
        discount_type: body.discount_type ?? "amount",
        line_net: qty * unitPrice,
        item_type: body.item_type ?? (body.product_id ? "catalog" : "free"),
        section_id: body.section_id ?? null,
        alternative_id: body.item_type === "note" ? null : altId ?? null,
        sort_order: ((prev.items?.length ?? 0) + 1) * 10,
      };
      const next = {
        ...prev,
        items: [...(prev.items ?? []), optimistic],
      };
      liveRef.current = next;
      setLive(next);
      return { tempId, snapshot: prev };
    },
    onError: (err, _body, ctx) => {
      if (ctx?.snapshot) {
        liveRef.current = ctx.snapshot;
        setLive(ctx.snapshot);
      }
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const patchItem = useMutation({
    mutationFn: async ({
      itemId,
      body,
    }: {
      itemId: string;
      body: {
        qty?: number;
        unit_price?: number;
        discount?: number;
        discount_type?: string;
        description?: string;
        sku?: string | null;
        sort_order?: number;
        section_id?: string | null;
      };
    }) => {
      if (pendingDeletedItemIds.current.has(itemId)) {
        return liveRef.current;
      }
      const current = await createOnce();
      if (pendingDeletedItemIds.current.has(itemId)) {
        return liveRef.current;
      }
      const row = await api.patchQuoteItem(workspaceId, current.id, itemId, body);
      if (pendingDeletedItemIds.current.has(itemId)) {
        return liveRef.current;
      }
      applyRow(row);
      return row;
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });

  const persistQuoteLine = useCallback(
    async (
      itemId: string,
      body: {
        qty?: number;
        unit_price?: number;
        discount?: number;
        discount_type?: string;
        description?: string;
        sku?: string | null;
      },
    ): Promise<void> => {
      if (pendingDeletedItemIds.current.has(itemId)) return;
      if (!(liveRef.current.items ?? []).some((item) => item.id === itemId)) return;
      const current = await createOnce();
      if (pendingDeletedItemIds.current.has(itemId)) return;
      const row = await api.patchQuoteItem(workspaceId, current.id, itemId, body);
      if (pendingDeletedItemIds.current.has(itemId)) return;
      applyRow(row);
    },
    [api, workspaceId],
  );
  const deleteItem = useMutation({
    mutationFn: async (itemId: string) => {
      if (String(itemId).startsWith("optimistic-")) {
        pendingDeletedItemIds.current.delete(itemId);
        return liveRef.current;
      }
      const current = await createOnce();
      const row = await api.deleteQuoteItem(workspaceId, current.id, itemId);
      applyRow(row);
      pendingDeletedItemIds.current.delete(itemId);
      return row;
    },
    onMutate: (itemId) => {
      pendingDeletedItemIds.current.add(itemId);
      const prev = liveRef.current;
      const next = {
        ...prev,
        items: (prev.items ?? []).filter((item) => item.id !== itemId),
      };
      liveRef.current = next;
      setLive(next);
      if (next.id) {
        queryClient.setQueryData(["quote", workspaceId, next.id], next);
      }
      return { snapshot: prev };
    },
    onError: (err, itemId, ctx) => {
      pendingDeletedItemIds.current.delete(itemId);
      if (ctx?.snapshot) {
        liveRef.current = ctx.snapshot;
        setLive(ctx.snapshot);
        if (ctx.snapshot.id) {
          queryClient.setQueryData(["quote", workspaceId, ctx.snapshot.id], ctx.snapshot);
        }
      }
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const applyTemplate = useMutation({
    mutationFn: async (templateId: string) => {
      const current = await createOnce();
      const row = await api.applyQuoteTemplate(workspaceId, current.id, { template_id: templateId });
      applyRow(row);
      commitRoute(row.id);
      return row;
    },
    onSuccess: () => {
      setFormError(null);
      setTemplateApplyOpen(false);
      setApplyingTemplatePickId(null);
    },
    onError: (err) => {
      setApplyingTemplatePickId(null);
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const applySystem = useMutation({
    mutationFn: async (systemId: string) => {
      setApplyingSystemId(systemId);
      const current = await createOnce();
      const system =
        systemsQuery.data?.items.find((row) => row.id === systemId) ??
        (await api.listQuotePackages(workspaceId)).items.find((row) => row.id === systemId);
      const sectionName = resolveSystemSectionName(system?.name || "", current.sections ?? []);
      const sortBase = Math.max(0, ...(current.sections ?? []).map((section) => section.sort_order ?? 0));
      const withSection = await api.createQuoteSection(workspaceId, current.id, {
        name: sectionName,
        sort_order: sortBase + 10,
      });
      const sectionId =
        withSection.section?.id ??
        withSection.sections?.find((section) => (section.name || "").trim() === sectionName)?.id ??
        withSection.sections?.[withSection.sections.length - 1]?.id;
      if (!sectionId) {
        throw new Error(he.quotesError);
      }
      const row = await api.applyQuotePackage(workspaceId, current.id, {
        package_id: systemId,
        section_id: sectionId,
      });
      applyRow(row);
      commitRoute(row.id);
      return row;
    },
    onSuccess: () => {
      setFormError(null);
      setSystemPickerOpen(false);
      setApplyingSystemId(null);
    },
    onError: (err) => {
      setApplyingSystemId(null);
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const send = useMutation({
    mutationFn: async () => {
      const current = await persistHeader();
      return api.sendQuote(workspaceId, current.id);
    },
    onSuccess: (row) => {
      applyRow(row);
      setShareOutcome(null);
      setJustSent(true);
      setConfirmSend(false);
      if (row.public_url) setPublicUrl(row.public_url);
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === "QUOTE_INCOMPLETE") {
        const next = (err.details.gaps as QuoteGap[] | undefined) ?? [];
        setGaps(next);
        setFormError(he.quoteSendBlocked);
        return;
      }
      if (err instanceof ApiClientError && err.code === "MARGIN_BELOW_MINIMUM") {
        setFormError(he.quoteMarginBlocksSend);
        return;
      }
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const duplicateQuote = useMutation({
    mutationFn: async () => {
      const row = await api.duplicateQuote(workspaceId, live.id);
      return row;
    },
    onSuccess: (row) => {
      void navigate({ to: "/app/quotes/$quoteId", params: { quoteId: row.id } });
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : he.quotesDuplicateError);
    },
  });
  const revise = useMutation({
    mutationFn: () => api.reviseQuote(workspaceId, live.id),
    onSuccess: (row) => applyRow(row),
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });
  const addSection = useMutation({
    mutationFn: async () => {
      const current = await createOnce();
      const row = await api.createQuoteSection(workspaceId, current.id, {
        name: he.cpqSectionUntitled,
        sort_order: ((live.sections?.length ?? 0) + 1) * 10,
      });
      applyRow(row);
      commitRoute(row.id);
      return row;
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });
  const patchSection = useMutation({
    mutationFn: async ({
      sectionId,
      body,
    }: {
      sectionId: string;
      body: {
        name?: string;
        collapsed?: boolean;
        sort_order?: number;
        discount_type?: string;
        discount_value?: number;
      };
    }) => {
      const current = await createOnce();
      const row = await api.patchQuoteSection(workspaceId, current.id, sectionId, body);
      applyRow(row);
      return row;
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });
  const persistSectionName = useCallback(
    async (sectionId: string, name: string) => {
      await patchSection.mutateAsync({ sectionId, body: { name } });
    },
    [patchSection.mutateAsync],
  );
  const deleteSection = useMutation({
    mutationFn: async (sectionId: string) => {
      const current = await createOnce();
      const row = await api.deleteQuoteSection(workspaceId, current.id, sectionId);
      applyRow(row);
      return row;
    },
  });
  const duplicateSection = useMutation({
    mutationFn: async (sectionId: string) => {
      const current = await createOnce();
      const row = await api.duplicateQuoteSection(workspaceId, current.id, sectionId);
      applyRow(row);
      return row;
    },
  });
  const marginOverride = useMutation({
    mutationFn: async () => {
      const reason = window.prompt(he.cpqMarginOverridePrompt);
      if (!reason?.trim()) throw new Error("cancelled");
      return api.overrideQuoteMargin(workspaceId, live.id, reason.trim());
    },
    onSuccess: (row) => applyRow(row),
    onError: (err) => {
      if (err instanceof Error && err.message === "cancelled") return;
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const saveAsTemplate = useMutation({
    mutationFn: async () => {
      const name = window.prompt(he.cpqSaveTemplatePrompt, live.title || live.number);
      if (!name?.trim()) throw new Error("cancelled");
      return api.saveQuoteAsTemplate(workspaceId, live.id, { name_he: name.trim(), include_terms: true });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "cancelled") return;
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const saveAsPackage = useMutation({
    mutationFn: async () => {
      const name = window.prompt(he.cpqSavePackagePrompt, live.title || live.number);
      if (!name?.trim()) throw new Error("cancelled");
      return api.saveQuoteAsPackage(workspaceId, live.id, { name: name.trim() });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "cancelled") return;
      setFormError(err instanceof ApiClientError ? err.message : he.quotesError);
    },
  });
  const revokeLink = useMutation({
    mutationFn: () => api.revokeQuoteLink(workspaceId, live.id),
    onSuccess: () => {
      setPublicUrl("");
      setFormError(null);
      setRevokedToast(true);
      window.setTimeout(() => setRevokedToast(false), 2500);
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });
  const cancelQuote = useMutation({
    mutationFn: async () => {
      if (live.status === "draft" || live.status === "sent" || live.status === "viewed") {
        await api.cancelQuote(workspaceId, live.id);
        return;
      }
      await api.archiveQuote(workspaceId, live.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["quotes", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", workspaceId] });
      void navigate({ to: "/app/quotes" });
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : he.quotesError),
  });
  const createProject = useMutation({
    mutationFn: (siteId?: string) =>
      api.createProjectFromQuote(workspaceId, {
        source_quote_id: live.id,
        ...(siteId ? { site_id: siteId } : {}),
      }),
    onSuccess: (project) => {
      setProjectError(null);
      setProjectDialog(false);
      setProjectToast(true);
      void queryClient.invalidateQueries({ queryKey: ["project-by-quote", workspaceId, live.id] });
      void queryClient.invalidateQueries({ queryKey: ["projects", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ["customer-projects", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ["quote", workspaceId, live.id] });
      void navigate({ to: "/app/projects/$projectId", params: { projectId: project.id } });
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.status === 409) {
        const existingId = typeof err.details.project_id === "string" ? err.details.project_id : null;
        if (existingId) {
          setProjectDialog(false);
          void navigate({ to: "/app/projects/$projectId", params: { projectId: existingId } });
          return;
        }
      }
      setProjectError(err instanceof ApiClientError ? err.message : he.projectsError);
    },
  });

  const handleDeleteItem = useCallback(
    (itemId: string) => {
      if (String(itemId).startsWith("optimistic-")) {
        // Never hit the API for a row that only exists locally.
        pendingDeletedItemIds.current.add(itemId);
        const prev = liveRef.current;
        const next = {
          ...prev,
          items: (prev.items ?? []).filter((item) => item.id !== itemId),
        };
        liveRef.current = next;
        setLive(next);
        return;
      }
      deleteItem.mutate(itemId);
    },
    [deleteItem.mutate],
  );

  const linkedProject = linkedProjectQuery.data ?? null;
  const hasCctvPlannedItems = useMemo(
    () => items.some((item) => isCctvPlannedQuoteItem(item)),
    [items],
  );
  const cctvDesignQuery = useQuery({
    queryKey: ["system-designs", workspaceId, live.id, "cctv-planned-eng"],
    queryFn: () => api.listSystemDesigns(workspaceId, live.id),
    enabled: Boolean(workspaceId && live.id && hasCctvPlannedItems),
    staleTime: 15_000,
  });
  const plannedEngineeringByPackage = useMemo(() => {
    const design = pickActiveCctvDesign(cctvDesignQuery.data?.items ?? []);
    if (!design) return {} as Record<string, string>;
    const out: Record<string, string> = {};
    for (const item of items) {
      if (!isCctvPlannedQuoteItem(item) || !item.package_name) continue;
      const eng = engineeringRequirementForPlannedItem(design, item);
      if (eng) out[item.package_name] = eng;
    }
    return out;
  }, [cctvDesignQuery.data?.items, items]);
  const handleReorderItem = useCallback(
    async (itemId: string, direction: "up" | "down") => {
      const plan = neighborSortOrders(items, itemId, direction);
      if (!plan) return;
      await patchItem.mutateAsync({ itemId: plan.itemId, body: { sort_order: plan.sort_order } });
      await patchItem.mutateAsync({ itemId: plan.swapId, body: { sort_order: plan.swap_order } });
    },
    [items, patchItem.mutateAsync],
  );
  const currency = live.currency ?? "ILS";
  const vatPercent = live.vat_percent ?? 18;
  const templateOptions = useMemo(
    () => (templatesQuery.data?.items ?? []).filter((row) => (row.item_count ?? 0) > 0),
    [templatesQuery.data?.items],
  );
  const hasCustomerContext = Boolean(draft.customer_id || live.customer_id);
  const showTemplateFastPath =
    canCatalog && canEdit && hasCustomerContext && items.length === 0 && templateOptions.length > 0;

  useEffect(() => {
    if (hasCustomerContext && items.length === 0) {
      setTemplatesReady(true);
    }
  }, [hasCustomerContext, items.length]);

  useEffect(() => {
    if (!templateOptions.length) {
      setFastPathTemplateId("");
      return;
    }
    const preferred =
      draft.template_id && templateOptions.some((row) => row.id === draft.template_id)
        ? draft.template_id
        : templateOptions[0]?.id ?? "";
    setFastPathTemplateId(preferred);
  }, [templateOptions, draft.template_id]);
  const linkedLead = useMemo(
    () => (leadsQuery.data?.items ?? []).find((row) => row.id === draft.lead_id) ?? null,
    [leadsQuery.data?.items, draft.lead_id],
  );
  const softGaps = useMemo(
    () => softQuoteAdvisories({ lead: linkedLead, items }),
    [linkedLead, items],
  );
  const serverGaps = gaps.length ? gaps : live.validation?.gaps ?? [];
  const liveGaps = filterEmptyQuoteMarginGaps(
    mergeQuoteGaps(serverGaps, softGaps),
    items.filter((item) => item.item_type !== "note").length,
  );
  const pricedCount = items.filter((item) => item.item_type !== "note" && Number(item.unit_price) > 0).length;
  /**
   * Money shown in the builder is the server's (pricing.recalculate via applyRow). While a
   * line is optimistic or a save is in flight the last server totals stay on screen, marked
   * as updating — the browser never computes its own subtotal/VAT/total/margin.
   */
  const mutationsInFlight = useIsMutating();
  const totalsPending =
    mutationsInFlight > 0 || items.some((item) => String(item.id).startsWith("optimistic-"));
  const displayTotals = {
    subtotal_net: Number(live.subtotal_net ?? 0),
    vat_amount: Number(live.vat_amount ?? 0),
    total_gross: Number(live.total_gross ?? 0),
    quote_discount_amount: Number(live.quote_discount_amount ?? 0),
    section_discount_amount: Number(live.section_discount_amount ?? 0),
    cost_total: live.cost_total,
    margin_amount: live.margin_amount,
    margin_percent: live.margin_percent,
  };
  const scopeBreakdown = useMemo(() => quoteScopeBreakdown(items), [items]);
  const canSendNow = Boolean(live.id) && canSend && live.status === "draft" && canSendWithGaps(liveGaps);
  const completeness = completenessScore(liveGaps);
  const missingCompleteness = completeness.total - completeness.done;
  const readiness = useMemo(
    () =>
      buildQuoteReadiness(liveGaps, {
        pricedCount,
        hasSite: Boolean(draft.site_id || live.site_name),
        labels: {
          customer: he.cpqReadinessCustomer,
          site: he.cpqReadinessSite,
          items: he.cpqReadinessItems,
          payment: he.cpqReadinessPayment,
          valid: he.cpqReadinessValid,
        },
      }),
    [liveGaps, pricedCount, draft.site_id, live.site_name],
  );
  const readinessItems = useMemo(
    () => buildUnifiedReadinessItems(readiness, liveGaps, pricedCount),
    [readiness, liveGaps, pricedCount],
  );
  const companyName = workspaceName ?? "";
  const selectedName = customerLabel || customerData?.display_name || live.customer_name || "";
  const catalogResults = catalogQuery.data?.items ?? [];
  const selectedSite = sitesQuery.data?.items.find((row) => row.id === draft.site_id);
  const selectedSiteAddress = selectedSite ? addressLine(selectedSite.address) : "";
  const customerKind =
    customerData?.type === "person" || customerData?.type === "individual"
      ? he.workflowCustomerPrivate
      : draft.customer_id
        ? he.workflowCustomerBusiness
        : null;
  const primaryContactPhone =
    customerContactsQuery.data?.find((c) => c.is_primary)?.phone ||
    customerContactsQuery.data?.find((c) => c.phone)?.phone ||
    null;
  const customerPhone = resolveQuoteRecipientPhone({
    customerPhone: customerData?.phone,
    contactPhone: primaryContactPhone,
    leadPhone: linkedLead?.phone,
  });
  const customerEmail =
    (customerData?.email || "").trim() ||
    (customerContactsQuery.data?.find((c) => c.is_primary)?.email || "").trim() ||
    (customerContactsQuery.data?.find((c) => c.email)?.email || "").trim();
  const statusDisplayLabel = quoteLifecycleStatusLabel(live.status, canSendNow);
  const primaryCta = quotePrimaryCtaKind(live.status);
  const lifecyclePrimary = resolveQuoteLifecyclePrimary({
    status: live.status,
    siteId: live.site_id || draft.site_id || null,
    linkedProjectId: linkedProject?.id ?? null,
    canCreateProject,
    canViewProjects,
    canRevise: canCreate,
    canSend,
    canSendNow,
    hasLiveId: Boolean(live.id),
  });
  const lifecyclePrimaryIsProjectAction =
    lifecyclePrimary.kind === "create_project" ||
    lifecyclePrimary.kind === "select_site" ||
    lifecyclePrimary.kind === "open_project";

  useEffect(() => {
    if (!moreOpen && !mobileMenuOpen) return;
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (moreMenuRef.current?.contains(target) || mobileMenuRef.current?.contains(target)) return;
      setMoreOpen(false);
      setMobileMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen, mobileMenuOpen]);

  function applyCustomerSelection(next: { id: string; name: string }, opts?: { clearSite?: boolean }) {
    const clearSite = opts?.clearSite ?? true;
    updateDraft({ customer_id: next.id, site_id: clearSite ? "" : draft.site_id });
    setCustomerLabel(next.name);
    setReplacingCustomer(false);
    setCustomerEntryMode("choose");
    setSiteMismatchPending(null);
  }

  function pickCustomer(next: { id: string; name: string }) {
    if (draft.site_id && draft.customer_id && draft.customer_id !== next.id) {
      setSiteMismatchPending(next);
      return;
    }
    applyCustomerSelection(next, { clearSite: true });
  }

  async function ensureSecureLink(): Promise<string> {
    if (!live.id) throw new Error("missing quote");
    if (publicUrl) return publicUrl;
    const shared = await api.shareQuote(workspaceId, live.id);
    setPublicUrl(shared.public_url);
    // Never treat share-link minting as "sent". Status stays whatever the server returned.
    if (shared.status && shared.status !== live.status) {
      setLive((prev) => ({ ...prev, status: shared.status || prev.status }));
      void queryClient.invalidateQueries({ queryKey: ["quote", workspaceId, live.id] });
      void queryClient.invalidateQueries({ queryKey: ["quotes", workspaceId] });
    }
    return shared.public_url;
  }

  async function downloadPdf() {
    if (!live.id || actionLock.current) return;
    actionLock.current = true;
    setBusyAction("pdf");
    setFormError(null);
    try {
      const { blob, filename } = await api.downloadQuotePdf(workspaceId, live.id);
      // Open via blob: tab (Chrome-safe) + save to Downloads.
      downloadAndOpenPdf(blob, filename);
    } catch (err) {
      console.error("quote pdf download failed", err);
      setFormError(err instanceof ApiClientError ? err.message : he.quotePdfFailed);
    } finally {
      setBusyAction(null);
      actionLock.current = false;
      setMoreOpen(false);
    }
  }

  async function printDocumentPdf() {
    if (!live.id || actionLock.current) return;
    actionLock.current = true;
    setBusyAction("print");
    setFormError(null);
    try {
      const { blob } = await api.downloadQuotePdf(workspaceId, live.id);
      openPdfBlob(blob);
    } catch (err) {
      console.error("quote pdf print failed", err);
      setFormError(err instanceof ApiClientError ? err.message : he.quotePdfFailed);
    } finally {
      setBusyAction(null);
      actionLock.current = false;
      setMoreOpen(false);
    }
  }

  async function openMailtoShare() {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusyAction("share");
    setFormError(null);
    setShareOutcome(null);
    try {
      const url = await ensureSecureLink();
      const subject = encodeURIComponent(`הצעת מחיר ${live.number || ""}`.trim());
      const body = encodeURIComponent(he.quoteWhatsAppMessage(selectedName, url));
      const to = customerEmail ? encodeURIComponent(customerEmail) : "";
      window.location.href = `mailto:${to}?subject=${subject}&body=${body}`;
      setShareOutcome({ linkCreated: true });
    } catch (err) {
      console.error("quote mailto share failed", err);
      setFormError(err instanceof ApiClientError ? err.message : he.quoteShareFailed);
    } finally {
      setBusyAction(null);
      actionLock.current = false;
      setMoreOpen(false);
    }
  }

  const whatsappPhoneOk = canWhatsAppRecipientPhone({
    customerPhone: customerData?.phone,
    contactPhone: primaryContactPhone,
    leadPhone: linkedLead?.phone,
  });

  // Sent/viewed quotes: mint the public link so the delivery card (link + WhatsApp) can show.
  useEffect(() => {
    if (!live.id || publicUrl) return;
    if (live.status !== "sent" && live.status !== "viewed") return;
    let cancelled = false;
    void api
      .shareQuote(workspaceId, live.id)
      .then((shared) => {
        if (!cancelled && shared.public_url) setPublicUrl(shared.public_url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, live.id, live.status, publicUrl, workspaceId]);

  function handleShareIncomplete(err: unknown): boolean {
    if (!(err instanceof ApiClientError) || err.code !== "QUOTE_INCOMPLETE") return false;
    const next = (err.details.gaps as QuoteGap[] | undefined) ?? [];
    setGaps(next);
    setFormError(he.quoteShareBlocked);
    const focusId = next.find((g) => g.field === "payment_terms" || g.field === "title")?.field ?? next[0]?.field;
    if (focusId) {
      window.setTimeout(() => {
        document.getElementById(focusId)?.scrollIntoView({ behavior: "smooth", block: "center" });
        document.getElementById(focusId)?.focus();
      }, 50);
    }
    return true;
  }

  async function openWhatsApp(forcePicker = false) {
    if (actionLock.current) return;
    if (!forcePicker && !whatsappPhoneOk) {
      setWhatsappPrompt(true);
      return;
    }
    actionLock.current = true;
    setBusyAction("whatsapp");
    setFormError(null);
    setWhatsappPrompt(false);
    setShareOutcome(null);
    // Preserve the user gesture — async share/PDF would otherwise get popup-blocked.
    const placeholder = openSharePlaceholderTab();
    let pdfDownloaded = false;
    try {
      const url = await ensureSecureLink();
      if (live.id) {
        try {
          const { blob, filename } = await api.downloadQuotePdf(workspaceId, live.id);
          // Download only — opening a PDF tab would compete with the WhatsApp gesture tab.
          downloadBlob(blob, filename);
          pdfDownloaded = true;
          void api.recordQuoteEvent(workspaceId, live.id, { event_type: "pdf_generated" }).catch(() => undefined);
        } catch (pdfErr) {
          console.error("quote whatsapp pdf download failed", pdfErr);
          // Link + WhatsApp can still proceed; PDF is optional attach.
        }
      }
      const result = resolveWhatsAppOpen(
        {
          customerName: selectedName,
          publicUrl: url,
          phoneDigits: customerPhone,
          forcePicker,
        },
        placeholder,
      );
      if (!result.ok) {
        if (result.reason === "no_phone") {
          setWhatsappPrompt(true);
          setShareOutcome({ linkCreated: true, pdfDownloaded });
          return;
        }
        setFormError(he.quoteWhatsAppPopupBlocked);
        setShareOutcome({ linkCreated: true, pdfDownloaded, popupBlocked: true });
        setShareOpen(true);
        return;
      }
      if (live.id) {
        void api
          .recordQuoteEvent(workspaceId, live.id, {
            event_type: "whatsapp_share_initiated",
            metadata: { phone: result.phoneUsed },
          })
          .catch(() => undefined);
        void queryClient.invalidateQueries({ queryKey: ["quote-events", workspaceId, live.id] });
      }
      setShareOutcome({
        linkCreated: true,
        whatsappOpened: true,
        pdfDownloaded,
      });
    } catch (err) {
      closeSharePlaceholder(placeholder);
      console.error("quote whatsapp failed", err);
      if (!handleShareIncomplete(err)) {
        setFormError(err instanceof ApiClientError ? err.message : he.quoteShareFailed);
      }
    } finally {
      setBusyAction(null);
      actionLock.current = false;
      setMoreOpen(false);
    }
  }

  async function openShareDialog() {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusyAction("share");
    setFormError(null);
    setShareOutcome(null);
    try {
      await ensureSecureLink();
      setShareOutcome({ linkCreated: true });
      setShareOpen(true);
    } catch (err) {
      console.error("quote share failed", err);
      if (!handleShareIncomplete(err)) {
        setFormError(err instanceof ApiClientError ? err.message : he.quoteShareFailed);
      }
    } finally {
      setBusyAction(null);
      actionLock.current = false;
      setMoreOpen(false);
    }
  }

  async function applyCctvBuildLines(
    lines: CctvBuildQuoteLine[],
    opts?: { resume?: PartialApplyRecovery; planned?: CctvPlannedQuoteLine[] },
  ) {
    if (buildSystemApplyLock.current) return;
    const planned = opts?.planned ?? [];
    const fingerprint = linesFingerprint(lines, planned);
    if (!opts?.resume && buildSystemLastFingerprint === fingerprint) {
      setBuildSystemApplyError(he.cpqCctvDuplicateBlocked);
      return;
    }
    buildSystemApplyLock.current = true;
    setBuildSystemApplying(true);
    setBuildSystemApplyError(null);
    let addedRoles = [...(opts?.resume?.addedRoles ?? [])];
    let sectionId = opts?.resume?.sectionId;
    const work = opts?.resume ? remainingLinesAfterPartial(lines, opts.resume.addedRoles) : lines;
    try {
      const current = await createOnce();
      if (!sectionId) {
        const sectionName = resolveSystemSectionName(he.cpqCctvSystemSection, current.sections ?? []);
        const sortBase = Math.max(0, ...(current.sections ?? []).map((section) => section.sort_order ?? 0));
        const withSection = await api.createQuoteSection(workspaceId, current.id, {
          name: sectionName,
          sort_order: sortBase + 10,
        });
        applyRow(withSection);
        sectionId =
          withSection.section?.id ??
          withSection.sections?.find((section) => (section.name || "").trim() === sectionName)?.id ??
          withSection.sections?.[withSection.sections.length - 1]?.id;
        if (!sectionId) {
          throw new Error(he.quotesError);
        }
      }
      for (const line of work) {
        if (addedRoles.includes(line.componentKey)) continue;
        const row = await api.addQuoteItem(workspaceId, current.id, {
          product_id: line.productId,
          item_type: "catalog",
          qty: line.qty,
          section_id: sectionId,
          is_optional: line.optional,
        });
        applyRow(row);
        commitRoute(row.id);
        addedRoles.push(line.componentKey);
      }
      if (planned.length) {
        await applyCctvPlannedLines(planned, liveRef.current);
      }
      setBuildSystemRecovery(null);
      setBuildSystemLastFingerprint(fingerprint);
      // Keep drawer open — SystemBuilderDrawer shows Apply success confirmation.
    } catch (err) {
      const remaining = remainingLinesAfterPartial(lines, addedRoles);
      if (addedRoles.length > 0 && remaining.length > 0 && sectionId) {
        const recovery: PartialApplyRecovery = {
          sectionId,
          addedRoles,
          remaining,
          fingerprint,
        };
        setBuildSystemRecovery(recovery);
        setBuildSystemApplyError(
          he.cpqCctvPartialApplyResume(addedRoles.length, lines.length, remaining.length),
        );
      } else if (addedRoles.length > 0) {
        setBuildSystemApplyError(he.cpqCctvPartialApply(addedRoles.length, lines.length));
      } else {
        setBuildSystemApplyError(err instanceof ApiClientError ? err.message : he.quotesError);
      }
      throw err;
    } finally {
      setBuildSystemApplying(false);
      buildSystemApplyLock.current = false;
    }
  }

  /** Replace prior cctv-planned:* free lines, then insert current planned BOM (no fake SKU/price). */
  async function applyCctvPlannedLines(
    planned: CctvPlannedQuoteLine[],
    quoteHint?: QuoteOut | null,
  ): Promise<QuoteOut> {
    const current = quoteHint?.id ? quoteHint : await createOnce();
    let working = current;
    const sectionName = resolveSystemSectionName(he.cpqCctvSystemSection, working.sections ?? []);
    let sectionId =
      working.sections?.find((section) => (section.name || "").trim() === sectionName)?.id ?? null;
    if (!sectionId) {
      const sortBase = Math.max(0, ...(working.sections ?? []).map((section) => section.sort_order ?? 0));
      const withSection = await api.createQuoteSection(workspaceId, working.id, {
        name: sectionName,
        sort_order: sortBase + 10,
      });
      applyRow(withSection);
      working = withSection;
      sectionId =
        withSection.section?.id ??
        withSection.sections?.find((section) => (section.name || "").trim() === sectionName)?.id ??
        withSection.sections?.[withSection.sections.length - 1]?.id ??
        null;
    }
    if (!sectionId) {
      throw new Error(he.quotesError);
    }

    const stale = (working.items ?? []).filter(
      (item) =>
        isCctvPlannedQuoteItem(item) ||
        String(item.package_name || "").startsWith(CCTV_PLANNED_PACKAGE_PREFIX) ||
        String(item.package_name || "").startsWith(CCTV_LABOR_PACKAGE_PREFIX),
    );
    for (const item of stale) {
      working = await api.deleteQuoteItem(workspaceId, working.id, item.id);
      applyRow(working);
    }

    for (const line of planned) {
      working = await api.addQuoteItem(workspaceId, working.id, {
        // DEMO-2.2: labor lines are work ("labor"); planned equipment gaps stay "free".
        item_type: line.itemType ?? "free",
        description: line.description,
        name: line.name,
        qty: line.qty,
        // Q2.6: service hours carry the workspace hourly rate; other planned lines stay unpriced.
        unit_price: line.unitPrice ?? 0,
        section_id: sectionId,
        package_name: line.package_name,
        is_optional: line.optional,
      });
      applyRow(working);
      commitRoute(working.id);
    }
    setBuildSystemLastFingerprint(linesFingerprint([], planned));
    // Keep drawer open — SystemBuilderDrawer owns Apply success UX.
    return working;
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      const meta = event.metaKey || event.ctrlKey;

      if (meta && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (canEdit) setQuickAddOpen(true);
        return;
      }
      if (meta && event.key === "/") {
        event.preventDefault();
        setQuickAddOpen(true);
        return;
      }
      if (!meta && !typing && event.key.toLowerCase() === "n" && canEdit) {
        event.preventDefault();
        setQuickAddOpen(true);
        return;
      }
      if (!meta && !typing && event.key === "/" && canEdit) {
        event.preventDefault();
        setQuickAddOpen(true);
        return;
      }
      if (event.key === "Escape" && quickAddOpen) {
        event.preventDefault();
        setQuickAddOpen(false);
        return;
      }
      if (!meta) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (canEdit && dirty) save.mutate();
      }
      if (event.key.toLowerCase() === "d") {
        event.preventDefault();
        const last = items[items.length - 1];
        if (!canEdit || !last || last.item_type === "note") return;
        addItem.mutate({
          item_type: last.item_type,
          description: last.description,
          qty: last.qty,
          unit_price: last.unit_price,
          product_id: last.product_id ?? undefined,
        });
      }
      if (event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        if (historyIndex <= 0) return;
        skipHistory.current = true;
        const next = history[historyIndex - 1];
        setHistoryIndex(historyIndex - 1);
        setDraft(next);
        skipHistory.current = false;
      }
      if ((event.key.toLowerCase() === "z" && event.shiftKey) || event.key.toLowerCase() === "y") {
        event.preventDefault();
        if (historyIndex >= history.length - 1) return;
        skipHistory.current = true;
        const next = history[historyIndex + 1];
        setHistoryIndex(historyIndex + 1);
        setDraft(next);
        skipHistory.current = false;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, dirty, history, historyIndex, save, items, addItem, quickAddOpen]);

  function handleQuickAddAction(id: QuickAddActionId) {
    if (id === "free") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      goToStep("items");
      addItem.mutate({ item_type: "free", description: "", qty: 1, unit_price: 0 });
      return;
    }
    if (id === "note") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      goToStep("items");
      addItem.mutate({ item_type: "note", description: "", qty: 1, unit_price: 0 });
      return;
    }
    if (id === "service") {
      setQuickCatalogKind("service");
      setQuickCatalogQ("");
      setQuickAddOpen(true);
      return;
    }
    if (id === "section") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      goToStep("items");
      addSection.mutate();
      return;
    }
    if (id === "system") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      setSystemBuilderFocusKey(null);
      deferRouteRef.current = true;
      setSystemBuilderOpen(true);
      return;
    }
    if (id === "catalog") {
      setQuickCatalogKind(null);
      // Keep dialog open in catalog-search mode (parent leaves quick-add open).
      window.setTimeout(() => inputFocusCatalogSearch(), 40);
      return;
    }
    if (id === "template") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      setTemplatesReady(true);
      setTemplateApplyOpen(true);
      return;
    }
    if (id === "addSystem") {
      setQuickCatalogKind(null);
      setQuickAddOpen(false);
      setSystemPickerOpen(true);
    }
  }

  function inputFocusCatalogSearch() {
    document.getElementById("catalog-search")?.focus();
  }

  function handleMobileAddPick(action: QuoteMobileAddAction) {
    setMobileAddOpen(false);
    if (action === "catalog") {
      setQuickCatalogKind(null);
      setQuickAddOpen(true);
      return;
    }
    if (action === "free") {
      goToStep("items");
      addItem.mutate({ item_type: "free", description: "", qty: 1, unit_price: 0 });
      return;
    }
    if (action === "service") {
      setQuickCatalogKind("service");
      setQuickCatalogQ("");
      setQuickAddOpen(true);
      return;
    }
    if (action === "note") {
      goToStep("items");
      addItem.mutate({ item_type: "note", description: "", qty: 1, unit_price: 0 });
      return;
    }
    if (action === "section") {
      goToStep("items");
      addSection.mutate();
      return;
    }
    if (action === "template") {
      setTemplatesReady(true);
      setTemplateApplyOpen(true);
      return;
    }
    if (action === "system") {
      setSystemPickerOpen(true);
      return;
    }
    if (action === "buildSystem") {
      setSystemBuilderFocusKey(null);
      deferRouteRef.current = true;
      setSystemBuilderOpen(true);
    }
  }

  function undo() {
    if (historyIndex <= 0) return;
    skipHistory.current = true;
    setDraft(history[historyIndex - 1]);
    setHistoryIndex(historyIndex - 1);
    skipHistory.current = false;
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    skipHistory.current = true;
    setDraft(history[historyIndex + 1]);
    setHistoryIndex(historyIndex + 1);
    skipHistory.current = false;
  }

  function scrollToZone(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function goToStep(step: QuoteWorkspaceStep) {
    // Presentation only — never save / createOnce / mutate server.
    setActiveStep(step);
    if (step === "details") {
      setDetailsExpanded(true);
      setContextAccordionOpen(true);
    }
    if (step === "review") {
      setTermsOpen(true);
      setWorkspaceTab("checks");
    } else if (step === "pricing") {
      setWorkspaceTab("quote");
    } else if (step === "items") {
      setWorkspaceTab("quote");
    }
  }

  function goAdjacentStage(direction: -1 | 1) {
    const next = adjacentQuoteWorkspaceStep(activeStep, direction);
    if (next) goToStep(next);
  }

  async function goCustomerView() {
    skipRouteRef.current = true;
    try {
      const row = live.id && !dirty ? live : await save.mutateAsync();
      void navigate({ to: "/app/quotes/$quoteId/preview", params: { quoteId: row.id } });
    } catch (err) {
      const notice = planQuotaNotice(err, planKey);
      setQuotaNotice(notice);
      setFormError(notice ? null : (err instanceof ApiClientError ? err.message : he.quoteSaveError));
    } finally {
      skipRouteRef.current = false;
    }
  }

  function focusReadinessField(field: string) {
    const detailFields = new Set([
      "customer_id",
      "customer",
      "site_id",
      "site",
      "lead_id",
      "title",
      "valid_until",
      "template_id",
      "project_name",
    ]);
    const termsFields = new Set(["payment_terms", "warranty", "general_terms", "customer_notes"]);
    if (detailFields.has(field)) {
      goToStep("details");
      setDetailsExpanded(true);
      setContextAccordionOpen(true);
    } else if (termsFields.has(field)) {
      goToStep("review");
    }
    if (field === "items") {
      goToStep("items");
      return;
    }
    window.setTimeout(() => goToQuoteField(field), 40);
  }

  function focusValidation() {
    goToStep("review");
    setWorkspaceTab("checks");
    setMobileSheetOpen(true);
  }

  async function startSendFlow() {
    if (!canSendNow) {
      setReadinessHighlight(true);
      focusValidation();
      setFormError(he.cpqSendBlockedHint(Math.max(missingCompleteness, 1)));
      return;
    }
    skipRouteRef.current = true;
    try {
      if (canEdit) await save.mutateAsync();
      setReadinessHighlight(false);
      setConfirmSend(true);
    } catch (err) {
      const notice = planQuotaNotice(err, planKey);
      setQuotaNotice(notice);
      setFormError(notice ? null : (err instanceof ApiClientError ? err.message : he.quoteSaveError));
    } finally {
      skipRouteRef.current = false;
    }
  }

  function openProjectDialog() {
    setProjectError(null);
    setProjectSitePick(live.site_id || draft.site_id || sitesQuery.data?.items[0]?.id || "");
    setProjectDialog(true);
  }

  function runPrimaryCta() {
    const kind = lifecyclePrimary.kind;
    if (kind === "send") {
      void startSendFlow();
      return;
    }
    if (kind === "show_link") {
      void openShareDialog();
      return;
    }
    if (kind === "show_activity") {
      setWorkspaceTab("history");
      window.setTimeout(() => {
        document.getElementById("cpq-summary-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
      return;
    }
    if (kind === "revise" && canCreate) {
      setReviseConfirmOpen(true);
      return;
    }
    if (kind === "create_project" || kind === "select_site") {
      openProjectDialog();
      return;
    }
    if (kind === "open_project" && linkedProject) {
      void navigate({ to: "/app/projects/$projectId", params: { projectId: linkedProject.id } });
    }
  }

  const primaryCtaLabel = lifecyclePrimary.label;
  const noItems = (live.items?.length ?? 0) === 0;
  const sendBlockedByItems = lifecyclePrimary.kind === "send" && noItems;
  const primaryCtaDisabled = lifecyclePrimary.disabled || sendBlockedByItems;
  const previewDisabled = noItems || (!live.id && !draftHasContent(draft));
  const previewDisabledReason = noItems ? he.quoteNeedsItemsHint : undefined;

  const customerPhoneDisplay = customerData?.phone || primaryContactPhone || linkedLead?.phone || "";
  const liveDocument = liveQuoteToPublicDocument(
    {
      ...live,
      title: draft.title || live.title,
      project_name: draft.project_name || live.project_name,
      project_address: draft.project_address || live.project_address,
      summary: draft.summary || live.summary,
      key_points: draft.key_points || live.key_points,
      payment_terms: draft.payment_terms || live.payment_terms,
      warranty: draft.warranty || live.warranty,
      general_terms: draft.general_terms || live.general_terms,
      customer_notes: draft.customer_notes || live.customer_notes,
      valid_until: draft.valid_until || live.valid_until,
      // Server totals (pricing.recalculate), the same figures the builder shows.
      subtotal_net: displayTotals.subtotal_net,
      vat_amount: displayTotals.vat_amount,
      total_gross: displayTotals.total_gross,
      quote_discount_amount: displayTotals.quote_discount_amount,
      section_discount_amount: displayTotals.section_discount_amount,
      cost_total: displayTotals.cost_total,
      margin_amount: displayTotals.margin_amount,
      margin_percent: displayTotals.margin_percent,
    },
    {
      companyName,
      customerName: selectedName,
      customerPhone: customerPhoneDisplay,
      customerEmail,
      siteName: selectedSite?.name || live.site_name,
      siteAddress: selectedSiteAddress || draft.project_address,
    },
  );

  const moreMenuPanel = (placement: "down" | "up" | "mobile") =>
    (placement === "mobile" ? mobileMenuOpen : moreOpen && morePlacement === placement) ? (
      <div
        className={`cpq-overflow-menu cpq-overflow-menu-wide${placement === "up" ? " is-up" : ""}${placement === "mobile" ? " is-mobile is-up" : ""}`}
        role="menu"
      >
        <div className="cpq-overflow-group" role="group" aria-label={he.cpqMenuDocument}>
          <p className="cpq-overflow-label">{he.cpqMenuDocument}</p>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setLivePreviewOpen((v) => !v);
              setMoreOpen(false);
            }}
          >
            {livePreviewOpen ? he.cpqLivePreviewHide : he.quotePreviewPrimary}
          </button>
          {live.id ? (
            <button
              type="button"
              role="menuitem"
              disabled={busyAction === "pdf"}
              onClick={() => void downloadPdf()}
            >
              {busyAction === "pdf" ? he.quotePdfPreparing : he.quotePdfDownload}
            </button>
          ) : null}
          {live.id ? (
            <button
              type="button"
              role="menuitem"
              disabled={busyAction === "print"}
              onClick={() => void printDocumentPdf()}
            >
              {busyAction === "print" ? he.quotePdfPreparing : he.quotePrintAction}
            </button>
          ) : null}
        </div>
        {live.id && canSend ? (
          <div className="cpq-overflow-group" role="group" aria-label={he.cpqMenuShare}>
            <p className="cpq-overflow-label">{he.cpqMenuShare}</p>
            <button
              type="button"
              role="menuitem"
              disabled={busyAction === "share"}
              onClick={() => void openMailtoShare()}
            >
              {he.quoteMailtoShare}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                void openShareDialog();
              }}
            >
              {he.cpqCopyCustomerLink}
            </button>
            {(live.status === "sent" || live.status === "viewed" || live.status === "approved") ? (
              <button
                type="button"
                role="menuitem"
                disabled={revokeLink.isPending}
                onClick={() => {
                  revokeLink.mutate();
                  setMoreOpen(false);
                }}
              >
                {he.quoteRevokeLink}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="cpq-overflow-group" role="group" aria-label={he.cpqMenuVersions}>
          <p className="cpq-overflow-label">{he.cpqMenuVersions}</p>
          {canViewCost ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setWorkspaceTab("profit");
                setActiveStep("pricing");
                setMoreOpen(false);
                scrollToZone("cpq-summary-anchor");
              }}
            >
              {he.cpqTabProfit}
            </button>
          ) : null}
          {/* Approved quotes are final (S2): a change is a new quote, not a revision. */}
          {live.status !== "draft" && live.status !== "cancelled" && live.status !== "approved" && canCreate ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                setReviseConfirmOpen(true);
              }}
            >
              {he.quoteRevise}
            </button>
          ) : null}
          {live.id && canCreate ? (
            <button
              type="button"
              role="menuitem"
              disabled={duplicateQuote.isPending}
              onClick={() => {
                duplicateQuote.mutate();
                setMoreOpen(false);
              }}
            >
              {he.quoteDuplicateCta}
            </button>
          ) : null}
          {live.id ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setWorkspaceTab("history");
                setMoreOpen(false);
              }}
            >
              {he.cpqVersionHistory}
            </button>
          ) : null}
        </div>
        <div className="cpq-overflow-group" role="group" aria-label={he.cpqMenuActions}>
          <p className="cpq-overflow-label">{he.cpqMenuActions}</p>
          {live.status === "approved" && linkedProject && canViewProjects && !lifecyclePrimaryIsProjectAction ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                setMobileMenuOpen(false);
                void navigate({ to: "/app/projects/$projectId", params: { projectId: linkedProject.id } });
              }}
            >
              {he.workflowOpenProjectArrow}
            </button>
          ) : null}
          {live.status === "approved" && !linkedProject && canCreateProject && !lifecyclePrimaryIsProjectAction ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                setMobileMenuOpen(false);
                setProjectError(null);
                setProjectDialog(true);
              }}
            >
              {he.workflowCreateProject}
            </button>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickAddOpen(true);
                setMoreOpen(false);
              }}
            >
              + {he.cpqAddCommand}
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            disabled={historyIndex <= 0}
            onClick={() => {
              undo();
              setMoreOpen(false);
            }}
          >
            {he.quoteUndo}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={historyIndex >= history.length - 1}
            onClick={() => {
              redo();
              setMoreOpen(false);
            }}
          >
            {he.quoteRedo}
          </button>
          {live.id && canDelete && !live.archived_at && live.status !== "superseded" && live.status !== "cancelled" ? (
            <button
              type="button"
              role="menuitem"
              className={
                live.status === "draft" || live.status === "sent" || live.status === "viewed"
                  ? "is-danger"
                  : undefined
              }
              disabled={cancelQuote.isPending}
              onClick={() => {
                setMoreOpen(false);
                setCancelConfirmOpen(true);
              }}
            >
              {live.status === "draft" || live.status === "sent" || live.status === "viewed"
                ? he.cpqCancelQuote
                : he.quotesArchive}
            </button>
          ) : null}
          {live.id && canDelete && live.archived_at ? (
            <button
              type="button"
              role="menuitem"
              disabled={cancelQuote.isPending}
              onClick={() => {
                setMoreOpen(false);
                void api.restoreQuote(workspaceId, live.id).then(() => {
                  void queryClient.invalidateQueries({ queryKey: ["quote", workspaceId, live.id] });
                  void queryClient.invalidateQueries({ queryKey: ["quotes", workspaceId] });
                  void queryClient.invalidateQueries({ queryKey: ["dashboard", workspaceId] });
                });
              }}
            >
              {he.quotesRestore}
            </button>
          ) : null}
        </div>
      </div>
    ) : null;

  const showFullSummaryRail = activeStep === "pricing" || activeStep === "review";
  const showSidebarSubmit = activeStep === "review" && live.status === "draft" && canSend;

  const sidebarSubmitFooter =
    showSidebarSubmit ? (
      <div className="cpq-submit-block">
        <Button
          className="cpq-submit-primary"
          disabled={!canSendNow}
          title={!canSendNow ? he.cpqSendBlockedHint(Math.max(missingCompleteness, 1)) : undefined}
          onClick={() => void startSendFlow()}
        >
          {he.cpqSendForApproval}
        </Button>
        <p className="cpq-submit-hint">{he.cpqSubmitReviewHint}</p>
      </div>
    ) : null;

  const sidebarPanel = (
    <QuoteSidebarPanel>
      {workspaceTab === "history" && live.id ? (
        <>
          {(live.version ?? 1) > 1 ? (
            <RevisionComparePanel workspaceId={workspaceId} quoteId={live.id} currentVersion={live.version ?? 1} />
          ) : (
            <p className="text-sm text-fg-muted">{he.quotesVersion(live.version ?? 1)}</p>
          )}
          <QuoteAuditStrip workspaceId={workspaceId} quoteId={live.id} />
        </>
      ) : (
        <>
          {showFullSummaryRail ? (
            <QuoteSummaryAside
              currency={currency}
              vatPercent={vatPercent}
              subtotalNet={displayTotals.subtotal_net}
              vatAmount={displayTotals.vat_amount}
              totalGross={displayTotals.total_gross}
              totalsPending={totalsPending}
              discountAmount={displayTotals.quote_discount_amount}
              sectionDiscountAmount={displayTotals.section_discount_amount}
              canViewCost={canViewCost}
              costTotal={displayTotals.cost_total}
              marginAmount={displayTotals.margin_amount}
              marginPercent={displayTotals.margin_percent}
              marginStatus={live.margin_status}
              marginTarget={live.margin_target}
              marginMinimum={live.margin_minimum}
              canOverrideMargin={canOverridePrice}
              hasMarginOverride={Boolean(live.margin_override_at)}
              onOverrideMargin={() => marginOverride.mutate()}
              pricedCount={pricedCount}
              equipmentTotal={scopeBreakdown.equipment}
              laborTotal={scopeBreakdown.labor}
              compact={workspaceTab !== "profit"}
              showProfitability={workspaceTab === "profit"}
              totalsOnly={workspaceTab === "profit"}
            />
          ) : (
            <section className="cpq-summary-compact" aria-label={he.cpqStageCompactTotal}>
              <span className="cpq-summary-compact-label">{he.cpqStageCompactTotal}</span>
              <span className="cpq-summary-compact-value ltr-meta" dir="ltr">
                {formatMoney(displayTotals.total_gross, currency)}
              </span>
              {totalsPending ? (
                <span className="text-xs text-fg-muted" role="status">
                  {he.cpqTotalsUpdating}
                </span>
              ) : null}
            </section>
          )}
        </>
      )}
    </QuoteSidebarPanel>
  );

  const stageNavFooter = (
    <div className="cpq-stage-nav-footer">
      {adjacentQuoteWorkspaceStep(activeStep, -1) ? (
        <Button type="button" variant="ghost" onClick={() => goAdjacentStage(-1)} data-testid="cpq-stage-back">
          {activeStep === "pricing"
            ? he.cpqStageBackToPlanning
            : activeStep === "review"
              ? he.cpqStageBackToPricing
              : he.cpqStageBackToDetails}
        </Button>
      ) : (
        // First step: no dead "back" button; the empty slot keeps "next" in place.
        <span aria-hidden />
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={!adjacentQuoteWorkspaceStep(activeStep, 1)}
        onClick={() => goAdjacentStage(1)}
      >
        {activeStep === "details"
          ? he.cpqStageNextToPlanning
          : activeStep === "items"
            ? he.cpqStageNextToPricing
            : activeStep === "pricing"
              ? he.cpqStageNextToReview
              : he.cpqStageNext}
      </Button>
    </div>
  );

  return (
    <div
      className={`quote-builder cpq-builder cpq-workspace cpq-workspace-v2 grid gap-4 ${livePreviewOpen ? "has-live-preview lg:grid-cols-[minmax(0,1.85fr)_minmax(16rem,22rem)_minmax(18rem,24rem)]" : "lg:grid-cols-[minmax(0,1.85fr)_minmax(16rem,22rem)]"}`}
    >
      <QuoteHeader
        className={livePreviewOpen ? "lg:col-span-3" : "lg:col-span-2"}
        quoteNumber={live.number}
        statusLabel={statusDisplayLabel}
        version={live.version ?? undefined}
        customerName={selectedName || undefined}
        siteName={selectedSite?.name || live.site_name || undefined}
        saveState={saveState}
        savedAt={savedAt}
        dirty={dirty}
        hasLiveId={Boolean(live.id)}
        activeStep={activeStep}
        onStepSelect={goToStep}
        previewDisabled={previewDisabled}
        previewDisabledReason={previewDisabledReason}
        onPreview={() => void goCustomerView()}
        primaryCtaLabel={primaryCtaLabel && (lifecyclePrimary.kind !== "send" || canSend) ? primaryCtaLabel : null}
        primaryCtaDisabled={primaryCtaDisabled}
        primaryCtaLoading={
          lifecyclePrimary.kind === "revise"
            ? revise.isPending
            : lifecyclePrimaryIsProjectAction
              ? createProject.isPending
              : false
        }
        primaryCtaVariant={
          lifecyclePrimary.kind === "send"
            ? activeStep === "review"
              ? undefined
              : "ghost"
            : lifecyclePrimary.kind === "show_link" || lifecyclePrimary.kind === "show_activity"
              ? "secondary"
              : lifecyclePrimary.kind === "cancelled" || lifecyclePrimary.kind === "approved"
                ? "secondary"
                : undefined
        }
        onPrimaryCta={() => runPrimaryCta()}
        primaryCtaTitle={
          sendBlockedByItems
            ? he.quoteNeedsItemsHint
            : (lifecyclePrimary.title ??
              (lifecyclePrimary.kind === "send" && !canSendNow
                ? he.cpqSendBlockedHint(Math.max(missingCompleteness, 1))
                : undefined))
        }
        moreOpen={moreOpen}
        morePlacement={morePlacement}
        onMoreToggle={() => {
          setMorePlacement("down");
          setMoreOpen((v) => !(v && morePlacement === "down"));
        }}
        moreMenuRef={moreMenuRef}
        moreMenu={moreMenuPanel("down")}
        mobileMenuOpen={mobileMenuOpen}
        onMobileMenuToggle={() => {
          setMoreOpen(false);
          setMobileMenuOpen((v) => !v);
        }}
        mobileMenuRef={mobileMenuRef}
        mobileMenu={moreMenuPanel("mobile")}
        showMobileMenuButton={isDesktopLayout}
      />

      <SendQuoteConfirm
        open={confirmSend}
        onClose={() => setConfirmSend(false)}
        onConfirm={() => send.mutate()}
        onChannel={(channel: SendChannel) => {
          setConfirmSend(false);
          if (channel === "whatsapp") void openWhatsApp();
          else if (channel === "link") void openShareDialog();
          else if (channel === "email") void openMailtoShare();
          else send.mutate();
        }}
        pending={send.isPending}
        customer={selectedName}
        number={live.number}
        amount={displayTotals.total_gross}
        currency={currency}
        gaps={liveGaps}
        canSend={canSendNow}
      />

      <ConfirmDialog
        open={cancelConfirmOpen}
        title={
          live.status === "draft" || live.status === "sent" || live.status === "viewed"
            ? he.cpqCancelQuote
            : he.quotesArchive
        }
        body={
          live.status === "draft" || live.status === "sent" || live.status === "viewed"
            ? he.cpqCancelQuoteConfirm
            : he.quotesArchiveBody
        }
        confirmLabel={
          live.status === "draft" || live.status === "sent" || live.status === "viewed"
            ? he.cpqCancelQuote
            : he.quotesArchive
        }
        danger
        busy={cancelQuote.isPending}
        onCancel={() => setCancelConfirmOpen(false)}
        onConfirm={() => {
          setCancelConfirmOpen(false);
          cancelQuote.mutate();
        }}
      />
      <ConfirmDialog
        open={reviseConfirmOpen}
        title={he.quoteReviseConfirmTitle}
        body={he.quoteReviseConfirm}
        confirmLabel={he.quoteRevise}
        busy={revise.isPending}
        onCancel={() => setReviseConfirmOpen(false)}
        onConfirm={() => {
          setReviseConfirmOpen(false);
          revise.mutate();
        }}
      />

      <div className="cpq-workspace-main flex min-w-0 flex-col gap-5">
        {live.status === "draft" && (live.version ?? 1) > 1 ? (
          <div
            className="rounded-[var(--radius-control)] border border-border bg-bg-subtle px-3 py-2 text-sm text-fg"
            role="status"
            data-testid="quote-revision-editing-banner"
          >
            <p className="font-medium">{he.quoteRevisionEditingBanner}</p>
            <p className="mt-1 text-fg-muted">
              {he.quoteRevisionVersionLabel(live.version ?? 1)}
              {" · "}
              {he.quoteSentVersionLabel((live.version ?? 1) - 1)}
            </p>
          </div>
        ) : null}
        {live.status !== "draft" ? (
          <p className="text-sm text-fg-muted">
            {live.status === "approved" ? he.quoteLockedApproved : he.quoteLocked}
            {(live.version ?? 1) >= 1 ? (
              <>
                {" "}
                <span className="text-fg">{he.quoteSentVersionLabel(live.version ?? 1)}</span>
              </>
            ) : null}
          </p>
        ) : null}
        <PlanQuotaAlert notice={quotaNotice} fallbackError={formError} workspaceId={workspaceId} />
        {busyAction ? (
          <p className="text-sm text-fg-muted" aria-live="polite">
            {busyAction === "pdf" || busyAction === "print"
              ? he.quotePdfPreparing
              : busyAction === "whatsapp"
                ? he.quoteWhatsAppOpening
                : he.quoteShareCreating}
          </p>
        ) : null}
        {whatsappPrompt ? (
          <section className="ops-card flex flex-col gap-3 p-4">
            <p className="text-sm font-semibold">{he.quoteWhatsAppNoPhoneTitle}</p>
            <p className="text-sm text-fg-muted">{he.quoteWhatsAppNoPhoneBody}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setWhatsappPrompt(false)}>
                {he.quoteDocApproveConfirmBack}
              </Button>
              {draft.customer_id ? (
                <Link
                  to="/app/customers/$customerId"
                  params={{ customerId: draft.customer_id }}
                  className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-border bg-bg px-4 text-sm font-medium text-fg hover:bg-bg-subtle"
                >
                  {he.quoteWhatsAppUpdateCustomer}
                </Link>
              ) : null}
              <Button
                onClick={() => {
                  setWhatsappPrompt(false);
                  void openWhatsApp(true);
                }}
              >
                {he.quoteWhatsAppOpenPicker}
              </Button>
            </div>
          </section>
        ) : null}
        {siteMismatchPending ? (
          <section className="ops-card flex flex-col gap-3 p-4">
            <p className="text-sm font-semibold">{he.quoteCustomerPickerTitle}</p>
            <p className="text-sm text-fg-muted">{he.quoteCustomerSiteMismatch}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setSiteMismatchPending(null)}>
                {he.cancel}
              </Button>
              <Button
                onClick={() => {
                  if (siteMismatchPending) applyCustomerSelection(siteMismatchPending, { clearSite: true });
                }}
              >
                {he.quoteCustomerSiteMismatchConfirm}
              </Button>
            </div>
          </section>
        ) : null}
        {revokedToast ? <p className="text-sm text-success">{he.quoteRevokeLinkDone}</p> : null}
        {shareOutcome ? (
          <section className="ops-card flex flex-col gap-2 p-4" aria-live="polite">
            <p className="text-sm font-medium">{he.quoteShareOutcomeTitle}</p>
            <ul className="space-y-1 text-sm">
              {shareOutcome.linkCreated ? <li className="text-success">✓ {he.quoteShareOutcomeLink}</li> : null}
              {shareOutcome.pdfDownloaded ? <li className="text-success">✓ {he.quoteShareOutcomePdf}</li> : null}
              {shareOutcome.whatsappOpened ? (
                <li className="text-success">✓ {he.quoteShareOutcomeWhatsApp}</li>
              ) : null}
              {shareOutcome.popupBlocked ? <li className="text-danger">⚠ {he.quoteWhatsAppPopupBlocked}</li> : null}
            </ul>
            <p className="text-xs text-fg-muted">{he.quoteShareOutcomeNotSent}</p>
          </section>
        ) : null}
        {(justSent || live.status === "sent" || live.status === "viewed") && publicUrl ? (
          <QuoteSentHonesty publicUrl={publicUrl} customerName={selectedName} phoneDigits={customerPhone} />
        ) : null}
        {quoteLifecycleShowsBanner(live.status) ? (
          <QuoteLifecycleBanner
            quote={live}
            linkedProject={linkedProject}
            canCreateProject={canCreateProject}
          />
        ) : null}

        <div className="cpq-stage-mobile-chrome lg:hidden" aria-live="polite">
          <p className="cpq-stage-mobile-index">
            {he.cpqStageOf(quoteWorkspaceStepIndex(activeStep) + 1, QUOTE_WORKSPACE_STEPS.length)}
          </p>
          <p className="cpq-stage-mobile-title">
            {activeStep === "details"
              ? he.cpqWorkflowDetails
              : activeStep === "items"
                ? he.cpqWorkflowContent
                : activeStep === "pricing"
                  ? he.cpqWorkflowPricing
                  : he.cpqStepReview}
          </p>
        </div>

        <QuoteStagePanel step="details" activeStep={activeStep} className="cpq-stage-details">
        <QuoteContextBar
          expanded={detailsExpanded || replacingCustomer || !draft.customer_id}
          onToggle={() => setDetailsExpanded((v) => !v)}
          accordionOpen={contextAccordionOpen}
          onAccordionToggle={() => setContextAccordionOpen((v) => !v)}
          customerName={selectedName || null}
          customerKind={customerKind}
          customerPhone={customerPhoneDisplay || null}
          siteName={selectedSite?.name || live.site_name}
          siteAddress={selectedSiteAddress || null}
          validUntil={draft.valid_until || null}
          projectName={draft.project_name || live.project_name || null}
          canChangeCustomer={canEdit && Boolean(draft.customer_id)}
          onChangeCustomer={() => {
            setReplacingCustomer(true);
            setCustomerEntryMode("choose");
          }}
        >
        <section id="cpq-zone-details" className="cpq-zone-context flex flex-col gap-4">
          <p id="quote-company" tabIndex={-1} className="sr-only">
            {companyName || he.quotePublicCompany}
          </p>

          {canCrm ? (
            draft.customer_id && selectedName && !replacingCustomer ? (
              <QuoteContextCard
                customerName={selectedName}
                customerKind={customerKind}
                customerPhone={customerPhoneDisplay}
                siteName={selectedSite?.name || live.site_name}
                siteAddress={selectedSiteAddress}
                canChange={canEdit}
                onChange={() => {
                  setReplacingCustomer(true);
                  setCustomerEntryMode("choose");
                }}
                canCreateSite={canEdit && canSitesCreate && !draft.site_id}
                onCreateSite={() => {
                  setProjectDetailsOpen(true);
                  window.setTimeout(() => document.getElementById("new-site-name")?.focus(), 50);
                }}
                siteFileLink={
                  draft.site_id && canSites ? (
                    <Link
                      to="/app/sites/$siteId"
                      params={{ siteId: draft.site_id }}
                      className="text-xs font-medium text-action hover:underline"
                    >
                      {he.cpqOpenSiteFile}
                    </Link>
                  ) : null
                }
                siteSlot={
                  canSites ? (
                    <Select
                      id="site_id"
                      label={he.quoteSite}
                      value={draft.site_id}
                      disabled={!canEdit || !draft.customer_id}
                      onChange={(ev) => {
                        const site = sitesQuery.data?.items.find((row) => row.id === ev.target.value);
                        const address = site?.address as { line?: string; formatted?: string } | undefined;
                        updateDraft({
                          site_id: ev.target.value,
                          project_name: site?.name || draft.project_name,
                          project_address: address?.line || address?.formatted || draft.project_address,
                        });
                      }}
                    >
                      <option value="">{he.quoteSitePlaceholder}</option>
                      {(sitesQuery.data?.items ?? []).map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                    </Select>
                  ) : undefined
                }
              />
            ) : (
              <div className="cpq-customer-entry flex flex-col gap-3">
                {!draft.customer_id && customerEntryMode === "choose" ? (
                  <QuoteContextCard unassigned />
                ) : null}
                {replacingCustomer && customerEntryMode === "choose" ? (
                  <p className="text-sm font-semibold text-fg">{he.quoteCustomerPickerTitle}</p>
                ) : null}

                {customerEntryMode === "choose" ? (
                  <div className="cpq-customer-mode-chooser" role="group" aria-label={he.quoteCustomer}>
                    <button
                      type="button"
                      className="cpq-customer-mode-btn"
                      onClick={() => setCustomerEntryMode("search")}
                    >
                      {he.workflowExistingCustomer}
                    </button>
                    {canCrmCreate ? (
                      <button
                        type="button"
                        className="cpq-customer-mode-btn is-secondary"
                        onClick={() => {
                          setCustomerEntryMode("create");
                          window.setTimeout(() => document.getElementById("new-customer-name")?.focus(), 50);
                        }}
                      >
                        {he.workflowNewCustomer}
                      </button>
                    ) : null}
                    {replacingCustomer && draft.customer_id ? (
                      <button
                        type="button"
                        className="cpq-customer-mode-back"
                        onClick={() => {
                          setReplacingCustomer(false);
                          setCustomerEntryMode("choose");
                        }}
                      >
                        {he.workflowBack}
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {customerEntryMode === "search" ? (
                  <>
                    <p className="text-xs text-fg-muted">{he.quoteCustomerPickerHint}</p>
                    <CustomerSelector
                      onPick={(customer) => {
                        pickCustomer({ id: customer.id, name: customer.name });
                      }}
                      onBack={() => {
                        if (draft.customer_id && replacingCustomer) {
                          setReplacingCustomer(false);
                          setCustomerEntryMode("choose");
                        } else {
                          setCustomerEntryMode("choose");
                        }
                      }}
                      onCreateNew={
                        canCrmCreate
                          ? () => {
                              setCustomerEntryMode("create");
                              window.setTimeout(() => document.getElementById("new-customer-name")?.focus(), 50);
                            }
                          : undefined
                      }
                    />
                  </>
                ) : null}

                {customerEntryMode === "create" && canEdit && canCrmCreate ? (
                  <div className="cpq-customer-create-panel flex flex-col gap-3">
                    <p className="text-sm font-semibold text-fg">{he.workflowNewCustomer}</p>
                    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                      <Input
                        id="new-customer-name"
                        label={he.quoteCustomerName}
                        value={newCustomer.display_name}
                        onChange={(ev) => setNewCustomer((p) => ({ ...p, display_name: ev.target.value }))}
                      />
                      <Input
                        id="new-customer-phone"
                        label={he.quoteCustomerCreatePhone}
                        value={newCustomer.phone}
                        onChange={(ev) => setNewCustomer((p) => ({ ...p, phone: ev.target.value }))}
                      />
                      <Input
                        id="new-customer-email"
                        label={he.quoteCustomerEmail}
                        value={newCustomer.email}
                        onChange={(ev) => setNewCustomer((p) => ({ ...p, email: ev.target.value }))}
                      />
                      <Button
                        variant="secondary"
                        disabled={!newCustomer.display_name.trim()}
                        onClick={async () => {
                          try {
                            const created = await api.createCustomer(workspaceId, {
                              display_name: newCustomer.display_name.trim(),
                              email: newCustomer.email.trim() || undefined,
                              phone: newCustomer.phone.trim() || undefined,
                            });
                            setNewCustomer({ display_name: "", email: "", phone: "" });
                            setQuotaNotice(null);
                            pickCustomer({ id: created.id, name: created.display_name });
                          } catch (err) {
                            const notice = planQuotaNotice(err, planKey);
                            setQuotaNotice(notice);
                            setFormError(
                              notice
                                ? null
                                : (err instanceof ApiClientError ? err.message : he.customersError),
                            );
                          }
                        }}
                      >
                        {he.quoteCustomerCreate}
                      </Button>
                    </div>
                    <button type="button" className="cpq-customer-mode-back" onClick={() => setCustomerEntryMode("choose")}>
                      {he.workflowBack}
                    </button>
                  </div>
                ) : null}
              </div>
            )
          ) : null}

          {canLeads ? (
            <Select
              id="lead_id"
              label={he.quoteLead}
              value={draft.lead_id}
              disabled={!canEdit}
              onChange={(ev) => updateDraft({ lead_id: ev.target.value })}
            >
              <option value="">{he.quoteLeadNone}</option>
              {(leadsQuery.data?.items ?? []).map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title}
                </option>
              ))}
            </Select>
          ) : null}

          {linkedLead ? (
            <LeadRequirementsCard
              lead={linkedLead}
              onBuildSystem={
                canEdit && canCatalog
                  ? () => {
                      setSystemBuilderFocusKey(null);
                      deferRouteRef.current = true;
                      setSystemBuilderOpen(true);
                    }
                  : undefined
              }
            />
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input id="title" label={he.quoteNameOptional} value={draft.title} disabled={!canEdit} onChange={(ev) => updateDraft({ title: ev.target.value })} />
            <Input id="valid_until" label={he.quoteValidUntil} type="date" value={draft.valid_until} disabled={!canEdit} onChange={(ev) => updateDraft({ valid_until: ev.target.value })} />
          </div>

          <Input id="project_name" label={he.quoteProjectName} value={draft.project_name} disabled={!canEdit} onChange={(ev) => updateDraft({ project_name: ev.target.value })} />

          <div className="cpq-disclosure">
            <Button type="button" variant="ghost" onClick={() => setProjectDetailsOpen((v) => !v)}>
              {projectDetailsOpen ? "▾" : "▸"} {he.cpqProjectMore}
            </Button>
            {projectDetailsOpen ? (
              <div className="mt-3 grid gap-3">
                {canEdit && canSitesCreate && draft.customer_id ? (
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                    <Input id="new-site-name" label={he.quoteSiteName} value={newSite.name} onChange={(ev) => setNewSite((p) => ({ ...p, name: ev.target.value }))} />
                    <Input id="new-site-address" label={he.quoteSiteAddress} value={newSite.address} onChange={(ev) => setNewSite((p) => ({ ...p, address: ev.target.value }))} />
                    <Button
                      variant="secondary"
                      disabled={!newSite.name.trim()}
                      onClick={async () => {
                        const created = await api.createSite(workspaceId, {
                          customer_id: draft.customer_id,
                          name: newSite.name.trim(),
                          address: newSite.address.trim() ? { line: newSite.address.trim() } : undefined,
                        });
                        const address = newSite.address.trim();
                        setNewSite({ name: "", address: "" });
                        updateDraft({
                          site_id: created.id,
                          project_name: created.name,
                          project_address: address || draft.project_address,
                        });
                        void queryClient.invalidateQueries({ queryKey: ["cpq-sites", workspaceId, draft.customer_id] });
                      }}
                    >
                      {he.quoteSiteCreate}
                    </Button>
                  </div>
                ) : null}
                <Input id="project_address" label={he.quoteProjectAddress} value={draft.project_address} disabled={!canEdit} onChange={(ev) => updateDraft({ project_address: ev.target.value })} />
                <Textarea id="summary" label={he.quoteSummary} value={draft.summary} disabled={!canEdit} onChange={(ev) => updateDraft({ summary: ev.target.value })} />
                <Textarea id="key_points" label={he.quoteKeyPoints} value={draft.key_points} disabled={!canEdit} onChange={(ev) => updateDraft({ key_points: ev.target.value })} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    id="discount_amount"
                    label={he.quoteDiscountAmountIls}
                    value={draft.discount_amount}
                    disabled={!canEdit}
                    onChange={(ev) => updateDraft({ discount_amount: ev.target.value, discount_percent: "" })}
                  />
                  <Input
                    id="discount_percent"
                    label={he.quoteDiscountPercentLabel}
                    value={draft.discount_percent}
                    disabled={!canEdit}
                    onChange={(ev) => updateDraft({ discount_percent: ev.target.value, discount_amount: "" })}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {canCatalog ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  id="template_id"
                  label={he.quoteTemplate}
                  value={draft.template_id}
                  disabled={!canEdit}
                  onFocus={() => setTemplatesReady(true)}
                  onChange={(ev) => {
                    setTemplatesReady(true);
                    updateDraft({ template_id: ev.target.value });
                  }}
                >
                  <option value="">{he.quoteTemplateNone}</option>
                  {templateOptions.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name_he}
                    </option>
                  ))}
                </Select>
              </div>
              {canEdit ? (
                <Button
                  variant="secondary"
                  disabled={!draft.template_id || !templateOptions.some((row) => row.id === draft.template_id)}
                  loading={applyTemplate.isPending}
                  onClick={() => applyTemplate.mutate(draft.template_id)}
                >
                  {he.quoteApplyTemplate}
                </Button>
              ) : null}
              {canOverridePrice && live.id ? (
                <div className="relative">
                  <Button variant="ghost" onClick={() => setTemplateMenuOpen((v) => !v)}>
                    {he.cpqTemplateActions}
                  </Button>
                  {templateMenuOpen ? (
                    <div className="cpq-overflow-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          saveAsTemplate.mutate();
                          setTemplateMenuOpen(false);
                        }}
                      >
                        {he.cpqSaveAsTemplate}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          saveAsPackage.mutate();
                          setTemplateMenuOpen(false);
                        }}
                      >
                        {he.cpqSaveAsPackage}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
        </QuoteContextBar>

        {showTemplateFastPath ? (
          <TemplateFastPath
            templates={templateOptions.map((row) => ({ id: row.id, name_he: row.name_he }))}
            selectedId={fastPathTemplateId}
            onSelect={(templateId) => {
              setFastPathTemplateId(templateId);
              updateDraft({ template_id: templateId });
            }}
            onApply={(templateId) => {
              if (applyTemplate.isPending) return;
              updateDraft({ template_id: templateId });
              applyTemplate.mutate(templateId);
            }}
            applying={applyTemplate.isPending}
            disabled={!canEdit}
          />
        ) : null}
        {stageNavFooter}
        </QuoteStagePanel>

        <QuoteStagePanel
          step={["items", "pricing"]}
          activeStep={activeStep}
          className={`cpq-stage-composition${activeStep === "pricing" ? " is-pricing-emphasis" : " is-planning-emphasis"}`}
        >
        <QuoteAlternativesBar
          currency={currency}
          alternatives={alternatives}
          activeAlternativeId={activeAlternativeId}
          canEdit={canEdit}
          canViewCost={canViewCost}
          enabling={enableAlternatives.isPending}
          generating={generateCctvAlternatives.isPending}
          onEnable={() => enableAlternatives.mutate()}
          onGenerateCctv={() => generateCctvAlternatives.mutate()}
          onSelect={setActiveAlternativeId}
          onMarkRecommended={(id) => markRecommendedAlternative.mutate(id)}
          alternativesUpgradeLocked={!planHasCapability(planKey, "quotes.alternatives")}
          workspaceId={workspaceId}
        />
        {live.id ? (
          <QuoteSiteTourPhotos workspaceId={workspaceId} quoteId={live.id} canEdit={canEdit} />
        ) : null}
        <QuoteLinesPanel
          items={itemsForActiveAlternative}
          sections={live.sections ?? []}
          sectionsBreakdown={live.sections_breakdown ?? []}
          currency={currency}
          canEdit={canEdit}
          canViewCost={canViewCost}
          marginMinimum={Number(live.margin_minimum ?? 15)}
          canCatalog={canCatalog}
          catalogQ={catalogQ}
          onCatalogQ={setCatalogQ}
          catalogResults={catalogResults}
          catalogLoading={catalogQuery.isFetching}
          debouncedCatalogQ={debouncedCatalogQ}
          addPending={addItem.isPending}
          workspaceMode={activeStep === "pricing" ? "pricing" : "planning"}
          onGoToPlanning={() => goToStep("items")}
          quoteDiscountAmount={draft.discount_amount}
          quoteDiscountPercent={draft.discount_percent}
          onQuoteDiscountAmount={(value) => updateDraft({ discount_amount: value, discount_percent: "" })}
          onQuoteDiscountPercent={(value) => updateDraft({ discount_percent: value, discount_amount: "" })}
          validUntil={draft.valid_until}
          onValidUntil={(value) => updateDraft({ valid_until: value })}
          plannedEngineeringByPackage={plannedEngineeringByPackage}
          onResolvePlanned={(packageName) => {
            const key = componentKeyFromPlannedPackage(packageName);
            setSystemBuilderFocusKey(key);
            deferRouteRef.current = true;
            setSystemBuilderOpen(true);
          }}
          onOpenSystemBuilder={
            canEdit && canCatalog && activeStep === "items"
              ? () => {
                  setSystemBuilderFocusKey(null);
                  deferRouteRef.current = true;
                  setSystemBuilderOpen(true);
                }
              : undefined
          }
          onOpenAddSystem={canEdit && activeStep === "items" ? () => setSystemPickerOpen(true) : undefined}
          onOpenQuickAdd={canEdit && activeStep === "items" ? () => setQuickAddOpen(true) : undefined}
          onAddSection={canEdit && activeStep === "items" ? () => addSection.mutate() : undefined}
          onRenameSection={persistSectionName}
          onPatchSectionDiscount={
            canEdit
              ? (sectionId, body) => patchSection.mutate({ sectionId, body })
              : undefined
          }
          onToggleSection={(sectionId, collapsed) => patchSection.mutate({ sectionId, body: { collapsed } })}
          onDuplicateSection={
            activeStep === "items" ? (sectionId) => duplicateSection.mutate(sectionId) : undefined
          }
          onDeleteSection={
            activeStep === "items" ? (sectionId) => deleteSection.mutate(sectionId) : undefined
          }
          onAdd={(body) => addItem.mutate(body)}
          onPersistLine={persistQuoteLine}
          onDelete={handleDeleteItem}
          onReorder={handleReorderItem}
        />
        {stageNavFooter}
        </QuoteStagePanel>

        <QuoteStagePanel step="review" activeStep={activeStep} className="cpq-stage-review">
          <section className="cpq-content-panel cpq-content-kai flex flex-col gap-4 p-5" aria-label={he.cpqStepReview}>
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-fg">{he.cpqStepReview}</h2>
              <p className="mt-1 text-sm text-fg-muted">{he.cpqSubmitReviewHint}</p>
            </div>
            <div className="grid gap-3">
              <Textarea id="payment_terms" label={he.quotePaymentTerms} value={draft.payment_terms} disabled={!canEdit} onChange={(ev) => updateDraft({ payment_terms: ev.target.value })} />
              <Textarea id="warranty" label={he.quoteWarranty} value={draft.warranty} disabled={!canEdit} onChange={(ev) => updateDraft({ warranty: ev.target.value })} />
              <Textarea id="general_terms" label={he.quoteGeneralTerms} value={draft.general_terms} disabled={!canEdit} onChange={(ev) => updateDraft({ general_terms: ev.target.value })} />
              <Textarea id="customer_notes" label={he.quoteNotesCombined} value={draft.customer_notes} disabled={!canEdit} onChange={(ev) => updateDraft({ customer_notes: ev.target.value })} />
              <Textarea id="internal_notes" label={he.quoteInternalNotes} value={draft.internal_notes} disabled={!canEdit} onChange={(ev) => updateDraft({ internal_notes: ev.target.value })} />
            </div>
            <div id="cpq-validation" className="flex flex-col gap-3">
              <UnifiedReadiness
                percent={readiness.percent}
                items={readinessItems}
                canSend={canSendNow}
                highlightIssues={readinessHighlight}
                showDetails
                onSelectItem={(item) => focusReadinessField(item.field)}
              />
              {!isDesktopLayout ? (
                <section className="cpq-summary-compact" aria-label={he.cpqStageCompactTotal}>
                  <span className="cpq-summary-compact-label">{he.cpqStageCompactTotal}</span>
                  <span className="cpq-summary-compact-value ltr-meta" dir="ltr">
                    {formatMoney(displayTotals.total_gross, currency)}
                  </span>
                </section>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <DisabledReason reason={previewDisabled ? previewDisabledReason : undefined}>
                <Button type="button" variant="secondary" disabled={previewDisabled} onClick={() => void goCustomerView()}>
                  {he.cpqCustomerView}
                </Button>
              </DisabledReason>
            </div>
          </section>
          {stageNavFooter}
        </QuoteStagePanel>
      </div>

      {isDesktopLayout ? (
        <QuoteSidebar className="cpq-workspace-sidebar-desktop flex h-fit flex-col gap-3">
          {sidebarPanel}
          {sidebarSubmitFooter}
        </QuoteSidebar>
      ) : (
        <QuoteMobileSheet
          open={mobileSheetOpen}
          onOpenChange={setMobileSheetOpen}
          totalLabel={formatMoney(displayTotals.total_gross, currency)}
          compactHandle
        >
          {sidebarPanel}
        </QuoteMobileSheet>
      )}

      {!isDesktopLayout ? (
        <>
          <QuoteMobileActionsBar
            totalLabel={formatMoney(displayTotals.total_gross, currency)}
            readinessPercent={readiness.percent}
            canSendNow={canSendNow}
            statusLabel={statusDisplayLabel}
            canEdit={canEdit}
            previewDisabled={previewDisabled}
            previewDisabledReason={previewDisabledReason}
            onPreview={() => void goCustomerView()}
            onAdd={() => {
              if (activeStep === "pricing" || activeStep === "review") {
                goToStep("items");
                return;
              }
              setMobileMenuOpen(false);
              setMobileAddOpen(true);
            }}
            primaryCtaLabel={
              activeStep === "items"
                ? he.cpqStageNextToPricingShort
                : activeStep === "pricing"
                  ? he.cpqStageNextToReviewShort
                  : lifecyclePrimary.kind === "send" && primaryCtaLabel
                    ? he.cpqSendForApprovalShort
                    : primaryCtaLabel
            }
            primaryCtaDisabled={
              activeStep === "items" || activeStep === "pricing"
                ? !adjacentQuoteWorkspaceStep(activeStep, 1)
                : primaryCtaDisabled
            }
            primaryCtaLoading={
              activeStep === "items" || activeStep === "pricing"
                ? false
                : lifecyclePrimary.kind === "revise"
                  ? revise.isPending
                  : lifecyclePrimaryIsProjectAction
                    ? createProject.isPending
                    : false
            }
            primaryCtaTitle={
              activeStep === "items" || activeStep === "pricing"
                ? undefined
                : (lifecyclePrimary.title ??
                  (lifecyclePrimary.kind === "send" && !canSendNow
                    ? he.cpqSendBlockedHint(Math.max(missingCompleteness, 1))
                    : undefined))
            }
            onPrimaryCta={() => {
              if (activeStep === "items" || activeStep === "pricing") {
                goAdjacentStage(1);
                return;
              }
              runPrimaryCta();
            }}
            showPrimaryCta={
              activeStep === "items" || activeStep === "pricing"
                ? true
                : Boolean(primaryCtaLabel && (lifecyclePrimary.kind !== "send" || canSend))
            }
            overflowOpen={mobileMenuOpen}
            onOverflowToggle={() => {
              setMobileAddOpen(false);
              setMoreOpen(false);
              setMobileMenuOpen((v) => !v);
            }}
            overflowRef={mobileMenuRef}
            overflowMenu={moreMenuPanel("mobile")}
            onOpenSummary={() => setMobileSheetOpen(true)}
          />
          <QuoteMobileAddMenu
            open={mobileAddOpen}
            onClose={() => setMobileAddOpen(false)}
            onPick={handleMobileAddPick}
            canEdit={canEdit}
            canCatalog={canEdit && canCatalog}
          />
        </>
      ) : null}

      {livePreviewOpen ? (
        <aside className="cpq-live-preview-pane xl:sticky xl:top-28" aria-label={he.cpqLivePreview}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wide text-fg-muted">{he.cpqLivePreview}</p>
            <Button variant="ghost" onClick={() => setLivePreviewOpen(false)}>
              {he.cpqLivePreviewHide}
            </Button>
          </div>
          <div className="origin-top scale-[0.72] sm:scale-[0.8]">
            <QuoteDocument quote={liveDocument} showStatus={false} />
          </div>
        </aside>
      ) : null}

      <QuoteQuickAdd
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setQuickCatalogKind(null);
          setQuickCatalogQ("");
        }}
        onAction={handleQuickAddAction}
        catalogResults={(quickCatalogQuery.data?.items ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          selling_price: p.selling_price ?? p.list_price,
          category_path: p.category_path,
          manufacturer: p.manufacturer,
          kind: p.kind,
          image_url: catalogProductImageUrl(p),
        }))}
        recentResults={(quickRecentCatalogQuery.data?.items ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          selling_price: p.selling_price ?? p.list_price,
          category_path: p.category_path,
          manufacturer: p.manufacturer,
          kind: p.kind,
          image_url: catalogProductImageUrl(p),
        }))}
        catalogLoading={quickCatalogQuery.isFetching || quickRecentCatalogQuery.isFetching}
        onCatalogQuery={setQuickCatalogQ}
        catalogKind={quickCatalogKind}
        onPickCatalog={(productId) => {
          const product =
            quickCatalogQuery.data?.items.find((p) => p.id === productId) ??
            quickRecentCatalogQuery.data?.items.find((p) => p.id === productId);
          const isService = product?.kind === "service" || quickCatalogKind === "service";
          goToStep("items");
          addItem.mutate({
            product_id: productId,
            item_type: isService ? "labor" : product?.item_type || "catalog",
            qty: 1,
          });
          setQuickCatalogKind(null);
        }}
        canCatalog={canCatalog}
        canSystem={canEdit && canCatalog}
        catalogEmpty={catalogIsEmpty}
        onOpenCatalog={() => {
          void navigate({ to: "/app/catalog" });
        }}
      />

      <QuoteShareDialog
        open={shareOpen}
        url={publicUrl}
        customerName={selectedName || undefined}
        onClose={() => setShareOpen(false)}
        whatsappDisabled={!whatsappPhoneOk || !planHasCapability(planKey, "comms.whatsapp")}
        whatsappUpgradeLocked={!planHasCapability(planKey, "comms.whatsapp")}
        workspaceId={workspaceId}
        onWhatsApp={
          planHasCapability(planKey, "comms.whatsapp")
            ? () => {
                setShareOpen(false);
                void openWhatsApp();
              }
            : undefined
        }
      />

      <ProjectFromQuoteDialog
        open={projectDialog}
        onClose={() => {
          if (createProject.isPending) return;
          setProjectDialog(false);
          setProjectError(null);
        }}
        mode={linkedProject ? "exists" : "create"}
        quoteNumber={live.number}
        projectId={linkedProject?.id}
        siteId={live.site_id || draft.site_id || undefined}
        sites={(sitesQuery.data?.items ?? []).map((site) => ({
          id: site.id,
          name: site.name,
          address: typeof site.address === "string" ? site.address : null,
        }))}
        selectedSiteId={projectSitePick}
        onSiteChange={setProjectSitePick}
        creating={createProject.isPending}
        error={projectError}
        onCreate={(siteId) => {
          if (!live.site_id && siteId) createProject.mutate(siteId);
          else createProject.mutate(undefined);
        }}
      />

      <SystemPickerModal
        open={systemPickerOpen}
        onClose={() => {
          if (applySystem.isPending) return;
          setSystemPickerOpen(false);
        }}
        systems={systemsQuery.data?.items ?? []}
        loading={systemsQuery.isFetching}
        error={systemsQuery.isError ? he.quotesError : null}
        applyingId={applyingSystemId}
        onApply={(systemId) => {
          if (applySystem.isPending) return;
          applySystem.mutate(systemId);
        }}
      />

      <TemplateApplyModal
        open={templateApplyOpen}
        onClose={() => {
          if (applyTemplate.isPending) return;
          setTemplateApplyOpen(false);
        }}
        templates={templateOptions}
        loading={templatesQuery.isFetching}
        error={templatesQuery.isError ? he.quotesError : null}
        applyingId={applyingTemplatePickId}
        onApply={(templateId) => {
          if (applyTemplate.isPending) return;
          setApplyingTemplatePickId(templateId);
          applyTemplate.mutate(templateId);
        }}
      />

      <SystemBuilderDrawer
        open={systemBuilderOpen}
        onClose={() => {
          if (buildSystemApplying) return;
          setSystemBuilderOpen(false);
          setSystemBuilderFocusKey(null);
          setBuildSystemApplyError(null);
          goToStep("items");
          releaseDeferredRoute();
        }}
        workspaceId={workspaceId}
        quoteId={live.id || null}
        ensureQuoteId={async () => {
          const row = await createOnce();
          commitRoute(row.id);
          return row.id;
        }}
        api={api}
        lead={linkedLead}
        customerName={selectedName || live.customer_name || null}
        siteName={selectedSite?.name || live.site_name || null}
        focusComponentKey={systemBuilderFocusKey}
        applying={buildSystemApplying}
        applyError={buildSystemApplyError}
        recovery={buildSystemRecovery}
        onClearRecovery={() => setBuildSystemRecovery(null)}
        onApply={(lines, opts) => applyCctvBuildLines(lines, opts)}
        onApplyPlanned={(planned, quote) => applyCctvPlannedLines(planned, quote)}
        onAppliedQuote={(quote) => {
          applyRow(quote);
          commitRoute(quote.id);
          setBuildSystemRecovery(null);
          setBuildSystemApplyError(null);
          setBuildSystemLastFingerprint(null);
          // Do not close drawer — success confirmation stays visible until user chooses.
        }}
      />
    </div>
  );
}

