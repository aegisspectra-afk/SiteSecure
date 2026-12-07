export type ApiErrorBody = {
  error: { code: string; message: string; details?: Record<string, unknown> };
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const API_UNAVAILABLE_HE = "לא ניתן להתחבר לשרת. Onboarding דורש FastAPI זמין.";
export const ROUTE_NOT_FOUND_HE = "הנתיב לא נמצא בשרת (ייתכן שגרסת ה-API ישנה).";

/** Map FastAPI/Site Secure error JSON (or Starlette `{detail}`) into ApiClientError fields. */
export function apiErrorFromBody(
  status: number,
  body: unknown,
): { code: string; message: string; details: Record<string, unknown> } {
  const obj = (body && typeof body === "object" ? body : {}) as ApiErrorBody & {
    detail?: unknown;
  };
  if (obj.error?.code || obj.error?.message) {
    return {
      code: obj.error?.code ?? "BUSINESS_RULE",
      message: obj.error?.message ?? API_UNAVAILABLE_HE,
      details: obj.error?.details ?? {},
    };
  }
  // Unmatched routes / HTTPException from Starlette: {"detail":"Not Found"}
  if (typeof obj.detail === "string" && obj.detail.trim()) {
    if (status === 404) {
      return { code: "NOT_FOUND", message: ROUTE_NOT_FOUND_HE, details: { detail: obj.detail } };
    }
    return {
      code: status === 401 ? "UNAUTHENTICATED" : "BUSINESS_RULE",
      message: obj.detail,
      details: { detail: obj.detail },
    };
  }
  if (status === 404 || status === 405) {
    return { code: "API_UNAVAILABLE", message: API_UNAVAILABLE_HE, details: {} };
  }
  return { code: "BUSINESS_RULE", message: API_UNAVAILABLE_HE, details: {} };
}

export async function parseApiResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) {
    throw new ApiClientError(
      res.status,
      res.status === 405 || res.status === 404 ? "API_UNAVAILABLE" : "BUSINESS_RULE",
      API_UNAVAILABLE_HE,
    );
  }
  let json: T | ApiErrorBody;
  try {
    json = JSON.parse(text) as T | ApiErrorBody;
  } catch {
    throw new ApiClientError(res.status, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
  }
  if (!res.ok) {
    const mapped = apiErrorFromBody(res.status, json);
    throw new ApiClientError(res.status, mapped.code, mapped.message, mapped.details);
  }
  return json as T;
}

export type OnboardingStepDraftId =
  | "profile"
  | "workspace"
  | "business_vat"
  | "payment_terms"
  | "catalog"
  | "first_customer"
  | "first_quote";

export type OnboardingDraft = {
  step?: OnboardingStepDraftId;
  full_name?: string;
  workspace_id?: string;
  workspace_name?: string;
  business_type?: string;
  specialties?: string[];
  team_size?: string | number;
  vat_percent?: number;
  timezone?: string;
  payment_terms?: string;
  intended_plan_key?: string;
  intended_extra_seats?: number;
  idempotency_key?: string;
  customer_id?: string;
  catalog_imported?: boolean;
  /** Onboarding opt-in for SS-* starter catalog. */
  catalog_choice?: "with_catalog" | "without_catalog";
  skipped_steps?: string[];
  preferences?: Record<string, unknown>;
  updated_at?: string;
};

export type WorkspaceOnboardingMetadata = {
  step?: "business_vat" | "payment_terms" | "catalog" | "first_customer" | "first_quote";
  specialties?: string[];
  team_size?: string | number;
  payment_terms_saved?: boolean;
  catalog_imported?: boolean;
  catalog_count?: number;
  catalog_choice?: "with_catalog" | "without_catalog";
  first_customer_id?: string;
  first_quote_id?: string;
  skipped_steps?: string[];
  intended_plan_key?: string;
  intended_extra_seats?: number;
  preferences?: Record<string, unknown>;
  updated_at?: string;
  completed_at?: string;
  completed_by?: string;
};

export type SessionMembership = {
  workspace_id: string;
  workspace_name: string;
  workspace_status: string;
  role_key: string;
  workspace_role_key?: string | null;
  technician_code: string | null;
  program_type: string | null;
  plan_key: string;
  features: string[];
  permissions?: string[];
  onboarding_completed?: boolean;
  onboarding_completed_at?: string | null;
  onboarding_metadata?: WorkspaceOnboardingMetadata;
  is_beta?: boolean;
  beta_program?: string | null;
  /** DEMO-6: demo workspace — banner + hide SSP/Workforce/knowledge/portal. */
  is_demo?: boolean;
};

export type SessionResponse = {
  user_id: string;
  email: string | null;
  profile: {
    id: string;
    full_name: string;
    phone: string | null;
    locale: string;
    last_workspace_id: string | null;
    recognition_badges?: string[];
    onboarding_draft?: OnboardingDraft;
  } | null;
  memberships: SessionMembership[];
  has_workspace: boolean;
  is_platform_admin?: boolean;
  platform_role?: string | null;
};

export type WorkspaceOut = {
  id: string;
  name: string;
  status: string;
  timezone: string | null;
  vat_percent: number | null;
  business_type?: string | null;
  onboarding_completed?: boolean;
  onboarding_completed_at?: string | null;
  onboarding_metadata?: WorkspaceOnboardingMetadata;
  is_beta?: boolean;
  beta_program?: string | null;
  beta_enrolled_at?: string | null;
};

export type ProductEntitlement = {
  feature_key: string;
  eligible: boolean;
  enabled: boolean;
  override_enabled: boolean | null;
  toggleable: boolean;
};

export type WorkspaceProductsResponse = {
  workspace_id: string;
  plan_key: string;
  products: ProductEntitlement[];
};

export type PlatformHomeProduct = {
  id: string;
  title: string;
  description: string;
  status: string;
  entry_path: string;
};

export type PlatformHomeResponse = {
  user: {
    id: string;
    email?: string | null;
    full_name: string;
    locale: string;
    is_platform_admin: boolean;
  };
  active_workspace_id: string | null;
  workspaces: Array<{
    id: string;
    name: string;
    role_key: string;
    plan_key: string;
    can_manage_workspace: boolean;
  }>;
  products: PlatformHomeProduct[];
  links: {
    account_settings?: string | null;
    workspace_settings?: string | null;
    platform_admin?: string | null;
  };
};

export type ActiveWorkspaceResponse = {
  workspace_id: string;
  last_workspace_id: string;
};

export type FeedbackReport = {
  id: string;
  ticket_id: string;
  workspace_id: string;
  report_type: "bug" | "feature" | "general";
  severity: string;
  status: string;
  title: string;
  body: string;
  page_url?: string | null;
  created_at: string;
  is_beta?: boolean;
  user_id?: string;
  user_agent?: string | null;
  viewport?: string | null;
  role_key?: string | null;
  plan_key?: string | null;
  screenshot_url?: string | null;
  internal_notes?: string | null;
  updated_at?: string;
};

export type FeatureFlag = {
  id: string;
  name: string;
  description?: string | null;
  enabled_for_beta: boolean;
  enabled_for_production: boolean;
  enabled?: boolean;
  updated_at?: string;
};

export type AdminOrganization = {
  id: string;
  name: string;
  status: string;
  is_beta: boolean;
  beta_program: string | null;
  beta_enrolled_at: string | null;
  created_at?: string;
  plan_key?: string | null;
  subscription_status?: string | null;
  subscription_source?: string | null;
  subscription_period_end?: string | null;
  subscription_note?: string | null;
};

export type SubscriptionAllocationLogEntry = {
  id: string;
  actor_user_id?: string | null;
  note?: string | null;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  created_at?: string;
};

export type WorkspaceSubscriptionAdmin = {
  id: string;
  workspace_id: string;
  plan_key: string;
  status: string;
  source?: string | null;
  override_expires_at?: string | null;
  override_reason?: string | null;
  current_period_end?: string | null;
  extra_seats?: number;
  locked_price_ils_before_vat?: number | null;
  created_at?: string;
  updated_at?: string;
};

export type AdminWorkspaceSubscriptionResponse = {
  subscription: WorkspaceSubscriptionAdmin;
  audit_log: SubscriptionAllocationLogEntry[];
};

export type BillingUpgradeRequest = {
  id: string;
  workspace_id: string;
  workspace_name?: string | null;
  user_id?: string;
  email?: string | null;
  full_name?: string | null;
  current_plan_key?: string;
  target_plan_key?: string | null;
  message?: string | null;
  requested_extra_seats?: number;
  estimated_monthly_ils_before_vat?: number | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  status: "pending" | "contacted" | "closed";
  internal_note?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type BetaParticipantStatus =
  | "invited"
  | "registered"
  | "activated"
  | "active"
  | "paused"
  | "exited";

export type BetaParticipant = {
  id: string;
  user_id: string;
  workspace_id: string;
  cohort: string | null;
  status: BetaParticipantStatus;
  invited_at?: string | null;
  registered_at?: string | null;
  activated_at?: string | null;
  joined_at?: string | null;
  paused_at?: string | null;
  exited_at?: string | null;
  internal_note?: string | null;
  created_at?: string;
  updated_at?: string;
  email?: string | null;
  full_name?: string | null;
  role_key?: string | null;
  workspace_name?: string | null;
  recognition_badges?: string[];
};

export type MarketingBetaSignupStatus = "new" | "contacted" | "closed";

export type MarketingBetaSignup = {
  id: string;
  full_name: string;
  phone: string;
  business_name: string;
  technician_count: string;
  trade_focus: string;
  source: string;
  status: MarketingBetaSignupStatus;
  internal_note?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type AdminUser = {
  id: string;
  email: string | null;
  full_name: string;
  is_platform_admin: boolean;
  platform_role?: string | null;
  recognition_badges?: string[];
  created_at: string;
  lifecycle_status?: "active" | "archived";
  archived_at?: string | null;
  archived_by?: string | null;
  archived_by_name?: string | null;
  archive_reason?: string | null;
  memberships: {
    workspace_id: string;
    workspace_name?: string | null;
    role_key: string;
    status?: string | null;
    is_beta?: boolean;
  }[];
  beta_participations?: BetaParticipant[];
};

export type AdminArchiveWorkspace = {
  id: string;
  name: string;
  archived_at: string;
  archive_batch: string;
  note?: string | null;
};

export type AdminArchiveProfile = {
  id: string;
  email?: string | null;
  full_name?: string | null;
  recognition_badges?: unknown;
  is_platform_admin?: boolean | null;
  created_at?: string | null;
  archived_at: string;
  archive_batch: string;
  snapshot?: Record<string, unknown> | null;
};

export type AdminArchiveSoftUser = {
  id: string;
  email?: string | null;
  full_name?: string | null;
  archived_at: string;
  archived_by?: string | null;
  archived_by_name?: string | null;
  archive_reason?: string | null;
  workspace_count?: number;
  important_roles?: string[];
  memberships?: AdminUser["memberships"];
  lifecycle_status?: "archived";
};

export type AdminArchiveResponse = {
  workspaces: AdminArchiveWorkspace[];
  profiles: AdminArchiveProfile[];
  soft_users?: AdminArchiveSoftUser[];
  counts: { workspaces: number; profiles: number; soft_users?: number };
};

export type AdminArchiveRestoreResult = {
  id: string;
  email: string;
  full_name: string;
  workspace_id: string;
  workspace_name?: string | null;
  role_key: string;
  recognition_badges?: string[];
  recovery_link?: string | null;
  message?: string;
};

export type AdminSummary = {
  organizations: number;
  beta_organizations: number;
  users: number;
  users_archived?: number;
  feedback_open: number;
  feedback_total: number;
  beta_participants_active?: number;
  beta_participants_total?: number;
  beta_workspaces_active?: number;
  founding_technicians?: number;
  invites_pending?: number;
  invites_expired?: number;
  invites_revoked?: number;
  invites_accepted?: number;
  invites_accepted_7d?: number;
  owner_invites_pending?: number;
  technician_invites_pending?: number;
  joined_7d?: number;
  funnel?: {
    beta_workspaces: number;
    owner_invites: number;
    owner_accepted: number;
    owner_pending: number;
  };
  attention?: AdminAttentionItem[];
  pending_invites?: AdminPendingInviteCard[];
  beta_workspaces?: AdminBetaWorkspaceCard[];
  open_feedback?: AdminFeedbackCard[];
  recent_activity?: AdminActivityItem[];
  system?: {
    api_ok: boolean;
    api_version?: string;
    app_env: string;
    backup_status: "unavailable" | "ok" | "failed";
    auth_status: "unknown" | "ok" | "degraded";
    web_status?: "unknown" | "ok";
    invite_flow_status?: "unknown" | "ok";
    quote_flow_status?: "unknown" | "ok";
  };
};

export type AdminAttentionItem = {
  id: string;
  kind: string;
  severity: "critical" | "high" | "medium" | "low" | string;
  title: string;
  detail?: string | null;
  href: string;
  created_at?: string | null;
};

export type AdminPendingInviteCard = {
  id: string;
  email: string;
  workspace_id: string;
  workspace_name?: string | null;
  role_key: string;
  status: AdminInviteStatus | string;
  created_at?: string | null;
  expires_at?: string | null;
  age_hours?: number;
};

export type AdminBetaWorkspaceCard = {
  id: string;
  name: string;
  status: string;
  created_at?: string | null;
  member_count: number;
  pending_invites: number;
  has_owner: boolean;
};

export type AdminFeedbackCard = {
  id: string;
  ticket_id?: string | null;
  title?: string | null;
  severity?: string | null;
  status?: string | null;
  workspace_id?: string | null;
  created_at?: string | null;
  is_beta?: boolean;
};

export type AdminActivityItem = {
  id: string;
  action?: string | null;
  created_at?: string | null;
  workspace_id?: string | null;
  actor_user_id?: string | null;
  summary?: string | null;
};

export type DashboardItem = {
  entity_type: string;
  entity_id: string;
  number: string;
  title_he: string;
  customer_name: string | null;
  site_name: string | null;
  site_id?: string | null;
  site_address?: string | null;
  customer_phone?: string | null;
  scheduled_for: string | null;
  scheduled_end?: string | null;
  status?: string | null;
  severity: "now" | "next" | "later" | "info";
  actions: string[];
  updated_at?: string | null;
};

export type AttentionGroup = {
  kind: string;
  label_he: string;
  count: number;
  items: DashboardItem[];
};

export type DashboardSummary = {
  quotes_draft: number;
  quotes_sent: number;
  quotes_viewed: number;
  quotes_approved: number;
  quotes_rejected: number;
  quotes_open: number;
  quotes_approved_value: number;
  quotes_open_value?: number;
  jobs_open: number;
  jobs_overdue: number;
  jobs_unassigned: number;
};

export type RecentQuote = {
  id: string;
  number: string;
  status: string;
  title?: string | null;
  customer_name: string | null;
  total_gross: number | null;
  updated_at: string;
};

export type BusinessChartSeries = {
  labels_he: string[];
  revenue: number[];
  quotes: number[];
};

export type BusinessChart = BusinessChartSeries & {
  daily?: BusinessChartSeries | null;
  revenue_change_percent?: number | null;
  quote_change?: number | null;
  conversion_change_percent?: number | null;
};

export type DashboardResponse = {
  home_variant: "ops" | "sales" | "today" | "observe";
  generated_at: string;
  attention: AttentionGroup[];
  today: { label_he: string; items: DashboardItem[] };
  /** DEMO-3.2: technician home only: assigned jobs with no date yet. */
  unscheduled?: { label_he: string; items: DashboardItem[] } | null;
  activity: { entity_type: string; entity_id: string; title_he: string; occurred_at: string }[];
  summary: DashboardSummary;
  recent_quotes: RecentQuote[];
  business_chart?: BusinessChart | null;
  /** Owner/administrator/manager only. */
  ops_board?: OpsBoard | null;
};

export type OpsTechnician = {
  user_id: string;
  /** Full name or email; "לא ידוע" when the member cannot be read. */
  name: string;
  jobs_today: number;
  in_progress: number;
  completed: number;
};

export type OpsBoard = {
  technicians: OpsTechnician[];
  jobs_today: number;
  unassigned_today: number;
  unassigned_open: number;
};

export type NotificationOut = {
  id: string;
  workspace_id: string;
  type: string;
  title: string;
  body?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  payload?: Record<string, unknown>;
  read_at?: string | null;
  created_at?: string | null;
};

export type NotificationPage = {
  items: NotificationOut[];
  next_cursor: string | null;
  unread_count: number;
};

export type UnreadNotificationCount = {
  unread_count: number;
};

export type NotificationPreference = {
  event_type: string;
  in_app: boolean;
  email: boolean;
  push: boolean;
};

export type NotificationPreferencesOut = {
  items: NotificationPreference[];
};

export type QuoteGap = {
  field: string;
  code: string;
  message: string;
  severity?: "critical" | "warning" | "info";
  action?: "fix" | "review" | "ignore";
};

export type QuoteSection = {
  id: string;
  quote_id?: string;
  name: string;
  sort_order: number;
  discount_type?: string;
  discount_value?: number;
  collapsed?: boolean;
};

export type QuoteOut = {
  id: string;
  workspace_id: string;
  number: string;
  status: string;
  customer_id: string | null;
  customer_name?: string | null;
  /** Read-only minimum about the quote's customer (any role that may open the quote). */
  customer_summary?: {
    id: string;
    display_name: string;
    type?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  site_id: string | null;
  site_name?: string | null;
  lead_id?: string | null;
  owner_user_id: string | null;
  title?: string | null;
  project_name?: string | null;
  project_address?: string | null;
  summary?: string | null;
  key_points?: string | null;
  warranty?: string | null;
  general_terms?: string | null;
  template_id?: string | null;
  payment_terms?: string | null;
  discount_type?: string | null;
  discount_value?: number | null;
  currency?: string;
  vat_percent?: number | null;
  total_gross?: number | null;
  subtotal_net?: number | null;
  vat_amount?: number | null;
  cost_total?: number | null;
  margin_amount?: number | null;
  margin_percent?: number | null;
  margin_status?: "healthy" | "warning" | "critical";
  margin_target?: number;
  margin_minimum?: number;
  margin_override_reason?: string | null;
  margin_override_at?: string | null;
  revise_reason?: string | null;
  /** Non-optional lines before section discounts (pricing.recalculate). */
  items_subtotal?: number | null;
  sections_breakdown?: QuoteSectionBreakdown[];
  lines_subtotal?: number | null;
  section_discount_amount?: number | null;
  quote_discount_amount?: number | null;
  optional_subtotal?: number | null;
  optional_vat_amount?: number | null;
  optional_total_gross?: number | null;
  optional_cost_total?: number | null;
  total_with_options_gross?: number | null;
  valid_until?: string | null;
  customer_notes?: string | null;
  internal_notes?: string | null;
  version?: number;
  sent_at?: string | null;
  viewed_at?: string | null;
  approved_at?: string | null;
  approved_name?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  public_url?: string | null;
  public_token?: string | null;
  validation?: { can_send: boolean; gaps: QuoteGap[] };
  archived_at?: string | null;
  archived_by?: string | null;
  deleted_at?: string | null;
  updated_at?: string;
  created_at?: string;
  items?: QuoteItemOut[];
  sections?: QuoteSection[];
  /** Present on some CPQ mutations (e.g. create section). */
  section?: QuoteSection;
};

export type QuoteItemOut = {
  id: string;
  quote_id: string;
  product_id?: string | null;
  description: string;
  name?: string | null;
  sku?: string | null;
  unit?: string | null;
  qty: number;
  unit_price: number;
  cost?: number;
  discount?: number;
  discount_type?: string;
  line_net?: number;
  item_type?: string;
  catalog_snapshot?: Record<string, unknown>;
  sort_order?: number;
  section_id?: string | null;
  package_instance_id?: string | null;
  package_id?: string | null;
  package_name?: string | null;
  is_optional?: boolean;
  thumbnail_url?: string | null;
  image_url?: string | null;
};

export type QuotePatchBody = {
  customer_id?: string | null;
  site_id?: string | null;
  lead_id?: string | null;
  title?: string | null;
  project_name?: string | null;
  project_address?: string | null;
  summary?: string | null;
  key_points?: string | null;
  warranty?: string | null;
  general_terms?: string | null;
  template_id?: string | null;
  vat_percent?: number | null;
  discount_type?: string | null;
  discount_value?: number | null;
  valid_until?: string | null;
  payment_terms?: string | null;
  customer_notes?: string | null;
  internal_notes?: string | null;
};

export type LaborRateOut = {
  labor_hourly_rate: number | null;
  can_edit: boolean;
};

export type QuoteItemIn = {
  product_id?: string;
  item_type?: string;
  description?: string;
  sku?: string | null;
  name?: string | null;
  qty?: number;
  unit_price?: number;
  cost?: number;
  discount?: number;
  discount_type?: string;
  sort_order?: number;
  section_id?: string | null;
  package_instance_id?: string | null;
  package_id?: string | null;
  package_name?: string | null;
  is_optional?: boolean;
  /** B3: bind new lines to the active ועד-בית alternative. */
  alternative_id?: string | null;
};

export type CatalogAttributeField = {
  key: string;
  label_he: string;
  type: "text" | "bool" | "number" | "enum" | string;
  integer?: boolean;
  minimum?: number;
  maximum?: number;
  max_length?: number;
  enum?: string[];
  enum_labels_he?: Record<string, string>;
  tristate?: boolean;
};

export type CatalogProduct = {
  id: string;
  name: string;
  sku: string;
  description?: string;
  unit: string;
  kind: string;
  list_price: number;
  selling_price?: number;
  /** Office-only flags, e.g. sample_price for starter-catalog prices (DEMO-2.1). */
  metadata?: Record<string, unknown> | null;
  cost?: number;
  vat_eligible?: boolean;
  tax?: boolean;
  active?: boolean;
  is_active?: boolean;
  item_type?: string;
  category_id?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  attributes?: Record<string, unknown>;
  category_key?: string | null;
  category_name?: string | null;
  category_path?: string | null;
  attribute_schema?: CatalogAttributeField[];
};

export type CatalogCategory = {
  id: string;
  key: string;
  name_he: string;
  sort_order?: number;
  parent_id?: string | null;
  parent_key?: string | null;
  path?: string | null;
  attribute_schema?: CatalogAttributeField[];
  children?: CatalogCategory[];
};

export type CatalogImportTargets = {
  fields: Array<{ key: string; label_he: string }>;
  duplicate_policies: string[];
  max_file_bytes: number;
  pricing_note_he: string;
  google_sheets_note_he: string;
  file_lifetime_he: string;
};

export type CatalogImportSheetMeta = {
  index: number;
  name: string;
  row_count: number;
  suggested_include: boolean;
  header_row: number | null;
  header_confidence: number;
  headers: Array<string | number | null>;
  suggested_map: Record<string, string>;
  suggested_category_key?: string | null;
  preview_rows: unknown[][];
};

export type CatalogImportParseResult = {
  session_id: string;
  filename: string;
  format: string;
  sheet_count: number;
  sheets: CatalogImportSheetMeta[];
  expires_in_seconds: number;
  pricing_note_he?: string;
};

export type CatalogImportSheetConfig = {
  sheet_index: number;
  include: boolean;
  header_row?: number | null;
  category_id?: string | null;
  manufacturer_default?: string | null;
  unit_default?: string;
  column_map: Record<string, string>;
};

export type CatalogImportPricingMode = "leave" | "markup_percent" | "multiplier";

export type CatalogImportInFileDuplicateMode = "block" | "suffix";

export type CatalogImportPreviewIn = {
  session_id: string;
  duplicate_policy: "skip" | "update" | "new_only";
  /** block = reject repeats in file; suffix = import as SKU-2 / SKU-3… */
  in_file_duplicate_mode?: CatalogImportInFileDuplicateMode;
  sheets: CatalogImportSheetConfig[];
  pricing_mode?: CatalogImportPricingMode;
  pricing_value?: number | null;
  pricing_only_missing?: boolean;
};

export type CatalogImportCommitIn = CatalogImportPreviewIn & { confirm: boolean };

export type CatalogImportPreviewRow = {
  sheet_name?: string;
  source_row?: number;
  status: string;
  warnings: string[];
  block_reasons: string[];
  is_duplicate?: boolean;
  duplicate_action?: string;
  original?: Record<string, unknown>;
  product?: CatalogProduct & { attributes?: Record<string, unknown> };
  provenance?: Record<string, string>;
};

export type CatalogImportPreviewResult = {
  summary: {
    detected: number;
    ready: number;
    warning: number;
    blocked: number;
    duplicates: number;
    will_create: number;
    will_update: number;
    will_skip: number;
  };
  sample_rows: CatalogImportPreviewRow[];
  /** All blocked rows (capped server-side) with reasons. */
  blocked_rows?: CatalogImportPreviewRow[];
  readiness_estimate: CatalogImportReadiness;
  can_view_cost: boolean;
};

export type CatalogImportReadiness = {
  camera_structured: number;
  nvr_structured: number;
  hdd_structured: number;
  switch_structured: number;
  ready_for_core: boolean;
  incomplete_technical: number;
  missing_families: string[];
};

export type CatalogImportCommitResult = {
  imported: number;
  updated: number;
  skipped: number;
  failed: Array<{
    sku?: string;
    name?: string;
    source_row?: number;
    sheet_name?: string;
    reasons: string[];
  }>;
  failed_count: number;
  summary: CatalogImportPreviewResult["summary"];
  readiness: CatalogImportReadiness;
  message_he: string;
};

export type QuotePackage = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  is_active?: boolean;
  item_count?: number;
  /** Expanded package lines for picker preview (existing items only). */
  items_preview?: Array<{ description: string; qty: number }>;
};

/** Task 13C/13D — server CCTV recommendation (transient; not a Saved System). */
export type CctvRecommendIn = {
  camera_count: number;
  indoor_count?: number | null;
  outdoor_count?: number | null;
  /** SYSTEM-DESIGNER-1: ip | analog_hd | hybrid */
  cctv_technology?: string | null;
  ip_camera_count?: number | null;
  analog_camera_count?: number | null;
  analog_signal?: string | null;
  power_supply_requested?: boolean | null;
  resolution_mp?: number | null;
  environment?: string | null;
  form_factor?: string | null;
  retention_days?: number | null;
  recording_mode?: string | null;
  recording_hours_per_day?: number | null;
  motion_duty_cycle?: number | null;
  fps?: number | null;
  codec?: string | null;
  bitrate_mbps_override?: number | null;
  poe_required?: boolean | null;
  architecture_intent?: string | null;
  expansion_headroom?: number | null;
  cable_distance_meters?: number | null;
  remote_viewing?: boolean | null;
  ups_requested?: boolean | null;
  installation_requested?: boolean | null;
  commissioning_requested?: boolean | null;
  testing_requested?: boolean | null;
  camera_max_power_w?: number | null;
  manufacturer_preference?: string | null;
  storage_overhead?: number | null;
  poe_headroom?: number | null;
  allow_engineering_power_default?: boolean | null;
};

export type CctvReasonCode = { code: string; params?: Record<string, unknown> };

export type CctvRecommendationProduct = {
  id: string;
  sku?: string | null;
  name?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  category_key?: string | null;
  unit?: string | null;
  list_price?: number | null;
  attributes?: Record<string, unknown>;
};

export type CctvRecommendationCandidate = {
  product: CctvRecommendationProduct;
  confidence: "STRUCTURED" | "PARTIAL" | "TEXT_ASSISTED" | "UNRESOLVED";
  compatibility?: Record<string, string>;
  reason_codes?: CctvReasonCode[];
};

export type CctvRecommendationComponent = {
  /** Stable DesignComponent identity (SYSTEM-DESIGNER-1). Prefer over role for selection/linkage. */
  component_key?: string | null;
  role: string;
  label: string;
  quantity: number;
  technical_requirements: Record<string, unknown>;
  selected_product?: CctvRecommendationProduct | null;
  selected_confidence?: CctvRecommendationCandidate["confidence"] | null;
  selected_compatibility?: Record<string, string> | null;
  candidates: CctvRecommendationCandidate[];
  resolution_status: "RESOLVED" | "PARTIAL" | "UNRESOLVED" | "MANUAL_REVIEW";
  reason_codes: CctvReasonCode[];
  optional: boolean;
  editable: boolean;
  blocking: boolean;
};

export type SystemRecommendation = {
  system_type: "cctv";
  engine_version: number;
  input: Record<string, unknown>;
  engineering: Record<string, unknown>;
  components: CctvRecommendationComponent[];
  warnings: CctvReasonCode[];
  assumptions: CctvReasonCode[];
  unresolved: CctvReasonCode[];
  blocking: boolean;
  status: "OK" | "BLOCKED" | "INVALID_INPUT";
  catalog_stats?: {
    products_examined?: number;
    by_family?: Record<string, number>;
    fetch?: { categories?: number; fetched?: number };
    query_strategy?: string;
  };
  catalog_readiness?: {
    empty_catalog?: boolean;
    camera_structured?: number;
    nvr_structured?: number;
    hdd_structured?: number;
    switch_structured?: number;
    ready_for_core?: boolean;
    missing_families?: string[];
  };
};

/** E2 Equipment Intent — design-side equipment definition (not a Product). */
export type EquipmentIntent = {
  manufacturer?: string;
  model_reference?: string;
  display_description?: string;
  selected_attributes?: Record<string, string | number | boolean | null>;
};

/** Durable System Design (R1 persistence / R2 CCTV hydration). */
export type SystemDesignComponent = {
  id: string;
  workspace_id: string;
  design_id: string;
  role_key: string;
  label: string;
  quantity: number;
  optional: boolean;
  blocking: boolean;
  removed: boolean;
  resolution_status?: string | null;
  technical_requirements?: Record<string, unknown>;
  candidates?: unknown[];
  engine_preferred_product_id?: string | null;
  user_selected_product_id?: string | null;
  selection_origin: "ENGINE_PREFERRED" | "USER_OVERRIDE" | "UNSELECTED";
  reason_codes?: unknown[];
  needs_review: boolean;
  /** E2 — durable Equipment Intent (no product_id / commercial money). */
  equipment_intent?: EquipmentIntent | null;
  quote_item_id?: string | null;
  applied_product_id?: string | null;
  applied_qty?: number | null;
  applied_output_fingerprint?: string | null;
  last_apply_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type SystemDesign = {
  id: string;
  workspace_id: string;
  quote_id: string;
  site_id?: string | null;
  engine_type: string;
  engine_version: number;
  lifecycle_status: "draft" | "calculated" | "applied";
  requirements: Record<string, unknown>;
  engineering_result?: Record<string, unknown> | null;
  recommendation_meta?: Record<string, unknown> | null;
  calculated_at?: string | null;
  last_applied_at?: string | null;
  current_apply_id?: string | null;
  apply_fingerprint?: string | null;
  revision: number;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  components: SystemDesignComponent[];
};

export type SystemDesignComponentIn = {
  id?: string | null;
  role_key: string;
  label?: string;
  quantity?: number;
  optional?: boolean;
  blocking?: boolean;
  removed?: boolean;
  resolution_status?: string | null;
  technical_requirements?: Record<string, unknown>;
  candidates?: unknown[];
  engine_preferred_product_id?: string | null;
  user_selected_product_id?: string | null;
  selection_origin?: "ENGINE_PREFERRED" | "USER_OVERRIDE" | "UNSELECTED";
  reason_codes?: unknown[];
  needs_review?: boolean;
  equipment_intent?: EquipmentIntent | null;
  quote_item_id?: string | null;
  applied_product_id?: string | null;
  applied_qty?: number | null;
  applied_output_fingerprint?: string | null;
  last_apply_id?: string | null;
};

export type SystemDesignCreateIn = {
  engine_type?: string;
  engine_version?: number;
  requirements?: Record<string, unknown>;
  site_id?: string | null;
};

export type SystemDesignPatchIn = {
  revision: number;
  requirements?: Record<string, unknown>;
  engineering_result?: Record<string, unknown> | null;
  recommendation_meta?: Record<string, unknown> | null;
  lifecycle_status?: "draft" | "calculated" | "applied";
  engine_version?: number;
  calculated_at?: string | null;
  site_id?: string | null;
  components?: SystemDesignComponentIn[];
  components_replace?: boolean;
};

export type SystemDesignApplyIn = {
  revision: number;
  confirmation_token?: string | null;
  section_name?: string | null;
};

export type SystemDesignApplyDiverged = {
  design_id: string;
  revision: number;
  confirmation_required: true;
  confirmation_token: string;
  confirmation_expires_at: string;
  diverged: Array<{
    component_id: string;
    role_key: string;
    kind: "CHANGED" | "MISSING" | "UNEXPECTED";
    applied: { product_id?: string | null; qty?: number | null; fingerprint?: string };
    current: {
      quote_item_id?: string;
      product_id?: string | null;
      qty?: number;
      fingerprint?: string;
    } | null;
  }>;
  proposed: Array<{
    component_id: string;
    role_key: string;
    product_id: string;
    qty: number;
    optional: boolean;
  }>;
  untouched_manual_item_count?: number;
};

export type SystemDesignApplyResult = {
  ok: boolean;
  apply_id: string;
  design: SystemDesign;
  quote: QuoteOut;
};

export type QuoteVersionMeta = {
  id: string;
  version: number;
  created_at?: string;
  created_by?: string | null;
  snapshot_status?: string | null;
  total_gross?: number | null;
};

export type QuoteRevisionCompare = {
  from_version: number;
  to_version: number;
  total_from?: number | null;
  total_to?: number | null;
  changes: Array<{
    key: string;
    change: "added" | "removed" | "modified";
    from?: unknown;
    to?: unknown;
  }>;
};

export type QuoteEvent = {
  id: string;
  event_type: string;
  actor_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
};

export type QuoteTemplate = {
  id: string;
  key: string;
  name_he: string;
  item_count?: number;
};

export type CustomerOut = {
  id: string;
  workspace_id?: string;
  display_name: string;
  type?: string;
  status?: string;
  legal_name?: string | null;
  tax_id?: string | null;
  email?: string | null;
  phone?: string | null;
  billing_address?: Record<string, unknown>;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type CustomerContact = {
  id: string;
  customer_id: string;
  full_name: string;
  role_title?: string | null;
  email?: string | null;
  phone?: string | null;
  is_primary?: boolean;
};

export type SiteOut = {
  id: string;
  workspace_id?: string;
  customer_id: string;
  code?: string;
  name: string;
  address?: Record<string, unknown>;
  installation_status?: string;
  access_notes?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  created_at?: string;
  updated_at?: string;
};

export type DocumentOut = {
  id: string;
  workspace_id: string;
  entity_type: string;
  entity_id: string;
  kind: string;
  visibility?: "internal" | "customer" | null;
  storage_bucket?: string;
  mime_type?: string | null;
  byte_size?: number | null;
  original_filename?: string | null;
  created_at: string;
};

export type LeadRequirements = {
  camera_count?: number | null;
  location?: string | null;
  infrastructure?: string | null;
  recording?: boolean | null;
  remote_viewing?: boolean | null;
  system_type?: string | null;
  zone_count?: number | null;
  detectors?: string | null;
  magnets?: boolean | null;
  siren?: boolean | null;
  app?: boolean | null;
};

export type LeadOut = {
  id: string;
  workspace_id: string;
  title: string;
  status: string;
  source: string;
  priority?: string;
  service_type?: string | null;
  contact_name?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  next_action?: string | null;
  next_action_at?: string | null;
  estimated_value_cents?: number | null;
  requirements?: LeadRequirements | null;
  address_text?: string | null;
  property_notes?: string | null;
  customer_id?: string | null;
  site_id?: string | null;
  owner_user_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskOut = {
  id: string;
  workspace_id: string;
  type: string;
  status: string;
  title: string;
  due_at?: string | null;
  assignee_id?: string | null;
  customer_id?: string | null;
  site_id?: string | null;
  lead_id?: string | null;
  quote_id?: string | null;
  job_id?: string | null;
  notes?: string | null;
  time_window?: string | null;
  visit_status?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectOut = {
  id: string;
  workspace_id: string;
  name: string;
  status: string;
  customer_id: string;
  site_id?: string | null;
  source_quote_id?: string | null;
  /** Frozen quote.version at conversion; null on legacy projects. Does not follow revises. */
  source_quote_version?: number | null;
  assigned_to?: string | null;
  created_at: string;
  updated_at: string;
};

/** Q8-B planned execution scope — not Installed Assets. */
export type ProjectPlannedItemOut = {
  id: string;
  workspace_id: string;
  project_id: string;
  source_quote_id?: string | null;
  source_quote_version: number;
  source_quote_item_id?: string | null;
  section_id?: string | null;
  section_name?: string | null;
  item_type: string;
  scope_kind: "equipment" | "labor" | "other" | string;
  product_id?: string | null;
  sku?: string | null;
  name?: string | null;
  description: string;
  qty: number;
  unit?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  is_optional?: boolean;
  sort_order: number;
  created_at: string;
  /** Q8-C: count of equipment rows linked via project_planned_item_id */
  assets_created?: number;
  /** Remaining qty to materialize; null for non-equipment rows */
  assets_remaining?: number | null;
};

export type CreateInstalledAssetsLineOut = {
  planned_item_id: string;
  label: string;
  qty: number;
  existing: number;
  created_now?: number;
  remaining?: number;
  category: string;
};

export type CreateInstalledAssetsPreviewOut = {
  site_id?: string | null;
  eligible: boolean;
  fully_materialized: boolean;
  total_to_create: number;
  lines: CreateInstalledAssetsLineOut[];
  message?: string | null;
};

export type CreateInstalledAssetsResultOut = {
  requested: number;
  created: number;
  already_existing: number;
  failed: number;
  fully_materialized: boolean;
  equipment_ids: string[];
  lines: CreateInstalledAssetsLineOut[];
  message: string;
};

export type ServiceCallOut = {
  id: string;
  workspace_id: string;
  number?: string;
  status: string;
  priority: string;
  customer_id: string;
  site_id: string;
  system_id?: string | null;
  equipment_id?: string | null;
  title: string;
  description?: string | null;
  customer_name?: string | null;
  site_name?: string | null;
  created_at: string;
  updated_at: string;
  linked_jobs?: { id: string; number: string; title: string; status: string; scheduled_for?: string | null }[];
};

export type WarrantyOut = {
  id: string;
  workspace_id: string;
  number: string;
  title?: string | null;
  type: string;
  status: string;
  customer_id: string;
  site_id?: string | null;
  policy?: Record<string, unknown> | null;
  equipment_id?: string | null;
  customer_name?: string | null;
  site_name?: string | null;
  equipment_name?: string | null;
  equipment_manufacturer?: string | null;
  equipment_model?: string | null;
  equipment_serial?: string | null;
  starts_on: string;
  ends_on: string;
  document_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type KnowledgeOut = {
  id: string;
  workspace_id: string;
  category: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type FleetVehicleStatus =
  | "active"
  | "maintenance"
  | "temporarily_inactive"
  | "inactive"
  | "sold"
  | string;

export type FleetMaintenanceStatus = "normal" | "soon" | "due";

export type FleetDepartmentOut = {
  id: string;
  workspace_id: string;
  key: string;
  name_he: string;
  name_en?: string | null;
  sort_order: number;
  is_active: boolean;
  modules?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  member_count?: number;
};

export type FleetDepartmentMemberOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  user_id: string;
  created_at: string;
  full_name?: string | null;
  email?: string | null;
};

export type FleetVehicleOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  license_plate: string;
  vehicle_type: string;
  manufacturer?: string | null;
  model?: string | null;
  year?: number | null;
  current_mileage: number;
  service_interval_km?: number | null;
  next_service_mileage?: number | null;
  last_service_mileage?: number | null;
  last_service_at?: string | null;
  status: FleetVehicleStatus;
  assigned_user_id?: string | null;
  notes?: string | null;
  test_expiry_date?: string | null;
  insurance_provider?: string | null;
  insurance_policy_number?: string | null;
  insurance_expiry_date?: string | null;
  maintenance_soon_km?: number;
  archived_at?: string | null;
  archived_by?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  created_at: string;
  updated_at: string;
  department_name?: string | null;
  assigned_user_name?: string | null;
  maintenance_status?: FleetMaintenanceStatus;
};

export type FleetMileageLogOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  vehicle_id: string;
  previous_mileage: number;
  mileage: number;
  distance_since_previous: number;
  recorded_by?: string | null;
  recorded_at: string;
  source: string;
  notes?: string | null;
  license_plate?: string | null;
  recorded_by_name?: string | null;
};

export type FleetMaintenanceOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  vehicle_id: string;
  maintenance_type: string;
  mileage?: number | null;
  performed_on: string;
  next_mileage?: number | null;
  provider?: string | null;
  cost_cents?: number | null;
  description?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  license_plate?: string | null;
};

export type FleetEquipmentOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  vehicle_id: string;
  equipment_type: string;
  name: string;
  serial_number?: string | null;
  status: string;
  installation_date?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  license_plate?: string | null;
};

export type FleetAssignmentOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  vehicle_id: string;
  user_id: string;
  starts_at: string;
  ends_at?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  license_plate?: string | null;
  user_name?: string | null;
};

export type FleetScheduleOut = {
  id: string;
  workspace_id: string;
  department_id: string;
  user_id: string;
  vehicle_id?: string | null;
  schedule_date: string;
  start_time: string;
  end_time: string;
  shift_label?: string | null;
  location?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  user_name?: string | null;
  license_plate?: string | null;
};

export type FleetMyAccessOut = {
  workspace_id: string;
  role_key: string;
  managerial: boolean;
  departments: FleetDepartmentOut[];
  permissions: string[];
};

export type FleetDashboardOut = {
  total_vehicles: number;
  by_status: Record<string, number>;
  maintenance_due: number;
  maintenance_soon: number;
  expiring_tests: number;
  expiring_insurance: number;
  total_mileage: number;
  recent_mileage: FleetMileageLogOut[];
  by_department?: Array<{
    department_id: string;
    name_he: string;
    count: number;
  }>;
};

export type FleetReportOut = {
  report_key: string;
  generated_at: string;
  rows: Record<string, unknown>[];
};

export type FleetImportParseResult = {
  columns: string[];
  rows: Record<string, unknown>[];
  sheet_names?: string[];
  filename?: string;
};

export type FleetImportPreviewIn = {
  column_map: Record<string, string>;
  rows: Record<string, unknown>[];
  department_id?: string | null;
  default_department_id?: string | null;
};

export type FleetImportPreviewResult = {
  total: number;
  valid: number;
  invalid: number;
  duplicate_plates?: number;
  missing_plates?: number;
  errors: Array<{ row: number; field?: string; message: string }>;
  warnings?: Array<{ row: number; field?: string; message: string }>;
  rows: Record<string, unknown>[];
};

export type FleetImportCommitIn = FleetImportPreviewIn & { confirm: boolean };

export type FleetImportCommitResult = {
  created: number;
  skipped?: number;
  errors?: Array<{ row?: number; message: string }>;
};

export type QuoteSectionBreakdown = {
  section_id: string;
  lines_net: number;
  discount_amount: number;
  net: number;
};

export type QuoteAlternativePublic = {
  id: string;
  label?: string | null;
  sort_order?: number;
  is_recommended?: boolean;
  customer_summary?: string | null;
  subtotal_net?: number;
  vat_amount?: number;
  total_gross?: number;
};

export type QuoteAlternativeOut = QuoteAlternativePublic & {
  workspace_id?: string;
  quote_id?: string;
  cost_total?: number;
  margin_amount?: number;
  margin_percent?: number;
  created_at?: string;
  updated_at?: string;
};

export type PublicQuote = {
  id: string;
  number: string;
  version: number;
  status: string;
  superseded: boolean;
  historical?: boolean;
  can_approve?: boolean;
  can_reject?: boolean;
  title?: string | null;
  summary?: string | null;
  key_points?: string | null;
  /** Plain-Hebrew CCTV system line when a design exists (Q6B). */
  system_summary?: string | null;
  live_version?: number;
  access_version?: number;
  project_name?: string | null;
  project_address?: string | null;
  valid_until?: string | null;
  payment_terms?: string | null;
  warranty?: string | null;
  general_terms?: string | null;
  customer_notes?: string | null;
  currency: string;
  vat_percent: number;
  discount_type?: string | null;
  discount_value?: number | null;
  /** B3: single | alternatives — frozen on send. */
  presentation_mode?: "single" | "alternatives" | string | null;
  /** B3: customer-facing tiers (no cost/margin). */
  alternatives?: QuoteAlternativePublic[];
  approved_alternative_id?: string | null;
  /** B6: site tour photos (signed urls when assembled). */
  site_tour_photos?: Array<{
    id: string;
    url?: string | null;
    storage_bucket?: string | null;
    storage_path?: string | null;
  }>;
  /** Non-optional lines before section discounts (pricing.recalculate). */
  items_subtotal?: number | null;
  sections_breakdown?: QuoteSectionBreakdown[];
  lines_subtotal?: number | null;
  section_discount_amount?: number | null;
  quote_discount_amount?: number | null;
  subtotal_net: number;
  vat_amount: number;
  total_gross: number;
  optional_subtotal?: number | null;
  optional_vat_amount?: number | null;
  optional_total_gross?: number | null;
  total_with_options_gross?: number | null;
  company: {
    name?: string | null;
    legal_name?: string | null;
    logo_url?: string | null;
    brand_name?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: unknown;
    website?: string | null;
  };
  customer: {
    display_name?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: Record<string, unknown>;
    address_line?: string | null;
  } | null;
  site: { name?: string | null; address?: Record<string, unknown> } | null;
  items: QuoteItemOut[];
  sections?: Array<{ id: string; name?: string | null; sort_order?: number }>;
  signature?: {
    mode?: string;
    required?: boolean;
    title?: string;
    consent_he?: string;
    consent_text?: string;
    /** Stable id for the Hebrew consent copy (e.g. cqx_terms_v1). */
    consent_text_version?: string;
    fields?: string[];
    captured?: {
      signer_name?: string;
      signed_at?: string;
      quote_id?: string;
      quote_version?: number;
      document_id?: string;
      storage_bucket?: string;
      storage_path?: string;
      mime_type?: string;
      byte_size?: number;
      checksum?: string;
      image_data_url?: string;
    };
  };
  pdf_ready?: boolean;
  issued_at?: string | null;
  sent_at?: string | null;
  viewed_at?: string | null;
  approved_at?: string | null;
  approved_name?: string | null;
  rejected_at?: string | null;
  signature_captured?: boolean;
  /** Presentation hints from PDF template / workspace defaults (e.g. showVat). */
  pdf_template?: Record<string, unknown> | null;
};

export type QuoteListCounts = {
  draft: number;
  sent: number;
  viewed: number;
  approved: number;
  rejected: number;
  expired: number;
  cancelled: number;
  total: number;
  open_value: number;
};

export type QuotePage = {
  items: QuoteOut[];
  next_cursor: string | null;
  counts?: QuoteListCounts;
};

export type MemberOut = {
  id: string;
  user_id: string;
  full_name: string;
  email: string | null;
  role_key: string;
  workspace_role_key?: string | null;
  status: string;
  created_at: string | null;
};

export type WorkspaceSettingsOut = {
  workspace_id: string;
  branding: Record<string, unknown>;
  quotes: Record<string, unknown>;
  taxes: Record<string, unknown>;
  scheduling: Record<string, unknown>;
  notifications: Record<string, unknown>;
  localization: Record<string, unknown>;
};

export type WorkspaceRoleOut = {
  id: string;
  key: string;
  label_he: string;
  description: string;
  is_system: boolean;
  is_locked: boolean;
  base_role_key: string;
  grants: string[];
  users_count: number;
};

export type PdfDocumentTemplateOut = {
  id: string;
  name: string;
  doc_type: "quote" | "service" | "project";
  status: "active" | "draft" | "archived";
  is_default: boolean;
  config: Record<string, unknown>;
  updated_at?: string | null;
  created_at?: string | null;
};

export type InviteOut = {
  id: string;
  email: string;
  role_key: string;
  expires_at: string;
  token: string | null;
  status?: "pending" | "accepted" | "expired" | "revoked" | null;
  created_at?: string | null;
  accepted_at?: string | null;
  revoked_at?: string | null;
};

export type WorkspaceInvitation = {
  id: string;
  email: string;
  role_key: string;
  expires_at?: string | null;
  created_at?: string | null;
  accepted_at?: string | null;
  revoked_at?: string | null;
  status: "pending" | "accepted" | "expired" | "revoked";
  token?: string | null;
};

export type InvitePreviewStatus =
  | "valid"
  | "invalid"
  | "expired"
  | "already_accepted"
  | "revoked"
  | "wrong_account";

export type InvitePreview = {
  status: InvitePreviewStatus;
  workspace_id: string | null;
  workspace_name: string | null;
  role_key: string | null;
  email: string | null;
  expires_at: string | null;
};

export type AdminInviteStatus = "pending" | "accepted" | "expired" | "revoked";

export type AdminInvitation = {
  id: string;
  workspace_id: string;
  workspace_name?: string | null;
  email: string;
  role_key: string;
  created_at?: string;
  expires_at?: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
  invited_by?: string | null;
  status: AdminInviteStatus;
  token?: string;
  invite_path?: string;
};

export type AdminMembership = {
  id: string;
  email?: string | null;
  full_name?: string | null;
  workspace_id: string;
  workspace_name?: string | null;
  role_key: string;
  status?: string | null;
  created_at?: string | null;
};

export type InviteAcceptResult = {
  workspace_id: string;
  status: "success";
};

export type PortalAccessStatus = "not_enabled" | "invited" | "active" | "expired" | "revoked";

export type PortalAccessScope = "customer" | "sites";

export type PortalAccess = {
  id: string;
  email: string;
  status: PortalAccessStatus;
  contact_id?: string | null;
  last_login_at?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  token?: string;
  scope?: PortalAccessScope;
  site_ids?: string[];
};

export type PortalInvitePreview = {
  status: "valid" | "invalid" | "expired" | "consumed" | "revoked" | "wrong_account";
  email?: string | null;
  customer_name?: string | null;
  workspace_name?: string | null;
  expires_at?: string | null;
};

export type PortalGrant = {
  access_id: string;
  customer_id: string;
  customer_name: string;
  capabilities: string[];
};

export type PortalSession = {
  grants: PortalGrant[];
};

export type PortalHome = {
  access_id: string;
  customer_name: string;
  installer_brand?: string;
  profile: { display_name: string; type: string; phone?: string | null; email: string };
  sites: Array<{ id: string; name: string; code: string; installation_status: string; address: Record<string, string> }>;
  systems?: Array<{
    id: string;
    site_id?: string | null;
    name: string;
    type: string;
    status: string;
    manufacturer?: string | null;
    model?: string | null;
  }>;
  installations: Array<{ id: string; number: string; title: string; status: string; completed_at?: string | null; site_id?: string | null }>;
  equipment: Array<{
    id: string;
    site_id?: string | null;
    system_id?: string | null;
    name: string;
    category: string;
    manufacturer?: string | null;
    model?: string | null;
    serial?: string | null;
    installed_at?: string | null;
    status: string;
  }>;
  warranties: Array<{ id: string; number: string; type: string; status: string; starts_on?: string | null; ends_on?: string | null; site_id?: string | null }>;
  quotes: Array<{
    id: string;
    number: string;
    title?: string;
    status: string;
    total_gross?: number | null;
    sent_at?: string | null;
    valid_until?: string | null;
    approved_at?: string | null;
    approved_name?: string | null;
    rejected_at?: string | null;
    can_open?: boolean;
    is_signed?: boolean;
  }>;
  service: Array<{ id: string; number?: string | null; title: string; status: string; created_at?: string | null; site_id?: string | null }>;
  documents: Array<{ id: string; filename: string; mime_type?: string | null; created_at?: string | null }>;
};

export type PublicPortalOffer = {
  available: boolean;
  reason?: string;
  message?: string;
  mode?: "otp" | "invite";
  phone?: string;
  phone_hint?: string;
  login_path?: string;
  invite_path?: string;
  email_hint?: string;
  access_status?: string;
  customer_name?: string;
};

export type AuditItem = {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type SecuritySignal = {
  key: string;
  label_he: string;
  status: "healthy" | "not_in_plan" | "not_built";
  detail_he: string;
};

export type SecurityCenter = {
  workspace_id: string;
  role_key: string;
  plan_key: string;
  signals: SecuritySignal[];
};

export type UsageOccupant = {
  kind: "member" | "invite";
  role_key: string;
  email: string | null;
  label: string;
  status: "active" | "pending";
};

export type WorkspaceUsageMeter = {
  key: string;
  label_he: string;
  current: number;
  limit: number;
  included_limit?: number | null;
  extra_seats?: number;
  unlimited: boolean;
  remaining?: number | null;
  unit: string;
  at_limit: boolean;
  capability_enabled?: boolean;
  capability_unavailable?: boolean;
  capability_key?: string | null;
  occupants?: UsageOccupant[];
  detail_he?: string | null;
};

export type WorkspaceUsage = {
  workspace_id: string;
  plan_key: string;
  active_members: number;
  pending_invites: number;
  extra_seats?: number;
  included_members?: number | null;
  max_members?: number | null;
  remaining_seats?: number | null;
  meters: WorkspaceUsageMeter[];
};

export type AuthzCatalog = {
  roles: { key: string; label_he: string; label_en: string; default_scope: string }[];
  permissions: { key: string; group: string }[];
  grants: Record<string, string[]>;
  plans: { key: string; label_he: string; features: string[] }[];
};

export type JobAssigneeOut = {
  user_id: string;
  display_name?: string | null;
  assigned_at?: string | null;
  assigned_by?: string | null;
  assigned_by_name?: string | null;
};

export type JobOut = {
  id: string;
  workspace_id: string;
  number: string;
  title: string;
  kind?: string;
  status: string;
  priority?: string;
  project_id?: string | null;
  service_call_id?: string | null;
  customer_id?: string;
  site_id?: string;
  scheduled_for?: string | null;
  scheduled_end?: string | null;
  started_at?: string | null;
  arrived_at?: string | null;
  completed_at?: string | null;
  completion_notes?: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  assignees?: JobAssigneeOut[];
  is_assigned?: boolean;
  /** DEMO-4.1: customer signature collected on site. */
  customer_signature_document_id?: string | null;
  customer_signer_name?: string | null;
  customer_signed_at?: string | null;
  customer_signed_by?: string | null;
  customer_name?: string | null;
  site_name?: string | null;
  project_name?: string | null;
  /** DEMO-5 / Handover 2.0 — public certificate URL from completion_result when active. */
  handover_url?: string | null;
};

/** DEMO-5: response from POST …/jobs/{id}/complete */
export type JobCompleteResult = {
  job: JobOut;
  warranty_id?: string | null;
  equipment_ids?: string[];
  billing_item_id?: string | null;
  notification_ids?: string[];
  outbound_message_id?: string | null;
  handover_url?: string | null;
  warranty_pending_period?: boolean;
  project_status?: string | null;
  replay?: boolean;
};

export type PublicHandoverLegalSection = {
  id?: string | null;
  heading?: string | null;
  body?: string | null;
};

export type PublicHandoverLegal = {
  template_id?: string | null;
  version?: string | null;
  status?: string | null;
  approved?: boolean;
  requires_legal_review?: boolean;
  title_he?: string | null;
  sections?: PublicHandoverLegalSection[];
  disclaimer_he?: string | null;
  page_label_he?: string | null;
};

export type PublicHandoverCertificate = {
  number?: string | null;
  title?: string | null;
  kind?: string | null;
  status?: string | null;
  status_label?: string | null;
  page_count_hint?: number | null;
  company: {
    brand_name?: string | null;
    name?: string | null;
    display_name?: string | null;
    legal_name?: string | null;
    logo_url?: string | null;
    brand_primary?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    address?: string | null;
    business_number?: string | null;
    business_number_label?: string | null;
    platform_branded?: boolean;
  };
  customer?: { display_name?: string | null; phone?: string | null; email?: string | null };
  site?: { name?: string | null; address?: string | null };
  project?: { id?: string | null; name?: string | null; number?: string | null } | null;
  ids?: {
    workspace_id?: string | null;
    job_id?: string | null;
    customer_id?: string | null;
    site_id?: string | null;
    project_id?: string | null;
  };
  technician_name?: string | null;
  team?: string[];
  started_at?: string | null;
  started_at_display?: string | null;
  completed_at?: string | null;
  completed_at_display?: string | null;
  issued_at_display?: string | null;
  warranty_label?: string | null;
  warranty?: {
    number?: string | null;
    status?: string | null;
    starts_on?: string | null;
    ends_on?: string | null;
    starts_on_display?: string | null;
    ends_on_display?: string | null;
    title?: string | null;
    type?: string | null;
    pending_period?: boolean;
  } | null;
  equipment?: Array<{
    name?: string | null;
    category?: string | null;
    manufacturer?: string | null;
    model?: string | null;
    serial?: string | null;
    asset_code?: string | null;
    location_note?: string | null;
    qty?: number | null;
  }>;
  checklist_summary?: { done: number; not_applicable: number; total: number };
  checklist?: Array<{
    label?: string | null;
    done?: boolean;
    not_applicable?: boolean;
    required?: boolean;
    status?: string;
  }>;
  customer_notes?: string | null;
  signer_name?: string | null;
  signed_at?: string | null;
  signed_at_display?: string | null;
  technician_signed_name?: string | null;
  technician_signed_at_display?: string | null;
  delivery?: {
    status?: string | null;
    status_label?: string | null;
    method?: string | null;
    method_label?: string | null;
    signing_mode?: string | null;
    signing_mode_label?: string | null;
    recipient?: {
      full_name?: string | null;
      type_label?: string | null;
      relationship?: string | null;
      phone?: string | null;
      notes?: string | null;
    } | null;
    location?: {
      address?: string | null;
      building?: string | null;
      unit?: string | null;
      description?: string | null;
    } | null;
    delivered_at?: string | null;
    delivered_at_display?: string | null;
    deliverer?: {
      full_name?: string | null;
      role?: string | null;
      company?: string | null;
    } | null;
    recipient_signature?: {
      signer_name?: string | null;
      signed_at_display?: string | null;
      image_data_url?: string | null;
      refused?: boolean;
      confirmation_text?: string | null;
    } | null;
    deliverer_signature?: {
      signer_name?: string | null;
      signed_at_display?: string | null;
      image_data_url?: string | null;
    } | null;
    refusal?: {
      kind?: string | null;
      circumstances?: string | null;
      received_anyway?: boolean;
      who_refused?: string | null;
    } | null;
    customer_remarks?: string | null;
    attempts?: Array<{
      at_display?: string | null;
      address?: string | null;
      result?: string | null;
      reason?: string | null;
      deliverer_name?: string | null;
    }>;
    legal_disclaimer_he?: string | null;
    print?: {
      printed_at_display?: string | null;
      form_variant?: string | null;
    } | null;
    physical_copies?: Array<{
      uploaded_at_display?: string | null;
      original_filename?: string | null;
      checksum?: string | null;
      authenticity_note_he?: string | null;
    }>;
  } | null;
  legal?: PublicHandoverLegal | null;
};

export type JobHandoverStatus = {
  handover_url?: string | null;
  expires_at?: string | null;
  link_active?: boolean;
  document_status?: string;
  ready_for_final?: boolean;
  issues?: Array<{ code: string; message: string }>;
  delivery?: Record<string, unknown> | null;
  delivery_public?: Record<string, unknown> | null;
};

export type JobChecklistItem = {
  id: string;
  label_he: string;
  required?: boolean;
  completed?: boolean;
  completed_at?: string | null;
  sort_order?: number;
  /** DEMO-4.3: template fields and per-item evidence. */
  help_he?: string | null;
  photo_required?: boolean;
  allow_na?: boolean;
  not_applicable?: boolean;
  notes?: string | null;
  photo_document_id?: string | null;
  item_key?: string | null;
  template_key?: string | null;
  completed_by?: string | null;
  completed_by_name?: string | null;
};

export type SystemOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  type: string;
  name: string;
  status: string;
  manufacturer?: string | null;
  model?: string | null;
  panel_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type EquipmentOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  system_id?: string | null;
  zone_id?: string | null;
  category: string;
  status: string;
  name: string;
  manufacturer?: string | null;
  model?: string | null;
  serial?: string | null;
  mac?: string | null;
  ip?: string | null;
  location_note?: string | null;
  installed_at?: string | null;
  product_id?: string | null;
  project_id?: string | null;
  project_planned_item_id?: string | null;
  asset_code?: string | null;
  created_at: string;
  updated_at: string;
};

export type AssetLifecycleActivityOut = {
  id: string;
  kind: string;
  at: string;
  title: string;
  detail?: string | null;
  metadata?: Record<string, unknown>;
  href?: { type: string; id: string } | null;
};

export type SiteVlanOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  vlan_number: number;
  name: string;
  purpose?: string | null;
  description?: string | null;
  created_at: string;
  updated_at: string;
};

export type SiteNetworkOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  vlan_id?: string | null;
  name: string;
  cidr: string;
  gateway?: string | null;
  dhcp_enabled: boolean;
  dhcp_start?: string | null;
  dhcp_end?: string | null;
  dns_primary?: string | null;
  dns_secondary?: string | null;
  purpose?: string | null;
  notes?: string | null;
  ip_count?: number;
  assigned_count?: number;
  created_at: string;
  updated_at: string;
};

export type SiteIpAddressOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  network_id: string;
  vlan_id?: string | null;
  equipment_id?: string | null;
  ip_address: string;
  hostname?: string | null;
  mac_address?: string | null;
  assignment_type: "static" | "dhcp" | "reserved" | string;
  status: "available" | "assigned" | "reserved" | string;
  notes?: string | null;
  equipment_name?: string | null;
  equipment_asset_code?: string | null;
  network_name?: string | null;
  network_cidr?: string | null;
  vlan_number?: number | null;
  vlan_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type SiteNetworkOverviewOut = {
  networks: number;
  vlans: number;
  ips: number;
  assigned: number;
  available: number;
  reserved: number;
};

export type AssetConnectionOut = {
  id: string;
  workspace_id: string;
  site_id: string;
  source_equipment_id: string;
  target_equipment_id: string;
  connection_type: string;
  source_port?: string | null;
  target_port?: string | null;
  notes?: string | null;
  source_name?: string | null;
  source_asset_code?: string | null;
  source_category?: string | null;
  source_ip?: string | null;
  target_name?: string | null;
  target_asset_code?: string | null;
  target_category?: string | null;
  target_ip?: string | null;
  created_at: string;
  updated_at: string;
};

export type TopologyNodeOut = {
  id: string;
  site_id: string;
  name: string;
  asset_code?: string | null;
  category: string;
  status: string;
  ip?: string | null;
  primary_ip?: string | null;
  manufacturer?: string | null;
  model?: string | null;
};

export type SiteTopologyOut = {
  nodes: TopologyNodeOut[];
  edges: AssetConnectionOut[];
  directional: boolean;
};

export type GlobalSearchHit = {
  entity_type: "customer" | "site" | "lead" | "quote" | "project" | "service" | "equipment" | "warranty";
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
};

export type GlobalSearchResponse = {
  q: string;
  items: GlobalSearchHit[];
};

export function createApiClient(opts: {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  /** Refresh access token once on 401; return null to give up. */
  refreshAccessToken?: () => Promise<string | null>;
  /** After refresh failure (or missing refresh), e.g. navigate to login. */
  onAuthFailure?: (error: ApiClientError) => void;
  /** Local Vite only: fetch `/api/...` so the dev proxy can reach FastAPI. Never on Vercel. */
  sameOriginProxy?: boolean;
}) {
  const baseUrl = opts.baseUrl.replace(/\/$/, "");
  const sameOriginProxy = Boolean(opts.sameOriginProxy);

  async function request<T>(path: string, init: RequestInit = {}, _retried = false): Promise<T> {
    if (!baseUrl && !sameOriginProxy) {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    const token = await opts.getAccessToken();
    const headers = new Headers(init.headers);
    if (!(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const url = sameOriginProxy ? path : `${baseUrl}${path}`;
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers });
    } catch {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    if (res.status === 401 && !_retried && opts.refreshAccessToken) {
      const refreshed = await opts.refreshAccessToken();
      if (refreshed) {
        return request<T>(path, init, true);
      }
      const err = new ApiClientError(401, "UNAUTHENTICATED", "נדרשת התחברות מחדש");
      opts.onAuthFailure?.(err);
      throw err;
    }
    try {
      return await parseApiResponse<T>(res);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.status === 401 &&
        !_retried &&
        opts.refreshAccessToken
      ) {
        const refreshed = await opts.refreshAccessToken();
        if (refreshed) {
          return request<T>(path, init, true);
        }
        opts.onAuthFailure?.(err);
      } else if (err instanceof ApiClientError && err.status === 401) {
        opts.onAuthFailure?.(err);
      }
      throw err;
    }
  }

  async function requestBlob(path: string, init: RequestInit = {}): Promise<{ blob: Blob; filename: string }> {
    if (!baseUrl && !sameOriginProxy) {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    const token = await opts.getAccessToken();
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const url = sameOriginProxy ? path : `${baseUrl}${path}`;
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers });
    } catch {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    if (!res.ok) {
      let mapped = apiErrorFromBody(res.status, null);
      try {
        mapped = apiErrorFromBody(res.status, await res.json());
      } catch {
        /* binary / empty / HTML error body */
        if (res.status === 404 || res.status === 405) {
          mapped = { code: "API_UNAVAILABLE", message: API_UNAVAILABLE_HE, details: {} };
        }
      }
      throw new ApiClientError(res.status, mapped.code, mapped.message, mapped.details);
    }
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = /filename\*?=(?:UTF-8''|")?([^\";]+)"?/i.exec(disposition);
    const filename = decodeURIComponent((match?.[1] || "SITE-SECURE-QUOTE.pdf").replace(/"/g, ""));
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 5) {
      throw new ApiClientError(500, "PDF_INVALID", "קובץ ה-PDF שהתקבל אינו תקין");
    }
    const magic = new TextDecoder("latin1").decode(buffer.slice(0, 4));
    if (magic !== "%PDF") {
      throw new ApiClientError(500, "PDF_INVALID", "קובץ ה-PDF שהתקבל אינו תקין");
    }
    // Always re-wrap with application/pdf so Windows/Chrome treat it as a PDF.
    const blob = new Blob([buffer], { type: "application/pdf" });
    return { blob, filename: filename.toLowerCase().endsWith(".pdf") ? filename : `${filename}.pdf` };
  }

  async function requestCsv(path: string, init: RequestInit = {}): Promise<{ blob: Blob; filename: string }> {
    if (!baseUrl && !sameOriginProxy) {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    const token = await opts.getAccessToken();
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const url = sameOriginProxy ? path : `${baseUrl}${path}`;
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers });
    } catch {
      throw new ApiClientError(503, "API_UNAVAILABLE", API_UNAVAILABLE_HE);
    }
    if (!res.ok) {
      let mapped = apiErrorFromBody(res.status, null);
      try {
        mapped = apiErrorFromBody(res.status, await res.json());
      } catch {
        if (res.status === 404 || res.status === 405) {
          mapped = { code: "API_UNAVAILABLE", message: API_UNAVAILABLE_HE, details: {} };
        }
      }
      throw new ApiClientError(res.status, mapped.code, mapped.message, mapped.details);
    }
    const disposition = res.headers.get("Content-Disposition") || "";
    const star = /filename\*=(?:UTF-8'')?([^;\s]+)/i.exec(disposition);
    const plain = /(?:^|;)\s*filename=(?!\*)"?([^";]+)"?/i.exec(disposition);
    const rawName = (star?.[1] || plain?.[1] || "export.csv").replace(/"/g, "").trim();
    let filename = rawName;
    try {
      filename = decodeURIComponent(rawName);
    } catch {
      filename = rawName;
    }
    const buffer = await res.arrayBuffer();
    const head = new Uint8Array(buffer.slice(0, 3));
    const hasBom = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
    const ctype = (res.headers.get("Content-Type") || "").toLowerCase();
    if (!hasBom && !ctype.includes("csv") && !ctype.includes("text/plain")) {
      throw new ApiClientError(500, "CSV_INVALID", "קובץ ה-CSV שהתקבל אינו תקין");
    }
    const blob = new Blob([buffer], { type: "text/csv;charset=utf-8" });
    return { blob, filename: filename.toLowerCase().endsWith(".csv") ? filename : `${filename}.csv` };
  }

  return {
    getSession: () => request<SessionResponse>("/api/v1/auth/session"),
    platformHome: () => request<PlatformHomeResponse>("/api/v1/platform/home"),
    patchMe: (body: { full_name?: string; phone?: string; locale?: string }) =>
      request("/api/v1/me", { method: "PATCH", body: JSON.stringify(body) }),
    getOnboardingDraft: () =>
      request<{ onboarding_draft: OnboardingDraft }>("/api/v1/me/onboarding-draft"),
    patchOnboardingDraft: (body: OnboardingDraft & { clear?: boolean }) =>
      request<{ onboarding_draft: OnboardingDraft }>("/api/v1/me/onboarding-draft", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    setActiveWorkspace: (workspaceId: string) =>
      request<ActiveWorkspaceResponse>("/api/v1/me/active-workspace", {
        method: "PUT",
        body: JSON.stringify({ workspace_id: workspaceId }),
      }),
    listWorkspaceProducts: (workspaceId: string) =>
      request<WorkspaceProductsResponse>(`/api/v1/workspaces/${workspaceId}/products`),
    setWorkspaceProductOverride: (workspaceId: string, body: { feature_key: string; enabled: boolean }) =>
      request<WorkspaceProductsResponse>(`/api/v1/workspaces/${workspaceId}/products/overrides`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    createWorkspace: (
      body: {
        name: string;
        plan_key?: string;
        business_type?: string;
        onboarding?: boolean;
        intended_plan_key?: string;
        intended_extra_seats?: number;
        onboarding_metadata?: Record<string, unknown>;
        /** When true, seed the SS-* starter catalog into the new workspace. Default false. */
        seed_starter_catalog?: boolean;
      },
      requestOpts?: { idempotencyKey?: string },
    ) =>
      request<WorkspaceOut>("/api/v1/workspaces", {
        method: "POST",
        headers: requestOpts?.idempotencyKey
          ? { "Idempotency-Key": requestOpts.idempotencyKey }
          : undefined,
        body: JSON.stringify(body),
      }),
    patchWorkspace: (
      workspaceId: string,
      body: { timezone?: string; vat_percent?: number; name?: string; business_type?: string },
    ) =>
      request<WorkspaceOut>(`/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    patchWorkspaceOnboarding: (
      workspaceId: string,
      body: {
        step?: "business_vat" | "payment_terms" | "catalog" | "first_customer" | "first_quote";
        name?: string;
        timezone?: string;
        vat_percent?: number;
        business_type?: string;
        specialties?: string[];
        team_size?: string | number;
        payment_terms_saved?: boolean;
        catalog_imported?: boolean;
        catalog_count?: number;
        first_customer_id?: string;
        first_quote_id?: string;
        skipped_steps?: string[];
        preferences?: Record<string, unknown>;
      },
    ) =>
      request<WorkspaceOut>(`/api/v1/workspaces/${workspaceId}/onboarding`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    completeWorkspaceOnboarding: (
      workspaceId: string,
      body?: {
        name?: string;
        timezone?: string;
        vat_percent?: number;
        business_type?: string;
        specialties?: string[];
        team_size?: string | number;
        skipped_steps?: string[];
        preferences?: Record<string, unknown>;
      },
    ) =>
      request<WorkspaceOut>(`/api/v1/workspaces/${workspaceId}/onboarding/complete`, {
        method: "POST",
        body: JSON.stringify(body ?? {}),
      }),
    getWorkspace: (workspaceId: string) => request<WorkspaceOut>(`/api/v1/workspaces/${workspaceId}`),
    /** attention: "full" returns every attention item (unified "show all" list). */
    getDashboard: (workspaceId: string, opts?: { attention?: "summary" | "full" }) =>
      request<DashboardResponse>(
        `/api/v1/workspaces/${workspaceId}/dashboard${opts?.attention === "full" ? "?attention=full" : ""}`,
      ),
    listNotifications: (
      workspaceId: string,
      opts: { unread_only?: boolean; limit?: number; cursor?: string | null } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 30) });
      if (opts.unread_only) params.set("unread_only", "true");
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<NotificationPage>(`/api/v1/workspaces/${workspaceId}/notifications?${params.toString()}`);
    },
    unreadNotificationCount: (workspaceId: string) =>
      request<UnreadNotificationCount>(`/api/v1/workspaces/${workspaceId}/notifications/unread-count`),
    markNotificationRead: (workspaceId: string, notificationId: string) =>
      request<NotificationOut>(`/api/v1/workspaces/${workspaceId}/notifications/${notificationId}/read`, {
        method: "POST",
      }),
    markAllNotificationsRead: (workspaceId: string) =>
      request<UnreadNotificationCount>(`/api/v1/workspaces/${workspaceId}/notifications/read-all`, {
        method: "POST",
      }),
    getNotificationPreferences: (workspaceId: string) =>
      request<NotificationPreferencesOut>(`/api/v1/workspaces/${workspaceId}/notification-preferences`),
    putNotificationPreferences: (workspaceId: string, items: NotificationPreference[]) =>
      request<NotificationPreferencesOut>(`/api/v1/workspaces/${workspaceId}/notification-preferences`, {
        method: "PUT",
        body: JSON.stringify({ items }),
      }),
    listQuotes: (
      workspaceId: string,
      opts: {
        q?: string;
        status?: string;
        exclude_status?: string;
        customer_id?: string;
        lead_id?: string;
        site_id?: string;
        archived?: boolean;
        include_archived?: boolean;
        limit?: number;
        cursor?: string | null;
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status?.trim()) params.set("status", opts.status.trim());
      if (opts.exclude_status?.trim()) params.set("exclude_status", opts.exclude_status.trim());
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      if (opts.lead_id) params.set("lead_id", opts.lead_id);
      if (opts.site_id) params.set("site_id", opts.site_id);
      if (opts.archived) params.set("archived", "true");
      if (opts.include_archived) params.set("include_archived", "true");
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<QuotePage>(`/api/v1/workspaces/${workspaceId}/quotes?${params.toString()}`);
    },
    exportQuotesCsv: (
      workspaceId: string,
      opts: {
        q?: string;
        status?: string;
        exclude_status?: string;
        customer_id?: string;
        lead_id?: string;
        site_id?: string;
        archived?: boolean;
        include_archived?: boolean;
      } = {},
    ) => {
      const params = new URLSearchParams();
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status?.trim()) params.set("status", opts.status.trim());
      if (opts.exclude_status?.trim()) params.set("exclude_status", opts.exclude_status.trim());
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      if (opts.lead_id) params.set("lead_id", opts.lead_id);
      if (opts.site_id) params.set("site_id", opts.site_id);
      if (opts.archived) params.set("archived", "true");
      if (opts.include_archived) params.set("include_archived", "true");
      const qs = params.toString();
      return requestCsv(`/api/v1/workspaces/${workspaceId}/quotes/export${qs ? `?${qs}` : ""}`);
    },
    createQuote: (workspaceId: string, body: QuotePatchBody = {}) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getQuote: (workspaceId: string, quoteId: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}`),
    getQuotePreview: (workspaceId: string, quoteId: string) =>
      request<PublicQuote>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/preview`),
    patchQuote: (workspaceId: string, quoteId: string, body: QuotePatchBody) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    addQuoteItem: (workspaceId: string, quoteId: string, body: QuoteItemIn) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/items`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchQuoteItem: (
      workspaceId: string,
      quoteId: string,
      itemId: string,
      body: Partial<QuoteItemIn> & { name?: string },
    ) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteQuoteItem: (workspaceId: string, quoteId: string, itemId: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/items/${itemId}`, {
        method: "DELETE",
      }),
    sendQuote: (workspaceId: string, quoteId: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/send`, { method: "POST" }),
    deleteQuote: (workspaceId: string, quoteId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}`, { method: "DELETE" }),
    cancelQuote: (workspaceId: string, quoteId: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/cancel`, { method: "POST" }),
    archiveQuote: (workspaceId: string, quoteId: string) =>
      request<{ ok: true; archived_at: string }>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/archive`,
        { method: "POST" },
      ),
    restoreQuote: (workspaceId: string, quoteId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/restore`, {
        method: "POST",
      }),
    duplicateQuote: (workspaceId: string, quoteId: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/duplicate`, { method: "POST" }),
    applyQuoteTemplate: (workspaceId: string, quoteId: string, body: { template_id?: string } = {}) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/apply-template`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    reviseQuote: (workspaceId: string, quoteId: string, reason?: string) => {
      const params = reason?.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : "";
      return request<QuoteOut>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/revise${params}`,
        { method: "POST" },
      );
    },
    shareQuote: (workspaceId: string, quoteId: string) =>
      request<{
        public_url: string;
        public_token: string;
        status?: string;
        link_created?: boolean;
        auto_sent?: boolean;
      }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/share`, { method: "POST" }),
    downloadQuotePdf: (workspaceId: string, quoteId: string) =>
      requestBlob(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/pdf`),
    downloadPublicQuotePdf: (token: string) =>
      requestBlob(`/api/v1/public/quotes/${encodeURIComponent(token)}/pdf`),
    revokeQuoteLink: (workspaceId: string, quoteId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/revoke-link`, {
        method: "POST",
      }),
    recordQuoteEvent: (
      workspaceId: string,
      quoteId: string,
      body: {
        event_type: "preview_opened" | "pdf_generated" | "whatsapp_share_initiated" | "share_link_copied";
        metadata?: Record<string, unknown>;
      },
    ) =>
      request<{ ok: true; event_type: string }>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/events`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    createQuoteSection: (
      workspaceId: string,
      quoteId: string,
      body: { name?: string; sort_order?: number } = {},
    ) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/sections`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchQuoteSection: (
      workspaceId: string,
      quoteId: string,
      sectionId: string,
      body: Partial<{
        name: string;
        sort_order: number;
        discount_type: string;
        discount_value: number;
        collapsed: boolean;
      }>,
    ) =>
      request<QuoteOut>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/sections/${sectionId}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    deleteQuoteSection: (workspaceId: string, quoteId: string, sectionId: string) =>
      request<QuoteOut>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/sections/${sectionId}`,
        { method: "DELETE" },
      ),
    duplicateQuoteSection: (workspaceId: string, quoteId: string, sectionId: string) =>
      request<QuoteOut>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/sections/${sectionId}/duplicate`,
        { method: "POST" },
      ),
    listQuoteAlternatives: (workspaceId: string, quoteId: string) =>
      request<{
        presentation_mode: string;
        approved_alternative_id?: string | null;
        items: QuoteAlternativeOut[];
      }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/alternatives`),
    enableQuoteAlternatives: (workspaceId: string, quoteId: string) =>
      request<{
        presentation_mode: string;
        approved_alternative_id?: string | null;
        items: QuoteAlternativeOut[];
      }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/alternatives/enable`, {
        method: "POST",
      }),
    patchQuoteAlternative: (
      workspaceId: string,
      quoteId: string,
      alternativeId: string,
      body: Partial<{
        label: string;
        sort_order: number;
        is_recommended: boolean;
        customer_summary: string | null;
      }>,
    ) =>
      request<QuoteAlternativeOut>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/alternatives/${alternativeId}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    generateCctvAlternatives: (
      workspaceId: string,
      quoteId: string,
      body?: { variant_axis?: "resolution" | "retention" },
    ) =>
      request<{
        presentation_mode: string;
        approved_alternative_id?: string | null;
        items: QuoteAlternativeOut[];
        cloned_line_count?: number;
      }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/cctv/generate-alternatives`, {
        method: "POST",
        body: JSON.stringify(body ?? {}),
      }),
    listQuotePackages: (workspaceId: string) =>
      request<{ items: QuotePackage[] }>(`/api/v1/workspaces/${workspaceId}/catalog/packages`),
    applyQuotePackage: (
      workspaceId: string,
      quoteId: string,
      body: { package_id: string; section_id?: string },
    ) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/apply-package`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    saveQuoteAsPackage: (
      workspaceId: string,
      quoteId: string,
      body: { name: string; description?: string; category?: string },
    ) =>
      request<QuotePackage>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/save-as-package`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    saveQuoteAsTemplate: (
      workspaceId: string,
      quoteId: string,
      body: { name_he: string; key?: string; description?: string; category?: string; include_terms?: boolean },
    ) =>
      request<QuoteTemplate>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/save-as-template`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    overrideQuoteMargin: (workspaceId: string, quoteId: string, reason: string) =>
      request<QuoteOut>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/margin-override`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    listQuoteVersions: (workspaceId: string, quoteId: string) =>
      request<{
        items: QuoteVersionMeta[];
        current_version: number;
        current_status?: string | null;
      }>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/versions`),
    getQuoteVersionDocument: (workspaceId: string, quoteId: string, version: number) =>
      request<PublicQuote>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/versions/${version}/document`,
      ),
    downloadQuoteVersionPdf: (workspaceId: string, quoteId: string, version: number) =>
      requestBlob(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/versions/${version}/pdf`),
    compareQuoteVersions: (
      workspaceId: string,
      quoteId: string,
      fromVersion: number,
      toVersion?: number,
    ) => {
      const params = new URLSearchParams({ from_version: String(fromVersion) });
      if (toVersion != null) params.set("to_version", String(toVersion));
      return request<QuoteRevisionCompare>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/versions/compare?${params}`,
      );
    },
    listQuoteEvents: (workspaceId: string, quoteId: string) =>
      request<{ items: QuoteEvent[] }>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/events`,
      ),
    getQuoteDocument: (workspaceId: string, quoteId: string) =>
      request<PublicQuote>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/document`),
    listCustomers: (
      workspaceId: string,
      opts: { q?: string; limit?: number; status?: string; cursor?: string | null } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<{ items: CustomerOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/customers?${params}`,
      );
    },
    previewCustomersCsv: (workspaceId: string, csvText: string) =>
      request<{
        rows: {
          row: number;
          display_name: string;
          phone?: string | null;
          email?: string | null;
          type: string;
          status: string;
          issues: string[];
          importable: boolean;
        }[];
        valid_count: number;
        error_count: number;
        errors: string[];
        too_large: boolean;
      }>(`/api/v1/workspaces/${workspaceId}/customers/import/preview`, {
        method: "POST",
        body: JSON.stringify({ csv_text: csvText }),
      }),
    importCustomersCsv: (workspaceId: string, csvText: string) =>
      request<{ created: number; skipped: number; errors: string[] }>(
        `/api/v1/workspaces/${workspaceId}/customers/import`,
        { method: "POST", body: JSON.stringify({ csv_text: csvText }) },
      ),
    exportCustomersCsv: (workspaceId: string, opts: { q?: string; status?: string } = {}) => {
      const params = new URLSearchParams();
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      const qs = params.toString();
      return requestCsv(`/api/v1/workspaces/${workspaceId}/customers/export${qs ? `?${qs}` : ""}`);
    },
    getCustomer: (workspaceId: string, customerId: string) =>
      request<CustomerOut>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}`),
    createCustomer: (
      workspaceId: string,
      body: {
        display_name: string;
        type?: string;
        status?: string;
        email?: string;
        phone?: string;
        legal_name?: string;
        notes?: string;
        billing_address?: Record<string, unknown> | null;
      },
    ) =>
      request<CustomerOut>(`/api/v1/workspaces/${workspaceId}/customers`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchCustomer: (
      workspaceId: string,
      customerId: string,
      body: Partial<{
        display_name: string;
        type: string;
        status: string;
        email: string | null;
        phone: string | null;
        legal_name: string | null;
        notes: string | null;
        billing_address: Record<string, unknown> | null;
      }>,
    ) =>
      request<CustomerOut>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteCustomer: (workspaceId: string, customerId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}`, {
        method: "DELETE",
      }),
    listCustomerContacts: (workspaceId: string, customerId: string) =>
      request<CustomerContact[]>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/contacts`),
    createCustomerContact: (
      workspaceId: string,
      customerId: string,
      body: { full_name: string; role_title?: string; email?: string; phone?: string; is_primary?: boolean },
    ) =>
      request<CustomerContact>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/contacts`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchCustomerContact: (
      workspaceId: string,
      customerId: string,
      contactId: string,
      body: {
        full_name?: string;
        role_title?: string | null;
        email?: string | null;
        phone?: string | null;
        is_primary?: boolean;
      },
    ) =>
      request<CustomerContact>(
        `/api/v1/workspaces/${workspaceId}/customers/${customerId}/contacts/${contactId}`,
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
      ),
    deleteCustomerContact: (workspaceId: string, customerId: string, contactId: string) =>
      request<{ ok: true }>(
        `/api/v1/workspaces/${workspaceId}/customers/${customerId}/contacts/${contactId}`,
        { method: "DELETE" },
      ),
    listSites: (
      workspaceId: string,
      opts: { customer_id?: string; q?: string; limit?: number; status?: string } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      return request<{ items: SiteOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/sites?${params}`,
      );
    },
    getSite: (workspaceId: string, siteId: string) =>
      request<SiteOut>(`/api/v1/workspaces/${workspaceId}/sites/${siteId}`),
    geocodeSite: (workspaceId: string, siteId: string) =>
      request<SiteOut>(`/api/v1/workspaces/${workspaceId}/sites/${siteId}/geocode`, {
        method: "POST",
      }),
    createSite: (
      workspaceId: string,
      body: {
        customer_id: string;
        name: string;
        address?: Record<string, unknown>;
        installation_status?: string;
        access_notes?: string;
        latitude?: number | null;
        longitude?: number | null;
      },
    ) =>
      request<SiteOut>(`/api/v1/workspaces/${workspaceId}/sites`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchSite: (
      workspaceId: string,
      siteId: string,
      body: Partial<{
        name: string;
        address: Record<string, unknown>;
        installation_status: string;
        access_notes: string | null;
        latitude: number | null;
        longitude: number | null;
      }>,
    ) =>
      request<SiteOut>(`/api/v1/workspaces/${workspaceId}/sites/${siteId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteSite: (workspaceId: string, siteId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/sites/${siteId}`, { method: "DELETE" }),
    listDocuments: (
      workspaceId: string,
      opts: { entity_type?: string; entity_id?: string; kind?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.entity_type) params.set("entity_type", opts.entity_type);
      if (opts.entity_id) params.set("entity_id", opts.entity_id);
      if (opts.kind) params.set("kind", opts.kind);
      return request<{ items: DocumentOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/documents?${params}`,
      );
    },
    createDocumentUpload: (
      workspaceId: string,
      body: {
        entity_type: string;
        entity_id: string;
        kind?: string;
        mime_type?: string;
        original_filename?: string;
        byte_size: number;
      },
    ) =>
      request<{
        document_id: string;
        storage_path: string;
        storage_bucket: string;
        upload_url: string;
        expires_in: number;
        reserved_bytes?: number;
      }>(`/api/v1/workspaces/${workspaceId}/documents/uploads`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    completeDocumentUpload: (
      workspaceId: string,
      documentId: string,
      body: { byte_size?: number; mime_type?: string; checksum?: string } = {},
    ) =>
      request<{ id: string; checksum?: string | null; mime_type?: string | null; byte_size?: number | null }>(
        `/api/v1/workspaces/${workspaceId}/documents/${documentId}/complete`,
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      ),
    getDocumentUrl: (workspaceId: string, documentId: string) =>
      request<{ url: string; expires_in: number }>(
        `/api/v1/workspaces/${workspaceId}/documents/${documentId}/url`,
      ),
    listLeads: (
      workspaceId: string,
      opts: {
        q?: string;
        status?: string;
        priority?: string;
        source?: string;
        customer_id?: string;
        site_id?: string;
        limit?: number;
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      if (opts.priority) params.set("priority", opts.priority);
      if (opts.source) params.set("source", opts.source);
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      if (opts.site_id) params.set("site_id", opts.site_id);
      return request<{ items: LeadOut[] }>(`/api/v1/workspaces/${workspaceId}/leads?${params}`);
    },
    getLead: (workspaceId: string, leadId: string) =>
      request<LeadOut>(`/api/v1/workspaces/${workspaceId}/leads/${leadId}`),
    createLead: (workspaceId: string, body: Partial<LeadOut> & { title: string }) =>
      request<LeadOut>(`/api/v1/workspaces/${workspaceId}/leads`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchLead: (workspaceId: string, leadId: string, body: Partial<LeadOut>) =>
      request<LeadOut>(`/api/v1/workspaces/${workspaceId}/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listProjects: (
      workspaceId: string,
      opts: { q?: string; status?: string; customer_id?: string; source_quote_id?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      if (opts.source_quote_id) params.set("source_quote_id", opts.source_quote_id);
      return request<{ items: ProjectOut[] }>(`/api/v1/workspaces/${workspaceId}/projects?${params}`);
    },
    getProject: (workspaceId: string, projectId: string) =>
      request<ProjectOut>(`/api/v1/workspaces/${workspaceId}/projects/${projectId}`),
    createProject: (
      workspaceId: string,
      body: { name: string; customer_id: string; site_id?: string; status?: string; source_quote_id?: string },
    ) =>
      request<ProjectOut>(`/api/v1/workspaces/${workspaceId}/projects`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    createProjectFromQuote: (workspaceId: string, body: { source_quote_id: string; site_id?: string | null }) =>
      request<ProjectOut>(`/api/v1/workspaces/${workspaceId}/projects/from-quote`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listProjectPlannedItems: (workspaceId: string, projectId: string) =>
      request<{ items: ProjectPlannedItemOut[] }>(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/planned-items`,
      ),
    previewCreateInstalledAssets: (workspaceId: string, projectId: string) =>
      request<CreateInstalledAssetsPreviewOut>(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/create-installed-assets/preview`,
      ),
    createInstalledAssets: (workspaceId: string, projectId: string) =>
      request<CreateInstalledAssetsResultOut>(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/create-installed-assets`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    patchProject: (workspaceId: string, projectId: string, body: Partial<{ name: string; status: string }>) =>
      request<ProjectOut>(`/api/v1/workspaces/${workspaceId}/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listServiceCalls: (
      workspaceId: string,
      opts: { q?: string; status?: string; site_id?: string; equipment_id?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      if (opts.site_id) params.set("site_id", opts.site_id);
      if (opts.equipment_id) params.set("equipment_id", opts.equipment_id);
      return request<{ items: ServiceCallOut[] }>(
        `/api/v1/workspaces/${workspaceId}/service-calls?${params}`,
      );
    },
    getServiceCall: (workspaceId: string, callId: string) =>
      request<ServiceCallOut>(`/api/v1/workspaces/${workspaceId}/service-calls/${callId}`),
    createServiceCall: (
      workspaceId: string,
      body: {
        title: string;
        customer_id: string;
        site_id: string;
        priority?: string;
        description?: string;
        system_id?: string | null;
        equipment_id?: string | null;
      },
    ) =>
      request<ServiceCallOut>(`/api/v1/workspaces/${workspaceId}/service-calls`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchServiceCall: (
      workspaceId: string,
      callId: string,
      body: Partial<{
        title: string;
        status: string;
        priority: string;
        description: string;
        system_id: string | null;
        equipment_id: string | null;
      }>,
    ) =>
      request<ServiceCallOut>(`/api/v1/workspaces/${workspaceId}/service-calls/${callId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    createJobFromServiceCall: (
      workspaceId: string,
      callId: string,
      body: { scheduled_for?: string; scheduled_end?: string; title?: string } = {},
    ) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/service-calls/${callId}/create-job`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listWarranties: (
      workspaceId: string,
      opts: { status?: string; site_id?: string; customer_id?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.status) params.set("status", opts.status);
      if (opts.site_id) params.set("site_id", opts.site_id);
      if (opts.customer_id) params.set("customer_id", opts.customer_id);
      return request<{ items: WarrantyOut[] }>(`/api/v1/workspaces/${workspaceId}/warranties?${params}`);
    },
    getWarranty: (workspaceId: string, warrantyId: string) =>
      request<WarrantyOut>(`/api/v1/workspaces/${workspaceId}/warranties/${warrantyId}`),
    createWarranty: (
      workspaceId: string,
      body: {
        customer_id: string;
        site_id?: string | null;
        type?: string;
        starts_on: string;
        ends_on: string;
        equipment_id?: string | null;
        title?: string | null;
        status?: string | null;
        policy?: Record<string, unknown> | null;
      },
    ) =>
      request<WarrantyOut>(`/api/v1/workspaces/${workspaceId}/warranties`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWarranty: (
      workspaceId: string,
      warrantyId: string,
      body: {
        status?: string;
        starts_on?: string;
        ends_on?: string;
        type?: string;
        equipment_id?: string | null;
        title?: string | null;
        policy?: Record<string, unknown> | null;
      },
    ) =>
      request<WarrantyOut>(`/api/v1/workspaces/${workspaceId}/warranties/${warrantyId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    runWarrantyReminders: (workspaceId: string) =>
      request<{ sent: number; skipped: number; recipients: number }>(
        `/api/v1/workspaces/${workspaceId}/warranties/run-reminders`,
        { method: "POST", body: "{}" },
      ),
    proposeMaintenanceQuote: (workspaceId: string, warrantyId: string) =>
      request<{ id: string }>(
        `/api/v1/workspaces/${workspaceId}/warranties/${warrantyId}/propose-maintenance`,
        { method: "POST", body: "{}" },
      ),
    globalSearch: (workspaceId: string, q: string, limit = 12) => {
      const params = new URLSearchParams({ q: q.trim(), limit: String(limit) });
      return request<GlobalSearchResponse>(`/api/v1/workspaces/${workspaceId}/search?${params}`);
    },
    listSystems: (workspaceId: string, siteId: string) =>
      request<{ items: SystemOut[] }>(
        `/api/v1/workspaces/${workspaceId}/systems?site_id=${encodeURIComponent(siteId)}`,
      ),
    createSystem: (
      workspaceId: string,
      body: {
        site_id: string;
        type?: string;
        name: string;
        status?: string;
        manufacturer?: string;
        model?: string;
      },
    ) =>
      request<SystemOut>(`/api/v1/workspaces/${workspaceId}/systems`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listEquipment: (workspaceId: string, siteId: string) =>
      request<{ items: EquipmentOut[] }>(
        `/api/v1/workspaces/${workspaceId}/equipment?site_id=${encodeURIComponent(siteId)}`,
      ),
    listEquipmentCatalogOptions: (
      workspaceId: string,
      opts: { q?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 12) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      return request<{
        items: Array<{
          id: string;
          name: string;
          sku?: string | null;
          manufacturer?: string | null;
          model?: string | null;
          kind?: string | null;
          category_id?: string | null;
          category_key?: string | null;
          category_name?: string | null;
        }>;
      }>(`/api/v1/workspaces/${workspaceId}/equipment/catalog-options?${params}`);
    },
    getEquipment: (workspaceId: string, equipmentId: string) =>
      request<EquipmentOut>(`/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}`),
    listEquipmentLifecycleActivity: (workspaceId: string, equipmentId: string) =>
      request<{ items: AssetLifecycleActivityOut[]; source: string }>(
        `/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}/lifecycle-activity`,
      ),
    getSiteNetworkOverview: (workspaceId: string, siteId: string) =>
      request<SiteNetworkOverviewOut>(
        `/api/v1/workspaces/${workspaceId}/sites/${siteId}/network-overview`,
      ),
    listSiteVlans: (workspaceId: string, siteId: string) =>
      request<{ items: SiteVlanOut[] }>(
        `/api/v1/workspaces/${workspaceId}/sites/${siteId}/vlans`,
      ),
    createSiteVlan: (
      workspaceId: string,
      body: {
        site_id: string;
        vlan_number: number;
        name: string;
        purpose?: string | null;
        description?: string | null;
      },
    ) =>
      request<SiteVlanOut>(`/api/v1/workspaces/${workspaceId}/vlans`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchSiteVlan: (
      workspaceId: string,
      vlanId: string,
      body: Partial<{ vlan_number: number; name: string; purpose: string | null; description: string | null }>,
    ) =>
      request<SiteVlanOut>(`/api/v1/workspaces/${workspaceId}/vlans/${vlanId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listSiteNetworks: (workspaceId: string, siteId: string) =>
      request<{ items: SiteNetworkOut[] }>(
        `/api/v1/workspaces/${workspaceId}/sites/${siteId}/networks`,
      ),
    createSiteNetwork: (
      workspaceId: string,
      body: {
        site_id: string;
        name: string;
        cidr: string;
        vlan_id?: string | null;
        gateway?: string | null;
        dhcp_enabled?: boolean;
        dhcp_start?: string | null;
        dhcp_end?: string | null;
        dns_primary?: string | null;
        dns_secondary?: string | null;
        purpose?: string | null;
        notes?: string | null;
      },
    ) =>
      request<SiteNetworkOut>(`/api/v1/workspaces/${workspaceId}/networks`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchSiteNetwork: (
      workspaceId: string,
      networkId: string,
      body: Partial<{
        name: string;
        cidr: string;
        vlan_id: string | null;
        gateway: string | null;
        dhcp_enabled: boolean;
        dhcp_start: string | null;
        dhcp_end: string | null;
        dns_primary: string | null;
        dns_secondary: string | null;
        purpose: string | null;
        notes: string | null;
      }>,
    ) =>
      request<SiteNetworkOut>(`/api/v1/workspaces/${workspaceId}/networks/${networkId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listSiteIpAddresses: (
      workspaceId: string,
      siteId: string,
      opts: { network_id?: string; status?: string; q?: string } = {},
    ) => {
      const params = new URLSearchParams();
      if (opts.network_id) params.set("network_id", opts.network_id);
      if (opts.status) params.set("status", opts.status);
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      const qs = params.toString();
      return request<{ items: SiteIpAddressOut[] }>(
        `/api/v1/workspaces/${workspaceId}/sites/${siteId}/ip-addresses${qs ? `?${qs}` : ""}`,
      );
    },
    listEquipmentIpAddresses: (workspaceId: string, equipmentId: string) =>
      request<{ items: SiteIpAddressOut[]; legacy_ip?: string | null; legacy_mac?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}/ip-addresses`,
      ),
    createSiteIpAddress: (
      workspaceId: string,
      body: {
        site_id: string;
        network_id: string;
        ip_address: string;
        vlan_id?: string | null;
        equipment_id?: string | null;
        hostname?: string | null;
        mac_address?: string | null;
        assignment_type?: string;
        status?: string | null;
        notes?: string | null;
      },
    ) =>
      request<SiteIpAddressOut>(`/api/v1/workspaces/${workspaceId}/ip-addresses`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchSiteIpAddress: (
      workspaceId: string,
      ipId: string,
      body: Partial<{
        network_id: string;
        ip_address: string;
        vlan_id: string | null;
        equipment_id: string | null;
        hostname: string | null;
        mac_address: string | null;
        assignment_type: string;
        status: string;
        notes: string | null;
        clear_equipment: boolean;
      }>,
    ) =>
      request<SiteIpAddressOut>(`/api/v1/workspaces/${workspaceId}/ip-addresses/${ipId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteSiteIpAddress: (workspaceId: string, ipId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${workspaceId}/ip-addresses/${ipId}`, {
        method: "DELETE",
      }),
    listSiteAssetConnections: (workspaceId: string, siteId: string) =>
      request<{ items: AssetConnectionOut[] }>(
        `/api/v1/workspaces/${workspaceId}/sites/${siteId}/asset-connections`,
      ),
    listEquipmentAssetConnections: (workspaceId: string, equipmentId: string) =>
      request<{ items: AssetConnectionOut[] }>(
        `/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}/asset-connections`,
      ),
    getSiteTopology: (workspaceId: string, siteId: string) =>
      request<SiteTopologyOut>(`/api/v1/workspaces/${workspaceId}/sites/${siteId}/topology`),
    createAssetConnection: (
      workspaceId: string,
      body: {
        site_id: string;
        source_equipment_id: string;
        target_equipment_id: string;
        connection_type?: string;
        source_port?: string | null;
        target_port?: string | null;
        notes?: string | null;
      },
    ) =>
      request<AssetConnectionOut>(`/api/v1/workspaces/${workspaceId}/asset-connections`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchAssetConnection: (
      workspaceId: string,
      connectionId: string,
      body: Partial<{
        target_equipment_id: string;
        connection_type: string;
        source_port: string | null;
        target_port: string | null;
        notes: string | null;
      }>,
    ) =>
      request<AssetConnectionOut>(`/api/v1/workspaces/${workspaceId}/asset-connections/${connectionId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteAssetConnection: (workspaceId: string, connectionId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${workspaceId}/asset-connections/${connectionId}`, {
        method: "DELETE",
      }),
    createEquipment: (
      workspaceId: string,
      body: {
        site_id: string;
        name: string;
        category?: string;
        status?: string;
        system_id?: string;
        zone_id?: string | null;
        manufacturer?: string;
        model?: string;
        serial?: string;
        mac?: string | null;
        ip?: string;
        location_note?: string;
        installed_at?: string | null;
        product_id?: string | null;
        project_id?: string | null;
        project_planned_item_id?: string | null;
        asset_code?: string | null;
      },
    ) =>
      request<EquipmentOut>(`/api/v1/workspaces/${workspaceId}/equipment`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchEquipment: (
      workspaceId: string,
      equipmentId: string,
      body: Partial<{
        name: string;
        category: string;
        status: string;
        system_id: string | null;
        zone_id: string | null;
        manufacturer: string | null;
        model: string | null;
        serial: string | null;
        mac: string | null;
        ip: string | null;
        location_note: string | null;
        installed_at: string | null;
        product_id: string | null;
        project_id: string | null;
        project_planned_item_id: string | null;
        asset_code: string | null;
      }>,
    ) =>
      request<EquipmentOut>(`/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteEquipment: (workspaceId: string, equipmentId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${workspaceId}/equipment/${equipmentId}`, {
        method: "DELETE",
      }),
    listJobs: (
      workspaceId: string,
      opts: {
        q?: string;
        status?: string;
        site_id?: string;
        service_call_id?: string;
        project_id?: string;
        assignment?: "assigned" | "unassigned";
        include_assignees?: boolean;
        include_context?: boolean;
        limit?: number;
        cursor?: string;
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.status) params.set("status", opts.status);
      if (opts.site_id) params.set("site_id", opts.site_id);
      if (opts.service_call_id) params.set("service_call_id", opts.service_call_id);
      if (opts.project_id) params.set("project_id", opts.project_id);
      if (opts.assignment) params.set("assignment", opts.assignment);
      if (opts.include_assignees) params.set("include_assignees", "true");
      if (opts.include_context) params.set("include_context", "true");
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<{ items: JobOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/jobs?${params}`,
      );
    },
    getJob: (workspaceId: string, jobId: string) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}`),
    createJob: (
      workspaceId: string,
      body: {
        title: string;
        customer_id: string;
        site_id: string;
        kind?: string;
        scheduled_for?: string;
        scheduled_end?: string;
        project_id?: string;
        service_call_id?: string;
        priority?: string;
      },
      /** DEMO-3.3: same key = same job (double click / retry never creates a second one). */
      opts?: { idempotencyKey?: string },
    ) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : undefined,
      }),
    /** DEMO-3.1: optional visit time in the same step. */
    assignJob: (
      workspaceId: string,
      jobId: string,
      body: { user_id: string; scheduled_for?: string; scheduled_end?: string },
    ) =>
      request<{
        job_id: string;
        user_id: string;
        scheduled_for?: string | null;
        scheduled_end?: string | null;
        assigned_at?: string | null;
        assigned_by?: string | null;
        assignees: JobAssigneeOut[];
        reassigned: boolean;
        warranty_months_missing?: boolean;
        warranty_months_warning?: string | null;
      }>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/assign`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    /** DEMO-3.1: edit a job (title, kind, priority, visit time). */
    patchJob: (
      workspaceId: string,
      jobId: string,
      body: { title?: string; kind?: string; priority?: string; scheduled_for?: string; scheduled_end?: string },
    ) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    /** DEMO-4.1: the customer signs on site (name + PNG data URL). */
    signJob: (workspaceId: string, jobId: string, body: { signer_name: string; signature_data_url: string }) =>
      request<{ job_id: string; document_id: string; signer_name: string; signed_at: string; signed_by: string }>(
        `/api/v1/workspaces/${workspaceId}/jobs/${jobId}/signature`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    enRouteJob: (workspaceId: string, jobId: string) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/en-route`, { method: "POST" }),
    arrivedJob: (workspaceId: string, jobId: string) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/arrived`, { method: "POST" }),
    startJob: (workspaceId: string, jobId: string) =>
      request<JobOut>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/start`, { method: "POST" }),
    completeJob: (
      workspaceId: string,
      jobId: string,
      body: { completion_notes?: string; delivery?: Record<string, unknown> } = {},
      opts: { idempotencyKey?: string } = {},
    ) =>
      request<JobCompleteResult>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/complete`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : undefined,
      }),
    getJobHandover: (workspaceId: string, jobId: string) =>
      request<JobHandoverStatus>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover`),
    patchJobHandoverDelivery: (
      workspaceId: string,
      jobId: string,
      body: { delivery: Record<string, unknown>; finalize?: boolean },
    ) =>
      request<{ delivery: Record<string, unknown>; delivery_public?: Record<string, unknown> | null }>(
        `/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/delivery`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    downloadJobHandoverPdf: (workspaceId: string, jobId: string, form: "digital" | "physical" = "digital") =>
      requestBlob(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/pdf?form=${form}`),
    markJobHandoverPhysicalPrint: (workspaceId: string, jobId: string) =>
      request<{
        delivery: Record<string, unknown>;
        delivery_public?: Record<string, unknown> | null;
        pdf_path?: string;
      }>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/physical/print`, { method: "POST" }),
    attachJobHandoverPhysicalSignedCopy: (
      workspaceId: string,
      jobId: string,
      body: {
        document_id: string;
        checksum: string;
        original_filename?: string;
        mime_type?: string;
        notes?: string;
      },
    ) =>
      request<{ delivery: Record<string, unknown>; delivery_public?: Record<string, unknown> | null }>(
        `/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/physical/signed-copy`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    createJobHandoverLink: (workspaceId: string, jobId: string) =>
      request<{
        handover_url: string;
        expires_at: string;
        ready_for_final?: boolean;
        issues?: Array<{ code: string; message: string }>;
      }>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/link`, { method: "POST" }),
    revokeJobHandoverLink: (workspaceId: string, jobId: string) =>
      request<{ status: string }>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/handover/revoke`, {
        method: "POST",
      }),
    getPublicHandover: (token: string) => request<PublicHandoverCertificate>(`/api/v1/public/handover/${token}`),
    downloadPublicHandoverPdf: (token: string, form: "digital" | "physical" = "digital") =>
      requestBlob(`/api/v1/public/handover/${token}/pdf?form=${form}`),
    listJobChecklist: (workspaceId: string, jobId: string) =>
      request<JobChecklistItem[]>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/checklist`),
    patchJobChecklistItem: (
      workspaceId: string,
      jobId: string,
      itemId: string,
      body: { completed?: boolean; not_applicable?: boolean; notes?: string | null; photo_document_id?: string | null },
    ) =>
      request<JobChecklistItem>(`/api/v1/workspaces/${workspaceId}/jobs/${jobId}/checklist/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listTasks: (
      workspaceId: string,
      opts: { status?: string; type?: string; lead_id?: string; q?: string; limit?: number; cursor?: string | null } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.status) params.set("status", opts.status);
      if (opts.type) params.set("type", opts.type);
      if (opts.lead_id) params.set("lead_id", opts.lead_id);
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<{ items: TaskOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/tasks?${params}`,
      );
    },
    exportTasksCsv: (
      workspaceId: string,
      opts: { status?: string; type?: string; lead_id?: string; q?: string } = {},
    ) => {
      const params = new URLSearchParams();
      if (opts.status) params.set("status", opts.status);
      if (opts.type) params.set("type", opts.type);
      if (opts.lead_id) params.set("lead_id", opts.lead_id);
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      const qs = params.toString();
      return requestCsv(`/api/v1/workspaces/${workspaceId}/tasks/export${qs ? `?${qs}` : ""}`);
    },
    createTask: (workspaceId: string, body: Partial<TaskOut> & { title: string }) =>
      request<TaskOut>(`/api/v1/workspaces/${workspaceId}/tasks`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchTask: (workspaceId: string, taskId: string, body: Partial<TaskOut>) =>
      request<TaskOut>(`/api/v1/workspaces/${workspaceId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteTask: (workspaceId: string, taskId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${workspaceId}/tasks/${taskId}`, {
        method: "DELETE",
      }),
    listKnowledge: (workspaceId: string, opts: { q?: string; category?: string; limit?: number } = {}) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.category) params.set("category", opts.category);
      return request<{ items: KnowledgeOut[] }>(`/api/v1/workspaces/${workspaceId}/knowledge?${params}`);
    },
    createKnowledge: (workspaceId: string, body: { title: string; body: string; category?: string }) =>
      request<KnowledgeOut>(`/api/v1/workspaces/${workspaceId}/knowledge`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchKnowledge: (
      workspaceId: string,
      articleId: string,
      body: Partial<{ title: string; body: string; category: string }>,
    ) =>
      request<KnowledgeOut>(`/api/v1/workspaces/${workspaceId}/knowledge/${articleId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    recommendCctv: (workspaceId: string, body: CctvRecommendIn) =>
      request<SystemRecommendation>(`/api/v1/workspaces/${workspaceId}/cctv/recommend`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listSystemDesigns: (workspaceId: string, quoteId: string) =>
      request<{ items: SystemDesign[] }>(
        `/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/system-designs`,
      ),
    createSystemDesign: (workspaceId: string, quoteId: string, body: SystemDesignCreateIn) =>
      request<SystemDesign>(`/api/v1/workspaces/${workspaceId}/quotes/${quoteId}/system-designs`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSystemDesign: (workspaceId: string, designId: string) =>
      request<SystemDesign>(`/api/v1/workspaces/${workspaceId}/system-designs/${designId}`),
    patchSystemDesign: (workspaceId: string, designId: string, body: SystemDesignPatchIn) =>
      request<SystemDesign>(`/api/v1/workspaces/${workspaceId}/system-designs/${designId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteSystemDesign: (workspaceId: string, designId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${workspaceId}/system-designs/${designId}`, {
        method: "DELETE",
      }),
    applySystemDesign: (workspaceId: string, designId: string, body: SystemDesignApplyIn) =>
      request<SystemDesignApplyResult>(
        `/api/v1/workspaces/${workspaceId}/system-designs/${designId}/apply`,
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      ),
    listCatalogProducts: (
      workspaceId: string,
      opts: {
        q?: string;
        kind?: string;
        category_id?: string;
        limit?: number;
        cursor?: string | null;
        include_inactive?: boolean;
        active?: boolean;
        /** `recent` = newest created_at first (quick-add «אחרונים»). */
        sort?: "recent" | "name" | "default";
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 100) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.kind) params.set("kind", opts.kind);
      if (opts.category_id) params.set("category_id", opts.category_id);
      if (opts.cursor) params.set("cursor", opts.cursor);
      if (opts.include_inactive) params.set("include_inactive", "true");
      if (opts.active === false) params.set("active", "false");
      if (opts.sort) params.set("sort", opts.sort);
      return request<{ items: CatalogProduct[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/catalog/products?${params}`,
      );
    },
    /** Q2.7: load the starter CCTV catalog (idempotent; existing SKUs are skipped). */
    loadStarterCatalog: (workspaceId: string) =>
      request<{ inserted: number; skipped: number; missing_category: number }>(
        `/api/v1/workspaces/${workspaceId}/catalog/starter`,
        { method: "POST" },
      ),
    createCatalogProduct: (
      workspaceId: string,
      body: {
        name: string;
        sku?: string;
        kind?: string;
        list_price?: number;
        cost?: number;
        description?: string;
        unit?: string;
        category_id?: string;
        is_active?: boolean;
        manufacturer?: string | null;
        model?: string | null;
        attributes?: Record<string, unknown>;
      },
    ) =>
      request<CatalogProduct>(`/api/v1/workspaces/${workspaceId}/catalog/products`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchCatalogProduct: (
      workspaceId: string,
      productId: string,
      body: {
        name?: string;
        sku?: string;
        kind?: string;
        list_price?: number;
        cost?: number;
        description?: string;
        unit?: string;
        category_id?: string | null;
        is_active?: boolean;
        manufacturer?: string | null;
        model?: string | null;
        attributes?: Record<string, unknown>;
      },
    ) =>
      request<CatalogProduct>(`/api/v1/workspaces/${workspaceId}/catalog/products/${productId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteCatalogProduct: (workspaceId: string, productId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/catalog/products/${productId}`, {
        method: "DELETE",
      }),
    bulkDeleteCatalogProducts: (workspaceId: string, ids: string[]) =>
      request<{ ok: true; deleted: number; requested: number }>(
        `/api/v1/workspaces/${workspaceId}/catalog/products/bulk-delete`,
        {
          method: "POST",
          body: JSON.stringify({ ids }),
        },
      ),
    getCatalogProduct: (workspaceId: string, productId: string) =>
      request<CatalogProduct>(`/api/v1/workspaces/${workspaceId}/catalog/products/${productId}`),
    listCatalogCategories: (workspaceId: string) =>
      request<{ items: CatalogCategory[] }>(`/api/v1/workspaces/${workspaceId}/catalog/categories`),
    ensureCatalogDefaults: (workspaceId: string) =>
      request<{ ok: boolean; roots: number; leaves: number; categories: number }>(
        `/api/v1/workspaces/${workspaceId}/catalog/ensure-defaults`,
        { method: "POST", body: "{}" },
      ),
    bulkCatalogPricing: (
      workspaceId: string,
      body: {
        mode: "markup_percent" | "multiplier";
        value: number;
        only_missing_list_price?: boolean;
        category_id?: string | null;
        manufacturer?: string | null;
        dry_run?: boolean;
        limit?: number;
      },
    ) =>
      request<{
        dry_run: boolean;
        matched: number;
        will_update: number;
        updated: number;
        skipped: number;
        sample: Array<{
          id: string;
          sku: string | null;
          name: string | null;
          cost: number;
          list_price_before: number;
          list_price_after: number;
        }>;
        mode: string;
        value: number;
      }>(`/api/v1/workspaces/${workspaceId}/catalog/products/bulk-pricing`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    catalogImportTargets: (workspaceId: string) =>
      request<CatalogImportTargets>(`/api/v1/workspaces/${workspaceId}/catalog/import/targets`),
    catalogImportTemplate: (workspaceId: string) =>
      requestBlob(`/api/v1/workspaces/${workspaceId}/catalog/import/template`),
    catalogImportParse: (workspaceId: string, file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return request<CatalogImportParseResult>(`/api/v1/workspaces/${workspaceId}/catalog/import/parse`, {
        method: "POST",
        body: fd,
      });
    },
    catalogImportPreview: (workspaceId: string, body: CatalogImportPreviewIn) =>
      request<CatalogImportPreviewResult>(`/api/v1/workspaces/${workspaceId}/catalog/import/preview`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    catalogImportCommit: (workspaceId: string, body: CatalogImportCommitIn) =>
      request<CatalogImportCommitResult>(`/api/v1/workspaces/${workspaceId}/catalog/import/commit`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listQuoteTemplates: (workspaceId: string) =>
      request<{ items: QuoteTemplate[] }>(`/api/v1/workspaces/${workspaceId}/catalog/templates`),
    getPublicQuote: (token: string) =>
      request<PublicQuote>(`/api/v1/public/quotes/${encodeURIComponent(token)}`),
    approvePublicQuote: (
      token: string,
      body: {
        name?: string;
        user_agent?: string;
        terms_accepted?: boolean;
        signature_data_url?: string;
        chosen_alternative_id?: string;
      } = {},
    ) =>
      request<PublicQuote>(`/api/v1/public/quotes/${encodeURIComponent(token)}/approve`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    rejectPublicQuote: (token: string, body: { reason?: string; user_agent?: string } = {}) =>
      request<PublicQuote>(`/api/v1/public/quotes/${encodeURIComponent(token)}/reject`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    requestPublicPortalOffer: (token: string) =>
      request<PublicPortalOffer>(`/api/v1/public/quotes/${encodeURIComponent(token)}/portal-offer`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    listMembers: (workspaceId: string) =>
      request<MemberOut[]>(`/api/v1/workspaces/${workspaceId}/members`),
    getUsage: (workspaceId: string) =>
      request<WorkspaceUsage>(`/api/v1/workspaces/${workspaceId}/usage`),
    createBillingUpgradeRequest: (
      workspaceId: string,
      body: {
        target_plan_key?: string;
        message?: string;
        requested_extra_seats?: number;
        estimated_monthly_ils_before_vat?: number;
        contact_name?: string;
        contact_phone?: string;
        contact_email?: string;
      } = {},
    ) =>
      request<{
        id: string;
        workspace_id: string;
        current_plan_key?: string;
        target_plan_key?: string | null;
        message?: string | null;
        requested_extra_seats?: number;
        estimated_monthly_ils_before_vat?: number | null;
        contact_name?: string | null;
        contact_phone?: string | null;
        contact_email?: string | null;
        status: string;
        created_at?: string;
      }>(`/api/v1/workspaces/${workspaceId}/billing/upgrade-requests`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchMember: (
      workspaceId: string,
      memberId: string,
      body: { role_key?: string; workspace_role_key?: string; status?: "active" | "disabled" },
    ) =>
      request<MemberOut>(`/api/v1/workspaces/${workspaceId}/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    getWorkspaceSettings: (workspaceId: string) =>
      request<WorkspaceSettingsOut>(`/api/v1/workspaces/${workspaceId}/settings`),
    patchWorkspaceSettings: (
      workspaceId: string,
      body: Partial<
        Pick<
          WorkspaceSettingsOut,
          "branding" | "quotes" | "taxes" | "scheduling" | "notifications" | "localization"
        >
      >,
    ) =>
      request<WorkspaceSettingsOut>(`/api/v1/workspaces/${workspaceId}/settings`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    /** Q2.6: hourly labor rate for service lines (null until the workspace sets one). */
    getLaborRate: (workspaceId: string) =>
      request<LaborRateOut>(`/api/v1/workspaces/${workspaceId}/settings/labor-rate`),
    putLaborRate: (workspaceId: string, laborHourlyRate: number | null) =>
      request<LaborRateOut>(`/api/v1/workspaces/${workspaceId}/settings/labor-rate`, {
        method: "PUT",
        body: JSON.stringify({ labor_hourly_rate: laborHourlyRate }),
      }),
    listWorkspaceRoles: (workspaceId: string) =>
      request<WorkspaceRoleOut[]>(`/api/v1/workspaces/${workspaceId}/roles`),
    createWorkspaceRole: (
      workspaceId: string,
      body: { label_he: string; description?: string; base_role_key?: string; grants?: string[] },
    ) =>
      request<WorkspaceRoleOut>(`/api/v1/workspaces/${workspaceId}/roles`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWorkspaceRole: (
      workspaceId: string,
      roleId: string,
      body: { label_he?: string; description?: string; grants?: string[] },
    ) =>
      request<WorkspaceRoleOut>(`/api/v1/workspaces/${workspaceId}/roles/${roleId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listPdfTemplates: (workspaceId: string) =>
      request<PdfDocumentTemplateOut[]>(`/api/v1/workspaces/${workspaceId}/pdf-templates`),
    createPdfTemplate: (
      workspaceId: string,
      body: {
        name: string;
        doc_type?: "quote" | "service" | "project";
        status?: "active" | "draft" | "archived";
        is_default?: boolean;
        config?: Record<string, unknown>;
      },
    ) =>
      request<PdfDocumentTemplateOut>(`/api/v1/workspaces/${workspaceId}/pdf-templates`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchPdfTemplate: (
      workspaceId: string,
      templateId: string,
      body: {
        name?: string;
        status?: "active" | "draft" | "archived";
        is_default?: boolean;
        config?: Record<string, unknown>;
      },
    ) =>
      request<PdfDocumentTemplateOut>(`/api/v1/workspaces/${workspaceId}/pdf-templates/${templateId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    duplicatePdfTemplate: (workspaceId: string, templateId: string) =>
      request<PdfDocumentTemplateOut>(
        `/api/v1/workspaces/${workspaceId}/pdf-templates/${templateId}/duplicate`,
        { method: "POST", body: "{}" },
      ),
    previewPdfTemplate: (
      workspaceId: string,
      templateId: string,
      body?: { name?: string; config?: Record<string, unknown> },
      inline = true,
      signal?: AbortSignal,
    ) => {
      const q = inline ? "?inline=true" : "?inline=false";
      return requestBlob(`/api/v1/workspaces/${workspaceId}/pdf-templates/${templateId}/preview${q}`, {
        method: "POST",
        body: JSON.stringify(body ?? {}),
        headers: { "Content-Type": "application/json" },
        signal,
      });
    },
    getCompanyProfile: (workspaceId: string) =>
      request<{ workspace_id: string; profile: Record<string, unknown>; missing_for_quote: string[] }>(
        `/api/v1/workspaces/${workspaceId}/company-profile`,
      ),
    createCompanyLogoUpload: (
      workspaceId: string,
      body: { original_filename?: string; mime_type: string; byte_size: number },
    ) =>
      request<{
        logo_asset_id: string;
        logo_bucket: string;
        logo_storage_path: string;
        upload_url: string;
        expires_in: number;
        mime_type: string;
        max_bytes: number;
      }>(`/api/v1/workspaces/${workspaceId}/company-profile/logo-upload`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    completeCompanyLogo: (
      workspaceId: string,
      body: {
        logo_asset_id: string;
        logo_storage_path: string;
        logo_bucket?: string;
        mime_type?: string;
      },
    ) =>
      request<{ workspace_id: string; profile: Record<string, unknown>; missing_for_quote: string[] }>(
        `/api/v1/workspaces/${workspaceId}/company-profile/logo-complete`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    previewCompanyDocument: (workspaceId: string, documentType: "quote" | "tax_invoice" = "quote") => {
      const q = new URLSearchParams({ document_type: documentType, inline: "true" });
      return requestBlob(`/api/v1/workspaces/${workspaceId}/company-profile/document-preview?${q}`, {
        method: "POST",
        body: "{}",
        headers: { "Content-Type": "application/json" },
      });
    },
    createInvitation: (workspaceId: string, body: { email: string; role_key?: string }) =>
      request<InviteOut>(`/api/v1/workspaces/${workspaceId}/invitations`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listInvitations: (workspaceId: string) =>
      request<WorkspaceInvitation[]>(`/api/v1/workspaces/${workspaceId}/invitations`),
    revokeInvitation: (workspaceId: string, invitationId: string) =>
      request<WorkspaceInvitation>(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/revoke`, {
        method: "POST",
      }),
    reissueInvitation: (workspaceId: string, invitationId: string) =>
      request<InviteOut>(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/reissue`, {
        method: "POST",
      }),
    peekInvitation: (token: string) => {
      const params = new URLSearchParams({ token });
      return request<InvitePreview>(`/api/v1/invitations/peek?${params.toString()}`);
    },
    peekInvitationPublic: (token: string) => {
      const params = new URLSearchParams({ token });
      return request<InvitePreview>(`/api/v1/invitations/public-peek?${params.toString()}`);
    },
    acceptInvitation: (token: string) =>
      request<InviteAcceptResult>("/api/v1/invitations/accept", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    listCustomerPortal: (workspaceId: string, customerId: string) =>
      request<{ access: PortalAccess[] }>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal`),
    enableCustomerPortal: (workspaceId: string, customerId: string, body: { email: string }) =>
      request<PortalAccess>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    copyCustomerPortalLink: (workspaceId: string, customerId: string, accessId: string) =>
      request<PortalAccess>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal/${accessId}/link`, {
        method: "POST",
      }),
    resendCustomerPortal: (workspaceId: string, customerId: string, accessId: string) =>
      request<PortalAccess>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal/${accessId}/resend`, {
        method: "POST",
      }),
    revokeCustomerPortal: (workspaceId: string, customerId: string, accessId: string) =>
      request<PortalAccess>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal/${accessId}/revoke`, {
        method: "POST",
      }),
    updateCustomerPortalScope: (
      workspaceId: string,
      customerId: string,
      accessId: string,
      body: { scope: PortalAccessScope; site_ids: string[] },
    ) =>
      request<PortalAccess>(`/api/v1/workspaces/${workspaceId}/customers/${customerId}/portal/${accessId}/scope`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    peekPortalInvite: (token: string) => {
      const params = new URLSearchParams({ token });
      return request<PortalInvitePreview>(`/api/v1/portal/invites/peek?${params.toString()}`);
    },
    acceptPortalInvite: (token: string) =>
      request<{ access_id: string; status: string }>("/api/v1/portal/invites/accept", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    requestPortalOtpCode: (phone: string) =>
      request<{ status: string; debug_code?: string }>("/api/v1/portal/otp/request-code", {
        method: "POST",
        body: JSON.stringify({ phone }),
      }),
    verifyPortalOtp: (phone: string, code: string) =>
      request<{
        token: string;
        expires_at?: string;
        grants: Array<{ access_id: string; customer_id: string; workspace_id: string }>;
        debug_code?: string;
      }>("/api/v1/portal/otp/verify", {
        method: "POST",
        body: JSON.stringify({ phone, code }),
      }),
    logoutPortalOtp: () =>
      request<{ status: string }>("/api/v1/portal/otp/logout", {
        method: "POST",
      }),
    getPortalSession: () => request<PortalSession>("/api/v1/portal/session"),
    getPortalHome: (accessId: string) => request<PortalHome>(`/api/v1/portal/access/${accessId}`),
    getPortalDocumentUrl: (accessId: string, documentId: string) =>
      request<{ url: string }>(`/api/v1/portal/access/${accessId}/documents/${documentId}/url`, {
        method: "POST",
      }),
    createPortalServiceCall: (
      accessId: string,
      body: {
        site_id: string;
        title: string;
        description?: string;
        priority?: string;
        equipment_id?: string;
      },
    ) =>
      request<PortalHome["service"][number]>(`/api/v1/portal/access/${accessId}/service-calls`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    createPortalServiceCallPhotoUpload: (
      accessId: string,
      callId: string,
      body: { mime_type: string; original_filename?: string; byte_size: number },
    ) =>
      request<{
        document_id: string;
        storage_bucket: string;
        storage_path: string;
        upload_url: string;
        expires_in: number;
      }>(`/api/v1/portal/access/${accessId}/service-calls/${callId}/photos/upload`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    completePortalServiceCallPhotoUpload: (
      accessId: string,
      callId: string,
      documentId: string,
      body: { byte_size?: number; mime_type?: string } = {},
    ) =>
      request<{ id: string; byte_size?: number | null }>(
        `/api/v1/portal/access/${accessId}/service-calls/${callId}/photos/${documentId}/complete`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    openPortalQuote: (accessId: string, quoteId: string) =>
      request<{ public_path: string }>(`/api/v1/portal/access/${accessId}/quotes/${quoteId}/open`, {
        method: "POST",
      }),
    getPortalSignedQuotePdf: (accessId: string, quoteId: string) =>
      request<{ url: string; document_id?: string; filename?: string | null; ephemeral?: boolean }>(
        `/api/v1/portal/access/${accessId}/quotes/${quoteId}/signed-pdf`,
        { method: "POST" },
      ),
    listAudit: (workspaceId: string) =>
      request<AuditItem[]>(`/api/v1/workspaces/${workspaceId}/audit`),
    getSecurityCenter: (workspaceId: string) =>
      request<SecurityCenter>(`/api/v1/workspaces/${workspaceId}/security`),
    getAuthzCatalog: () => request<AuthzCatalog>("/api/v1/authz/catalog"),
    listFeedback: (workspaceId?: string) => {
      const params = new URLSearchParams();
      if (workspaceId) params.set("workspace_id", workspaceId);
      const q = params.toString();
      return request<FeedbackReport[]>(`/api/v1/feedback${q ? `?${q}` : ""}`);
    },
    createFeedback: (body: {
      workspace_id: string;
      report_type: "bug" | "feature" | "general";
      title: string;
      body: string;
      severity?: string;
      page_url?: string;
      user_agent?: string;
      viewport?: string;
      screenshot_url?: string;
    }) =>
      request<FeedbackReport>("/api/v1/feedback", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listFeatureFlags: (workspaceId?: string) => {
      const params = new URLSearchParams();
      if (workspaceId) params.set("workspace_id", workspaceId);
      const q = params.toString();
      return request<FeatureFlag[]>(`/api/v1/feature-flags${q ? `?${q}` : ""}`);
    },
    adminSummary: () => request<AdminSummary>("/api/v1/admin/summary"),
    adminArchive: (opts: { kind?: "workspaces" | "profiles" | "soft_users" | "all"; q?: string; batch?: string; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (opts.kind) params.set("kind", opts.kind);
      if (opts.q) params.set("q", opts.q);
      if (opts.batch) params.set("batch", opts.batch);
      if (opts.limit) params.set("limit", String(opts.limit));
      const q = params.toString();
      return request<AdminArchiveResponse>(`/api/v1/admin/archive${q ? `?${q}` : ""}`);
    },
    adminArchiveProfile: (profileId: string) =>
      request<AdminArchiveProfile>(`/api/v1/admin/archive/profiles/${profileId}`),
    adminRestoreArchiveProfile: (
      profileId: string,
      body: { workspace_id: string; role_key: "owner" | "manager" | "sales" | "technician" | "viewer" | "administrator" },
    ) =>
      request<AdminArchiveRestoreResult>(`/api/v1/admin/archive/profiles/${profileId}/restore`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adminOrganizations: () => request<AdminOrganization[]>("/api/v1/admin/organizations"),
    adminCreateOrganization: (body: {
      name: string;
      plan_key?: string;
      is_beta?: boolean;
      beta_program?: string;
      internal_note?: string | null;
    }) =>
      request<AdminOrganization>("/api/v1/admin/organizations", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adminPatchOrganization: (workspaceId: string, body: { is_beta?: boolean; beta_program?: string }) =>
      request<AdminOrganization>(`/api/v1/admin/organizations/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    adminWorkspaceSubscription: (workspaceId: string) =>
      request<AdminWorkspaceSubscriptionResponse>(`/api/v1/admin/organizations/${workspaceId}/subscription`),
    adminPatchWorkspaceSubscription: (
      workspaceId: string,
      body: {
        plan_key?: string;
        period_end?: string | null;
        note?: string | null;
        status?: "trialing" | "active" | "past_due" | "canceled" | "manual";
        extra_seats?: number;
        locked_price_ils_before_vat?: number | null;
      },
    ) =>
      request<{ subscription: WorkspaceSubscriptionAdmin }>(
        `/api/v1/admin/organizations/${workspaceId}/subscription`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    adminBillingUpgradeRequests: (params: { status?: string } = {}) => {
      const q = new URLSearchParams();
      if (params.status) q.set("status", params.status);
      return request<BillingUpgradeRequest[]>(`/api/v1/admin/billing-upgrade-requests${q.size ? `?${q}` : ""}`);
    },
    adminPatchBillingUpgradeRequest: (
      id: string,
      body: { status?: BillingUpgradeRequest["status"]; internal_note?: string },
    ) =>
      request<BillingUpgradeRequest>(`/api/v1/admin/billing-upgrade-requests/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    adminWorkspaceProducts: (workspaceId: string) =>
      request<WorkspaceProductsResponse>(`/api/v1/admin/workspaces/${workspaceId}/products`),
    adminSetWorkspaceProductOverride: (
      workspaceId: string,
      body: { feature_key: string; enabled: boolean },
    ) =>
      request<WorkspaceProductsResponse>(`/api/v1/admin/workspaces/${workspaceId}/products/overrides`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    adminMemberships: (opts: { workspace_id?: string; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (opts.workspace_id) params.set("workspace_id", opts.workspace_id);
      if (opts.limit) params.set("limit", String(opts.limit));
      const q = params.toString();
      return request<AdminMembership[]>(`/api/v1/admin/memberships${q ? `?${q}` : ""}`);
    },
    adminInvitations: (opts: { workspace_id?: string; status?: string; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (opts.workspace_id) params.set("workspace_id", opts.workspace_id);
      if (opts.status) params.set("status", opts.status);
      if (opts.limit) params.set("limit", String(opts.limit));
      const q = params.toString();
      return request<AdminInvitation[]>(`/api/v1/admin/invitations${q ? `?${q}` : ""}`);
    },
    adminCreateInvitation: (body: { workspace_id: string; email: string; role_key: string }) =>
      request<AdminInvitation>("/api/v1/admin/invitations", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adminRevokeInvitation: (invitationId: string) =>
      request<AdminInvitation>(`/api/v1/admin/invitations/${invitationId}/revoke`, { method: "POST" }),
    adminReissueInvitation: (invitationId: string) =>
      request<AdminInvitation>(`/api/v1/admin/invitations/${invitationId}/reissue`, { method: "POST" }),
    adminUsers: (opts: { q?: string; status?: "all" | "active" | "archived" } = {}) => {
      const params = new URLSearchParams();
      if (opts.q) params.set("q", opts.q);
      if (opts.status) params.set("status", opts.status);
      const q = params.toString();
      return request<AdminUser[]>(`/api/v1/admin/users${q ? `?${q}` : ""}`);
    },
    adminArchiveUser: (userId: string, body: { reason?: string | null } = {}) =>
      request<AdminUser>(`/api/v1/admin/users/${userId}/archive`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adminRestoreUser: (userId: string) =>
      request<AdminUser>(`/api/v1/admin/users/${userId}/restore`, {
        method: "POST",
      }),
    adminPatchUserBadges: (
      userId: string,
      body: { recognition_badges: string[]; reason?: string | null },
    ) =>
      request<AdminUser>(`/api/v1/admin/users/${userId}/badges`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    adminBetaParticipants: (
      opts: { status?: string; cohort?: string; badge?: string } = {},
    ) => {
      const params = new URLSearchParams();
      if (opts.status) params.set("status", opts.status);
      if (opts.cohort) params.set("cohort", opts.cohort);
      if (opts.badge) params.set("badge", opts.badge);
      const q = params.toString();
      return request<BetaParticipant[]>(`/api/v1/admin/beta/participants${q ? `?${q}` : ""}`);
    },
    adminMarketingBetaSignups: (opts: { status?: string; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (opts.status) params.set("status", opts.status);
      if (opts.limit != null) params.set("limit", String(opts.limit));
      const q = params.toString();
      return request<MarketingBetaSignup[]>(
        `/api/v1/admin/marketing-beta-signups${q ? `?${q}` : ""}`,
      );
    },
    adminPatchMarketingBetaSignup: (
      signupId: string,
      body: { status?: MarketingBetaSignupStatus; internal_note?: string | null },
    ) =>
      request<Pick<MarketingBetaSignup, "id" | "status" | "internal_note">>(
        `/api/v1/admin/marketing-beta-signups/${signupId}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    adminPatchUserBeta: (
      userId: string,
      body: {
        workspace_id: string;
        status: BetaParticipantStatus;
        cohort?: string | null;
        internal_note?: string | null;
      },
    ) =>
      request<BetaParticipant>(`/api/v1/admin/users/${userId}/beta`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    adminAuditLogs: (opts: { limit?: number } = {}) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 100) });
      return request<
        Array<{
          id: string;
          source?: string;
          workspace_id?: string | null;
          workspace_name?: string | null;
          actor_user_id?: string | null;
          actor_email?: string | null;
          target_user_id?: string | null;
          action: string;
          entity_type?: string | null;
          entity_id?: string | null;
          created_at: string;
          metadata?: Record<string, unknown>;
        }>
      >(`/api/v1/admin/audit?${params}`);
    },
    reportClientError: (body: {
      workspace_id?: string;
      message: string;
      stack?: string;
      page_url?: string;
      user_agent?: string;
      app_version?: string;
      kind?: string;
    }) =>
      request<{ ok: boolean }>(`/api/v1/telemetry/client-error`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    adminFeedback: (opts: { status?: string; report_type?: string } = {}) => {
      const params = new URLSearchParams();
      if (opts.status) params.set("status", opts.status);
      if (opts.report_type) params.set("report_type", opts.report_type);
      const q = params.toString();
      return request<FeedbackReport[]>(`/api/v1/admin/feedback${q ? `?${q}` : ""}`);
    },
    adminPatchFeedback: (
      id: string,
      body: { status?: string; internal_notes?: string; severity?: string },
    ) =>
      request<FeedbackReport>(`/api/v1/admin/feedback/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    adminFeatureFlags: () => request<FeatureFlag[]>("/api/v1/admin/feature-flags"),
    adminPatchFeatureFlag: (
      id: string,
      body: { enabled_for_beta?: boolean; enabled_for_production?: boolean; description?: string },
    ) =>
      request<FeatureFlag>(`/api/v1/admin/feature-flags/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listFleetDepartments: (workspaceId: string) =>
      request<{ items: FleetDepartmentOut[] }>(`/api/v1/workspaces/${workspaceId}/fleet/departments`),
    createFleetDepartment: (
      workspaceId: string,
      body: { key: string; name_he: string; name_en?: string | null; sort_order?: number; is_active?: boolean },
    ) =>
      request<FleetDepartmentOut>(`/api/v1/workspaces/${workspaceId}/fleet/departments`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchFleetDepartment: (
      workspaceId: string,
      departmentId: string,
      body: Partial<{ key: string; name_he: string; name_en: string | null; sort_order: number; is_active: boolean }>,
    ) =>
      request<FleetDepartmentOut>(`/api/v1/workspaces/${workspaceId}/fleet/departments/${departmentId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    addFleetDepartmentMember: (workspaceId: string, departmentId: string, body: { user_id: string }) =>
      request<FleetDepartmentMemberOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/departments/${departmentId}/members`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    removeFleetDepartmentMember: (workspaceId: string, departmentId: string, userId: string) =>
      request<{ ok: true }>(
        `/api/v1/workspaces/${workspaceId}/fleet/departments/${departmentId}/members/${userId}`,
        { method: "DELETE" },
      ),
    getFleetMyAccess: (workspaceId: string) =>
      request<FleetMyAccessOut>(`/api/v1/workspaces/${workspaceId}/fleet/my-access`),
    getFleetDashboard: (workspaceId: string, opts: { department_id?: string } = {}) => {
      const params = new URLSearchParams();
      if (opts.department_id) params.set("department_id", opts.department_id);
      const q = params.toString();
      return request<FleetDashboardOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/dashboard${q ? `?${q}` : ""}`,
      );
    },
    listFleetVehicles: (
      workspaceId: string,
      opts: {
        q?: string;
        department_id?: string;
        status?: string;
        vehicle_type?: string;
        manufacturer?: string;
        assigned_user_id?: string;
        include_archived?: boolean;
        limit?: number;
        cursor?: string;
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 100) });
      if (opts.q?.trim()) params.set("q", opts.q.trim());
      if (opts.department_id) params.set("department_id", opts.department_id);
      if (opts.status) params.set("status", opts.status);
      if (opts.vehicle_type) params.set("vehicle_type", opts.vehicle_type);
      if (opts.manufacturer) params.set("manufacturer", opts.manufacturer);
      if (opts.assigned_user_id) params.set("assigned_user_id", opts.assigned_user_id);
      if (opts.include_archived) params.set("include_archived", "true");
      if (opts.cursor) params.set("cursor", opts.cursor);
      return request<{ items: FleetVehicleOut[]; next_cursor?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles?${params}`,
      );
    },
    createFleetVehicle: (
      workspaceId: string,
      body: {
        department_id: string;
        license_plate: string;
        vehicle_type?: string;
        manufacturer?: string | null;
        model?: string | null;
        year?: number | null;
        current_mileage?: number;
        service_interval_km?: number | null;
        next_service_mileage?: number | null;
        status?: string;
        assigned_user_id?: string | null;
        notes?: string | null;
        test_expiry_date?: string | null;
        insurance_provider?: string | null;
        insurance_policy_number?: string | null;
        insurance_expiry_date?: string | null;
        maintenance_soon_km?: number;
      },
    ) =>
      request<FleetVehicleOut>(`/api/v1/workspaces/${workspaceId}/fleet/vehicles`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getFleetVehicle: (workspaceId: string, vehicleId: string) =>
      request<FleetVehicleOut>(`/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}`),
    patchFleetVehicle: (
      workspaceId: string,
      vehicleId: string,
      body: Partial<{
        department_id: string;
        license_plate: string;
        vehicle_type: string;
        manufacturer: string | null;
        model: string | null;
        year: number | null;
        current_mileage: number;
        service_interval_km: number | null;
        next_service_mileage: number | null;
        last_service_mileage: number | null;
        last_service_at: string | null;
        status: string;
        assigned_user_id: string | null;
        notes: string | null;
        test_expiry_date: string | null;
        insurance_provider: string | null;
        insurance_policy_number: string | null;
        insurance_expiry_date: string | null;
        maintenance_soon_km: number;
      }>,
    ) =>
      request<FleetVehicleOut>(`/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    archiveFleetVehicle: (workspaceId: string, vehicleId: string) =>
      request<FleetVehicleOut>(`/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/archive`, {
        method: "POST",
      }),
    getFleetMyVehicle: (workspaceId: string) =>
      request<FleetVehicleOut | null>(`/api/v1/workspaces/${workspaceId}/fleet/my-vehicle`),
    updateFleetMileage: (
      workspaceId: string,
      vehicleId: string,
      body: { mileage: number; notes?: string; source?: string },
    ) =>
      request<FleetMileageLogOut>(`/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/mileage`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listFleetVehicleMileage: (
      workspaceId: string,
      vehicleId: string,
      opts: { limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      return request<{ items: FleetMileageLogOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/mileage?${params}`,
      );
    },
    listFleetMileage: (
      workspaceId: string,
      opts: { department_id?: string; vehicle_id?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      if (opts.department_id) params.set("department_id", opts.department_id);
      if (opts.vehicle_id) params.set("vehicle_id", opts.vehicle_id);
      return request<{ items: FleetMileageLogOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/mileage?${params}`,
      );
    },
    listFleetVehicleMaintenance: (
      workspaceId: string,
      vehicleId: string,
      opts: { limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      return request<{ items: FleetMaintenanceOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/maintenance?${params}`,
      );
    },
    createFleetMaintenance: (
      workspaceId: string,
      vehicleId: string,
      body: {
        maintenance_type?: string;
        mileage?: number | null;
        performed_on?: string;
        next_mileage?: number | null;
        provider?: string | null;
        cost_cents?: number | null;
        description?: string | null;
        notes?: string | null;
        update_vehicle?: boolean;
      },
    ) =>
      request<FleetMaintenanceOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/maintenance`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    patchFleetMaintenance: (
      workspaceId: string,
      maintenanceId: string,
      body: Partial<{
        maintenance_type: string;
        mileage: number | null;
        performed_on: string;
        next_mileage: number | null;
        provider: string | null;
        cost_cents: number | null;
        description: string | null;
        notes: string | null;
      }>,
    ) =>
      request<FleetMaintenanceOut>(`/api/v1/workspaces/${workspaceId}/fleet/maintenance/${maintenanceId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listFleetVehicleEquipment: (
      workspaceId: string,
      vehicleId: string,
      opts: { limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      return request<{ items: FleetEquipmentOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/equipment?${params}`,
      );
    },
    createFleetEquipment: (
      workspaceId: string,
      vehicleId: string,
      body: {
        equipment_type: string;
        name: string;
        serial_number?: string | null;
        status?: string;
        installation_date?: string | null;
        notes?: string | null;
      },
    ) =>
      request<FleetEquipmentOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/equipment`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    patchFleetEquipment: (
      workspaceId: string,
      equipmentId: string,
      body: Partial<{
        equipment_type: string;
        name: string;
        serial_number: string | null;
        status: string;
        installation_date: string | null;
        notes: string | null;
      }>,
    ) =>
      request<FleetEquipmentOut>(`/api/v1/workspaces/${workspaceId}/fleet/equipment/${equipmentId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteFleetEquipment: (workspaceId: string, equipmentId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/fleet/equipment/${equipmentId}`, {
        method: "DELETE",
      }),
    listFleetAssignments: (
      workspaceId: string,
      vehicleId: string,
      opts: { limit?: number } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
      return request<{ items: FleetAssignmentOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/assignments?${params}`,
      );
    },
    createFleetAssignment: (
      workspaceId: string,
      vehicleId: string,
      body: { user_id: string; starts_at?: string; notes?: string | null },
    ) =>
      request<FleetAssignmentOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/vehicles/${vehicleId}/assignments`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    endFleetAssignment: (workspaceId: string, assignmentId: string, body: { ends_at?: string } = {}) =>
      request<FleetAssignmentOut>(`/api/v1/workspaces/${workspaceId}/fleet/assignments/${assignmentId}/end`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listFleetSchedules: (
      workspaceId: string,
      opts: {
        department_id?: string;
        from_date?: string;
        to_date?: string;
        user_id?: string;
        limit?: number;
      } = {},
    ) => {
      const params = new URLSearchParams({ limit: String(opts.limit ?? 100) });
      if (opts.department_id) params.set("department_id", opts.department_id);
      if (opts.from_date) params.set("from_date", opts.from_date);
      if (opts.to_date) params.set("to_date", opts.to_date);
      if (opts.user_id) params.set("user_id", opts.user_id);
      return request<{ items: FleetScheduleOut[] }>(
        `/api/v1/workspaces/${workspaceId}/fleet/schedules?${params}`,
      );
    },
    createFleetSchedule: (
      workspaceId: string,
      body: {
        department_id: string;
        user_id: string;
        vehicle_id?: string | null;
        schedule_date: string;
        start_time: string;
        end_time: string;
        shift_label?: string | null;
        location?: string | null;
        notes?: string | null;
      },
    ) =>
      request<FleetScheduleOut>(`/api/v1/workspaces/${workspaceId}/fleet/schedules`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchFleetSchedule: (
      workspaceId: string,
      scheduleId: string,
      body: Partial<{
        user_id: string;
        vehicle_id: string | null;
        schedule_date: string;
        start_time: string;
        end_time: string;
        shift_label: string | null;
        location: string | null;
        notes: string | null;
      }>,
    ) =>
      request<FleetScheduleOut>(`/api/v1/workspaces/${workspaceId}/fleet/schedules/${scheduleId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteFleetSchedule: (workspaceId: string, scheduleId: string) =>
      request<{ ok: true }>(`/api/v1/workspaces/${workspaceId}/fleet/schedules/${scheduleId}`, {
        method: "DELETE",
      }),
    getFleetReport: (
      workspaceId: string,
      reportKey: string,
      opts: { department_id?: string } = {},
    ) => {
      const params = new URLSearchParams();
      if (opts.department_id) params.set("department_id", opts.department_id);
      const q = params.toString();
      return request<FleetReportOut>(
        `/api/v1/workspaces/${workspaceId}/fleet/reports/${encodeURIComponent(reportKey)}${q ? `?${q}` : ""}`,
      );
    },
    fleetImportParse: (workspaceId: string, file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return request<FleetImportParseResult>(`/api/v1/workspaces/${workspaceId}/fleet/import/parse`, {
        method: "POST",
        body: fd,
      });
    },
    fleetImportPreview: (workspaceId: string, body: FleetImportPreviewIn) =>
      request<FleetImportPreviewResult>(`/api/v1/workspaces/${workspaceId}/fleet/import/preview`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    fleetImportCommit: (workspaceId: string, body: FleetImportCommitIn) =>
      request<FleetImportCommitResult>(`/api/v1/workspaces/${workspaceId}/fleet/import/commit`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    seedFleetDemo: (workspaceId: string) =>
      request<{ ok: boolean; created_departments?: number; created_vehicles?: number; skipped?: boolean }>(
        `/api/v1/workspaces/${workspaceId}/fleet/seed-demo`,
        { method: "POST" },
      ),
    getWorkforceSummary: (workspaceId: string) =>
      request<WorkforceSummaryOut>(`/api/v1/workspaces/${workspaceId}/workforce/summary`),
    listWorkforceEmployees: (workspaceId: string, opts?: { status?: string; q?: string }) => {
      const params = new URLSearchParams();
      if (opts?.status) params.set("status", opts.status);
      if (opts?.q) params.set("q", opts.q);
      const q = params.toString() ? `?${params}` : "";
      return request<{ items: WorkforceEmployeeOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/employees${q}`,
      );
    },
    listWorkforceLookups: (workspaceId: string) =>
      request<WorkforceLookupsOut>(`/api/v1/workspaces/${workspaceId}/workforce/lookups`),
    createWorkforceEmployee: (workspaceId: string, body: WorkforceEmployeeCreateIn) =>
      request<WorkforceEmployeeOut>(`/api/v1/workspaces/${workspaceId}/workforce/employees`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    disableWorkforceEmployee: (workspaceId: string, employeeId: string) =>
      request<WorkforceEmployeeOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/employees/${employeeId}/disable`,
        { method: "POST" },
      ),
    listWorkforceRegions: (workspaceId: string) =>
      request<{ items: WorkforceRegionOut[] }>(`/api/v1/workspaces/${workspaceId}/workforce/regions`),
    createWorkforceRegion: (workspaceId: string, body: WorkforceRegionWrite) =>
      request<WorkforceRegionOut>(`/api/v1/workspaces/${workspaceId}/workforce/regions`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWorkforceRegion: (workspaceId: string, regionId: string, body: WorkforceRegionWrite) =>
      request<WorkforceRegionOut>(`/api/v1/workspaces/${workspaceId}/workforce/regions/${regionId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteWorkforceRegion: (workspaceId: string, regionId: string) =>
      request<void>(`/api/v1/workspaces/${workspaceId}/workforce/regions/${regionId}`, { method: "DELETE" }),
    listWorkforceSites: (workspaceId: string) =>
      request<{ items: WorkforceSiteOut[] }>(`/api/v1/workspaces/${workspaceId}/workforce/sites`),
    createWorkforceSite: (workspaceId: string, body: WorkforceSiteWrite) =>
      request<WorkforceSiteOut>(`/api/v1/workspaces/${workspaceId}/workforce/sites`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWorkforceSite: (workspaceId: string, siteId: string, body: WorkforceSiteWrite) =>
      request<WorkforceSiteOut>(`/api/v1/workspaces/${workspaceId}/workforce/sites/${siteId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteWorkforceSite: (workspaceId: string, siteId: string) =>
      request<void>(`/api/v1/workspaces/${workspaceId}/workforce/sites/${siteId}`, { method: "DELETE" }),
    listWorkforcePositions: (workspaceId: string) =>
      request<{ items: WorkforcePositionOut[] }>(`/api/v1/workspaces/${workspaceId}/workforce/positions`),
    listMyWorkforceShifts: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<WorkforceMyShiftsOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/me/shifts?${params.toString()}`,
      );
    },
    listWorkforceShifts: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<{ items: WorkforceShiftOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/shifts?${params.toString()}`,
      );
    },
    createWorkforceShift: (workspaceId: string, body: WorkforceShiftWrite) =>
      request<WorkforceShiftOut>(`/api/v1/workspaces/${workspaceId}/workforce/shifts`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWorkforceShift: (workspaceId: string, shiftId: string, body: WorkforceShiftWrite) =>
      request<WorkforceShiftOut>(`/api/v1/workspaces/${workspaceId}/workforce/shifts/${shiftId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteWorkforceShift: (workspaceId: string, shiftId: string) =>
      request<void>(`/api/v1/workspaces/${workspaceId}/workforce/shifts/${shiftId}`, { method: "DELETE" }),
    listWorkforceWeek: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<WorkforceWeekOut>(`/api/v1/workspaces/${workspaceId}/workforce/week?${params.toString()}`);
    },
    validateWorkforceAssignment: (workspaceId: string, body: WorkforceShiftWrite) =>
      request<WorkforceValidationOut>(`/api/v1/workspaces/${workspaceId}/workforce/validate`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    validateWorkforceWeek: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<WorkforceWeekValidationOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/validate-week?${params.toString()}`,
        { method: "POST" },
      );
    },
    listWorkforceCoverage: (workspaceId: string) =>
      request<{ items: WorkforceCoverageOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/coverage-requirements`,
      ),
    createWorkforceCoverage: (workspaceId: string, body: WorkforceCoverageWrite) =>
      request<WorkforceCoverageOut>(`/api/v1/workspaces/${workspaceId}/workforce/coverage-requirements`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    deleteWorkforceCoverage: (workspaceId: string, coverageId: string) =>
      request<void>(`/api/v1/workspaces/${workspaceId}/workforce/coverage-requirements/${coverageId}`, {
        method: "DELETE",
      }),
    listWorkforceSlots: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<{ items: WorkforceSlotOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/slots?${params.toString()}`,
      );
    },
    createWorkforceSlot: (workspaceId: string, body: WorkforceSlotWrite) =>
      request<WorkforceSlotOut>(`/api/v1/workspaces/${workspaceId}/workforce/slots`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchWorkforceSlot: (workspaceId: string, slotId: string, body: WorkforceSlotWrite) =>
      request<WorkforceSlotOut>(`/api/v1/workspaces/${workspaceId}/workforce/slots/${slotId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    materializeWorkforceSlots: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<{ items: WorkforceSlotOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/slots/materialize?${params.toString()}`,
        { method: "POST" },
      );
    },
    deleteWorkforceSlot: (workspaceId: string, slotId: string) =>
      request<void>(`/api/v1/workspaces/${workspaceId}/workforce/slots/${slotId}`, { method: "DELETE" }),
    getWorkforcePolicy: (workspaceId: string) =>
      request<WorkforcePolicyOut>(`/api/v1/workspaces/${workspaceId}/workforce/policy`),
    putWorkforcePolicy: (workspaceId: string, body: WorkforcePolicyWrite) =>
      request<WorkforcePolicyOut>(`/api/v1/workspaces/${workspaceId}/workforce/policy`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    listWorkforceRulePacks: (workspaceId: string) =>
      request<{ items: WorkforceRulePackOut[]; enforced_on_assignment: boolean }>(
        `/api/v1/workspaces/${workspaceId}/workforce/rule-packs`,
      ),
    listWorkforceRules: (workspaceId: string, opts?: { includeExpired?: boolean }) => {
      const params = new URLSearchParams();
      if (opts?.includeExpired) params.set("include_expired", "true");
      const suffix = params.toString() ? `?${params.toString()}` : "";
      return request<{ items: WorkforceRuleOut[]; enforced_on_assignment: boolean }>(
        `/api/v1/workspaces/${workspaceId}/workforce/rules${suffix}`,
      );
    },
    createWorkforceRule: (workspaceId: string, body: WorkforceRuleWrite) =>
      request<WorkforceRuleOut>(`/api/v1/workspaces/${workspaceId}/workforce/rules`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    closeWorkforceRule: (workspaceId: string, ruleId: string, body?: WorkforceRuleCloseWrite) =>
      request<WorkforceRuleOut>(`/api/v1/workspaces/${workspaceId}/workforce/rules/${ruleId}/close`, {
        method: "POST",
        body: JSON.stringify(body || {}),
      }),
    listWorkforceLegalInstruments: (workspaceId: string) =>
      request<{ items: WorkforceLegalInstrumentOut[]; enforced_on_assignment: boolean }>(
        `/api/v1/workspaces/${workspaceId}/workforce/legal-instruments`,
      ),
    createWorkforceLegalInstrument: (workspaceId: string, body: WorkforceLegalInstrumentWrite) =>
      request<WorkforceLegalInstrumentOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/legal-instruments`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    expireWorkforceLegalInstrument: (workspaceId: string, instrumentId: string) =>
      request<WorkforceLegalInstrumentOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/legal-instruments/${instrumentId}/expire`,
        { method: "POST" },
      ),
    listWorkforceWorkspacePacks: (workspaceId: string) =>
      request<{ items: WorkforceWorkspacePackOut[]; enforced_on_assignment: boolean }>(
        `/api/v1/workspaces/${workspaceId}/workforce/workspace-packs`,
      ),
    putWorkforceWorkspacePack: (workspaceId: string, packCode: string, body: WorkforceWorkspacePackWrite) =>
      request<WorkforceWorkspacePackOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/workspace-packs/${packCode}`,
        { method: "PUT", body: JSON.stringify(body) },
      ),
    getWorkforceEmploymentProfile: (workspaceId: string, employeeId: string) =>
      request<WorkforceEmploymentProfileOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/employment-profiles/${employeeId}`,
      ),
    putWorkforceEmploymentProfile: (
      workspaceId: string,
      employeeId: string,
      body: WorkforceEmploymentProfileWrite,
    ) =>
      request<WorkforceEmploymentProfileOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/employment-profiles/${employeeId}`,
        { method: "PUT", body: JSON.stringify(body) },
      ),
    listWorkforceTimeOff: (workspaceId: string, opts: { startsFrom: string; startsTo: string }) => {
      const params = new URLSearchParams();
      params.set("starts_from", opts.startsFrom);
      params.set("starts_to", opts.startsTo);
      return request<{ items: WorkforceTimeOffOut[] }>(
        `/api/v1/workspaces/${workspaceId}/workforce/time-off?${params.toString()}`,
      );
    },
    createWorkforceTimeOff: (workspaceId: string, body: WorkforceTimeOffWrite) =>
      request<WorkforceTimeOffOut>(`/api/v1/workspaces/${workspaceId}/workforce/time-off`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    createWorkforceQualification: (workspaceId: string, body: WorkforceQualificationWrite) =>
      request<WorkforceQualificationOut>(`/api/v1/workspaces/${workspaceId}/workforce/qualifications`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    createWorkforcePositionRequirement: (workspaceId: string, body: WorkforcePositionRequirementWrite) =>
      request<WorkforcePositionRequirementOut>(
        `/api/v1/workspaces/${workspaceId}/workforce/position-requirements`,
        { method: "POST", body: JSON.stringify(body) },
      ),

    // ── SSP digital forms ───────────────────────────────────────────────────
    listSspForms: (workspaceId: string, opts?: string | { status?: string; q?: string; category?: string }) => {
      const params = new URLSearchParams();
      if (typeof opts === "string") {
        if (opts) params.set("status", opts);
      } else if (opts) {
        if (opts.status) params.set("status", opts.status);
        if (opts.q) params.set("q", opts.q);
        if (opts.category) params.set("category", opts.category);
      }
      const q = params.toString() ? `?${params}` : "";
      return request<{ items: SspFormOut[] }>(`/api/v1/workspaces/${workspaceId}/ssp/forms${q}`);
    },
    createSspForm: (workspaceId: string, body: { title: string; description?: string; category?: string }) =>
      request<SspFormOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspForm: (workspaceId: string, formId: string) =>
      request<SspFormDetailOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}`),
    patchSspForm: (
      workspaceId: string,
      formId: string,
      body: { title?: string; description?: string; category?: string | null },
    ) =>
      request<SspFormOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    putSspFormDefinition: (workspaceId: string, formId: string, definition: SspFormDefinition) =>
      request<SspFormVersionOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/definition`, {
        method: "PUT",
        body: JSON.stringify({ definition }),
      }),
    publishSspForm: (workspaceId: string, formId: string) =>
      request<{ form: SspFormOut; version: SspFormVersionOut }>(
        `/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/publish`,
        { method: "POST" },
      ),
    duplicateSspForm: (workspaceId: string, formId: string) =>
      request<SspFormOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/duplicate`, {
        method: "POST",
      }),
    archiveSspForm: (workspaceId: string, formId: string) =>
      request<SspFormOut>(`/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/archive`, {
        method: "POST",
      }),
    listSspAssignments: (workspaceId: string, formId: string) =>
      request<{ items: SspAssignmentOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/assignments`,
      ),
    createSspAssignment: (
      workspaceId: string,
      formId: string,
      body: {
        form_version_id?: string;
        label?: string;
        access_code?: string;
        require_account?: boolean;
        expires_at?: string;
        max_submissions?: number;
      },
    ) =>
      request<SspAssignmentCreatedOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/assignments`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    revokeSspAssignment: (workspaceId: string, assignmentId: string) =>
      request<SspAssignmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/assignments/${assignmentId}/revoke`,
        { method: "POST" },
      ),
    listSspSubmissions: (
      workspaceId: string,
      query: {
        form_id?: string;
        status?: string;
        from_date?: string;
        to_date?: string;
        site_id?: string;
        submitted_by?: string;
      } = {},
    ) => {
      const params = new URLSearchParams();
      if (query.form_id) params.set("form_id", query.form_id);
      if (query.status) params.set("status", query.status);
      if (query.from_date) params.set("from_date", query.from_date);
      if (query.to_date) params.set("to_date", query.to_date);
      if (query.site_id) params.set("site_id", query.site_id);
      if (query.submitted_by) params.set("submitted_by", query.submitted_by);
      const q = params.toString();
      return request<{ items: SspSubmissionSummaryOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/submissions${q ? `?${q}` : ""}`,
      );
    },
    getSspSubmission: (workspaceId: string, submissionId: string) =>
      request<SspSubmissionOut>(`/api/v1/workspaces/${workspaceId}/ssp/submissions/${submissionId}`),
    peekSspAssignment: (token: string) =>
      request<SspPublicPeekOut>(`/api/v1/public/ssp/assignments/${encodeURIComponent(token)}`),
    unlockSspAssignment: (token: string, access_code: string) =>
      request<SspPublicFormOut>(`/api/v1/public/ssp/assignments/${encodeURIComponent(token)}/unlock`, {
        method: "POST",
        body: JSON.stringify({ access_code }),
      }),
    submitSspAssignment: (
      token: string,
      body: { access_code?: string; answers: Record<string, unknown>; idempotency_key?: string },
    ) =>
      request<SspPublicSubmitOut>(`/api/v1/public/ssp/assignments/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspOrgMe: (workspaceId: string) =>
      request<SspOrgMeOut>(`/api/v1/workspaces/${workspaceId}/ssp/org/me`),
    bootstrapSspCompany: (
      workspaceId: string,
      body: { name: string; root_unit_name?: string; patrol_department_name?: string },
    ) =>
      request<SspOrgBootstrapOut>(`/api/v1/workspaces/${workspaceId}/ssp/org/bootstrap`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listSspOrgUnits: (workspaceId: string) =>
      request<{ items: SspOrgUnitOut[] }>(`/api/v1/workspaces/${workspaceId}/ssp/org/units`),
    listSspDepartments: (workspaceId: string) =>
      request<{ items: SspDepartmentOut[] }>(`/api/v1/workspaces/${workspaceId}/ssp/org/departments`),
    listSspOrgMembers: (workspaceId: string) =>
      request<{ items: SspOrgMembershipOut[] }>(`/api/v1/workspaces/${workspaceId}/ssp/org/members`),
    assignSspOrgMember: (
      workspaceId: string,
      body: {
        user_id: string;
        product_role: "org_admin" | "patrol_manager" | "patrol_officer";
        org_unit_id?: string | null;
        department_id?: string | null;
        manager_user_id?: string | null;
      },
    ) =>
      request<SspOrgMembershipOut>(`/api/v1/workspaces/${workspaceId}/ssp/org/members`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    officerSubmitSspForm: (
      workspaceId: string,
      formId: string,
      body: { answers: Record<string, unknown>; site_assignment_id?: string },
    ) =>
      request<SspSubmissionOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/forms/${formId}/officer-submit`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    listSspUsers: (
      workspaceId: string,
      opts?: { q?: string; site_id?: string; product_role?: string; status?: string },
    ) => {
      const q = new URLSearchParams();
      if (opts?.q) q.set("q", opts.q);
      if (opts?.site_id) q.set("site_id", opts.site_id);
      if (opts?.product_role) q.set("product_role", opts.product_role);
      if (opts?.status) q.set("status", opts.status);
      const qs = q.toString() ? `?${q}` : "";
      return request<{ items: SspPersonOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/users${qs}`,
      );
    },
    createSspUser: (
      workspaceId: string,
      body: {
        full_name: string;
        email: string;
        password: string;
        product_role?: "org_admin" | "patrol_manager" | "patrol_officer";
        phone?: string;
        site_id?: string;
        org_unit_id?: string;
        department_id?: string;
        manager_user_id?: string;
      },
    ) =>
      request<SspPersonOut>(`/api/v1/workspaces/${workspaceId}/ssp/users`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspUser: (workspaceId: string, userId: string) =>
      request<SspPersonOut>(`/api/v1/workspaces/${workspaceId}/ssp/users/${userId}`),
    patchSspUser: (
      workspaceId: string,
      userId: string,
      body: {
        full_name?: string;
        phone?: string | null;
        product_role?: "org_admin" | "patrol_manager" | "patrol_officer";
        site_id?: string;
        status?: "active" | "inactive";
        org_unit_id?: string | null;
        department_id?: string | null;
        manager_user_id?: string | null;
      },
    ) =>
      request<SspPersonOut>(`/api/v1/workspaces/${workspaceId}/ssp/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listSspMyForms: (workspaceId: string) =>
      request<{ items: SspMyFormItem[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/me/forms`,
      ),
    listSspAlerts: (workspaceId: string) =>
      request<{
        items: Array<{
          id: string;
          source: string;
          status?: string | null;
          at?: string | null;
          title?: string | null;
          href: string;
          severity?: string | null;
        }>;
        data_mode: string;
      }>(`/api/v1/workspaces/${workspaceId}/ssp/alerts`),
    getSspDashboard: (
      workspaceId: string,
      opts?: {
        status?: string;
        department_id?: string;
        from_date?: string;
        to_date?: string;
        site_id?: string;
        org_unit_id?: string;
        form_id?: string;
        assignment_status?: string;
      },
    ) => {
      const q = new URLSearchParams();
      if (opts?.status) q.set("status", opts.status);
      if (opts?.department_id) q.set("department_id", opts.department_id);
      if (opts?.from_date) q.set("from_date", opts.from_date);
      if (opts?.to_date) q.set("to_date", opts.to_date);
      if (opts?.site_id) q.set("site_id", opts.site_id);
      if (opts?.org_unit_id) q.set("org_unit_id", opts.org_unit_id);
      if (opts?.form_id) q.set("form_id", opts.form_id);
      if (opts?.assignment_status) q.set("assignment_status", opts.assignment_status);
      const qs = q.toString() ? `?${q}` : "";
      return request<SspDashboardOut>(`/api/v1/workspaces/${workspaceId}/ssp/dashboard${qs}`);
    },
    listSspSites: (
      workspaceId: string,
      opts?: {
        q?: string;
        is_active?: boolean;
        org_unit_id?: string;
        department_id?: string;
        activation_status?: string;
        kind?: string;
      },
    ) => {
      const q = new URLSearchParams();
      if (opts?.q) q.set("q", opts.q);
      if (opts?.is_active != null) q.set("is_active", String(opts.is_active));
      if (opts?.org_unit_id) q.set("org_unit_id", opts.org_unit_id);
      if (opts?.department_id) q.set("department_id", opts.department_id);
      if (opts?.activation_status) q.set("activation_status", opts.activation_status);
      if (opts?.kind) q.set("kind", opts.kind);
      const qs = q.toString() ? `?${q}` : "";
      return request<{ items: SspSiteOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites${qs}`,
      );
    },
    createSspSite: (
      workspaceId: string,
      body: {
        name: string;
        phone?: string;
        description?: string;
        org_unit_id?: string | null;
        department_id?: string | null;
        manager_user_id?: string | null;
        is_active?: boolean;
        admin_notes?: string | null;
        kind?: "office" | "ops_center" | "physical_site" | "other";
        code?: string;
      },
    ) =>
      request<SspSiteOut>(`/api/v1/workspaces/${workspaceId}/ssp/sites`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspSite: (workspaceId: string, siteId: string) =>
      request<SspSiteOut>(`/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}`),
    patchSspSite: (
      workspaceId: string,
      siteId: string,
      body: {
        name?: string;
        phone?: string | null;
        description?: string;
        org_unit_id?: string | null;
        department_id?: string | null;
        manager_user_id?: string | null;
        is_active?: boolean;
        admin_notes?: string | null;
        kind?: "office" | "ops_center" | "physical_site" | "other";
        code?: string | null;
      },
    ) =>
      request<SspSiteOut>(`/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    getSspSiteOps: (workspaceId: string, siteId: string) =>
      request<SspSiteOpsOut>(`/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/ops`),
    listSspSiteMembers: (workspaceId: string, siteId: string) =>
      request<{ items: SspSiteMemberOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/members`,
      ),
    addSspSiteMember: (workspaceId: string, siteId: string, body: { user_id: string }) =>
      request<SspSiteMemberOut>(`/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/members`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    removeSspSiteMember: (workspaceId: string, siteId: string, userId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/members/${userId}`,
        { method: "DELETE" },
      ),
    listSspSiteAssignments: (
      workspaceId: string,
      opts?: { site_id?: string; form_id?: string; status?: string },
    ) => {
      const q = new URLSearchParams();
      if (opts?.site_id) q.set("site_id", opts.site_id);
      if (opts?.form_id) q.set("form_id", opts.form_id);
      if (opts?.status) q.set("status", opts.status);
      const qs = q.toString() ? `?${q}` : "";
      return request<{ items: SspSiteAssignmentOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments${qs}`,
      );
    },
    getSspSiteAssignment: (workspaceId: string, assignmentId: string) =>
      request<SspSiteAssignmentOut & { definition_snapshot?: { fields: SspFormField[] } }>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments/${assignmentId}`,
      ),
    createSspSiteAssignments: (
      workspaceId: string,
      body: {
        form_id: string;
        site_ids: string[];
        starts_at?: string | null;
        due_at?: string | null;
        filler_mode?: "site" | "users" | "group";
        user_ids?: string[];
        department_id?: string | null;
      },
    ) =>
      request<{ items: SspSiteAssignmentOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    pauseSspSiteAssignment: (workspaceId: string, assignmentId: string) =>
      request<SspSiteAssignmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments/${assignmentId}/pause`,
        { method: "POST" },
      ),
    resumeSspSiteAssignment: (workspaceId: string, assignmentId: string) =>
      request<SspSiteAssignmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments/${assignmentId}/resume`,
        { method: "POST" },
      ),
    completeSspSiteAssignment: (workspaceId: string, assignmentId: string) =>
      request<SspSiteAssignmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments/${assignmentId}/complete`,
        { method: "POST" },
      ),
    submitSspSiteAssignment: (
      workspaceId: string,
      assignmentId: string,
      body: { answers: Record<string, unknown> },
    ) =>
      request<SspSubmissionOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/site-assignments/${assignmentId}/submit`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    issueSspActivationCode: (
      workspaceId: string,
      siteId: string,
      body?: { audience?: "device" | "user"; invited_role?: "patrol_officer" | "patrol_manager" },
    ) =>
      request<SspActivationCodeOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/activation-codes`,
        { method: "POST", body: body ? JSON.stringify(body) : undefined },
      ),
    requestSspSiteJoin: (workspaceId: string, body: { code: string }) =>
      request<{ status: string; enrollment_id: string; site_name?: string | null; message: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/join`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    listSspActivationCodes: (workspaceId: string, siteId: string) =>
      request<{ items: SspActivationCodeOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/activation-codes`,
      ),
    revokeSspActivationCode: (workspaceId: string, codeId: string) =>
      request<SspActivationCodeOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/activation-codes/${codeId}/revoke`,
        { method: "POST" },
      ),
    listSspEnrollments: (workspaceId: string, opts?: { status?: string; site_id?: string }) => {
      const q = new URLSearchParams();
      if (opts?.status) q.set("status", opts.status);
      if (opts?.site_id) q.set("site_id", opts.site_id);
      const qs = q.toString() ? `?${q}` : "";
      return request<{ items: SspEnrollmentOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/enrollments${qs}`,
      );
    },
    approveSspEnrollment: (workspaceId: string, enrollmentId: string) =>
      request<SspEnrollmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/enrollments/${enrollmentId}/approve`,
        { method: "POST" },
      ),
    denySspEnrollment: (workspaceId: string, enrollmentId: string) =>
      request<SspEnrollmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/enrollments/${enrollmentId}/deny`,
        { method: "POST" },
      ),
    cancelSspEnrollment: (workspaceId: string, enrollmentId: string) =>
      request<SspEnrollmentOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/enrollments/${enrollmentId}/cancel`,
        { method: "POST" },
      ),
    listSspSiteDevices: (workspaceId: string, siteId: string) =>
      request<{ items: SspSiteDeviceOut[] }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${siteId}/devices`,
      ),
    revokeSspSiteDevice: (workspaceId: string, deviceId: string) =>
      request<SspSiteDeviceOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/devices/${deviceId}/revoke`,
        { method: "POST" },
      ),
    revokeSspSiteDeviceSession: (workspaceId: string, deviceId: string) =>
      request<SspSiteDeviceOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/devices/${deviceId}/revoke-session`,
        { method: "POST" },
      ),
    activateSspSitePublic: (body: { code: string; device_label?: string }) =>
      request<SspPublicActivateOut>(`/api/v1/public/ssp/site-activate`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    pollSspEnrollmentPublic: (pollToken: string) =>
      request<SspPublicEnrollmentPollOut>(
        `/api/v1/public/ssp/site-enrollments/${encodeURIComponent(pollToken)}`,
      ),
    claimSspEnrollmentPublic: (pollToken: string) =>
      request<SspPublicClaimOut>(
        `/api/v1/public/ssp/site-enrollments/${encodeURIComponent(pollToken)}/claim`,
        { method: "POST" },
      ),
    getSspSiteDeviceMe: (deviceToken: string) =>
      request<SspDeviceMeOut>(`/api/v1/public/ssp/site-device/me`, {
        headers: { "X-SSP-Device-Token": deviceToken },
      }),
    getSspSiteDeviceOps: (deviceToken: string) =>
      request<SspSiteOpsOut>(`/api/v1/public/ssp/site-device/ops`, {
        headers: { "X-SSP-Device-Token": deviceToken },
      }),
    getSspSiteDeviceAssignment: (deviceToken: string, assignmentId: string) =>
      request<{
        assignment: SspSiteAssignmentOut;
        form: SspFormOut;
        definition: SspFormDefinition;
        site: { id: string; name: string };
      }>(`/api/v1/public/ssp/site-device/assignments/${assignmentId}`, {
        headers: { "X-SSP-Device-Token": deviceToken },
      }),
    submitSspSiteDeviceAssignment: (
      deviceToken: string,
      assignmentId: string,
      body: { answers: Record<string, unknown> },
    ) =>
      request<SspSubmissionOut>(
        `/api/v1/public/ssp/site-device/assignments/${assignmentId}/submit`,
        {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "X-SSP-Device-Token": deviceToken },
        },
      ),
    loginSspUnit: (body: { code: string }) =>
      request<SspUnitLoginOut>(`/api/v1/public/ssp/unit-login`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspUnitMe: (unitToken: string) =>
      request<SspUnitMeOut>(`/api/v1/public/ssp/unit/me`, {
        headers: { "X-SSP-Unit-Token": unitToken },
      }),
    logoutSspUnit: (unitToken: string) =>
      request<{ ok: boolean }>(`/api/v1/public/ssp/unit/logout`, {
        method: "POST",
        headers: { "X-SSP-Unit-Token": unitToken },
      }),
    listSspUnitForms: (unitToken: string) =>
      request<{ items: SspMyFormItem[]; data_mode: string; identity: "unit" }>(
        `/api/v1/public/ssp/unit/forms`,
        { headers: { "X-SSP-Unit-Token": unitToken } },
      ),
    getSspUnitAssignment: (unitToken: string, assignmentId: string) =>
      request<{
        assignment: SspSiteAssignmentOut;
        form: SspFormOut;
        definition_snapshot: SspFormDefinition;
        site: { id: string; name: string };
        identity: "unit";
      }>(`/api/v1/public/ssp/unit/assignments/${assignmentId}`, {
        headers: { "X-SSP-Unit-Token": unitToken },
      }),
    submitSspUnitAssignment: (
      unitToken: string,
      assignmentId: string,
      body: { answers: Record<string, unknown> },
    ) =>
      request<SspSubmissionOut>(`/api/v1/public/ssp/unit/assignments/${assignmentId}/submit`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "X-SSP-Unit-Token": unitToken },
      }),
    getSspUnitLoginCode: (workspaceId: string, sitePk: string) =>
      request<SspUnitCodeOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${sitePk}/unit-login-code`,
      ),
    issueSspUnitLoginCode: (workspaceId: string, sitePk: string) =>
      request<SspUnitCodeOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${sitePk}/unit-login-codes`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    revokeSspUnitLoginCode: (workspaceId: string, codeId: string) =>
      request<SspUnitCodeOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/unit-login-codes/${codeId}/revoke`,
        { method: "POST" },
      ),
    revokeSspUnitSessions: (workspaceId: string, sitePk: string) =>
      request<{ ok: boolean; site_pk: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/sites/${sitePk}/unit-sessions/revoke`,
        { method: "POST" },
      ),
    listSspOfficers: (workspaceId: string) =>
      request<{ items: SspOrgMembershipOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/officers`,
      ),
    listSspCheckpoints: (workspaceId: string) =>
      request<{ items: SspCheckpointOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/checkpoints`,
      ),
    createSspCheckpoint: (
      workspaceId: string,
      body: { name: string; location_label?: string; code_format?: "qr" | "barcode" | "both" },
    ) =>
      request<SspCheckpointOut>(`/api/v1/workspaces/${workspaceId}/ssp/checkpoints`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listSspPatrols: (workspaceId: string) =>
      request<{ items: SspPatrolOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/patrols`,
      ),
    createSspPatrol: (workspaceId: string, body: { name: string; description?: string }) =>
      request<SspPatrolOut>(`/api/v1/workspaces/${workspaceId}/ssp/patrols`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspPatrol: (workspaceId: string, patrolId: string) =>
      request<{ patrol: SspPatrolOut; stops: SspPatrolStopOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/patrols/${patrolId}`,
      ),
    listSspPatrolRuns: (workspaceId: string, status?: string) => {
      const q = status ? `?status=${encodeURIComponent(status)}` : "";
      return request<{ items: SspPatrolRunOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/patrol-runs${q}`,
      );
    },
    createSspPatrolRun: (
      workspaceId: string,
      body: {
        patrol_id: string;
        planned_start_at?: string;
        planned_end_at?: string;
        assignee_user_ids?: string[];
      },
    ) =>
      request<SspPatrolRunOut>(`/api/v1/workspaces/${workspaceId}/ssp/patrol-runs`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getSspPatrolRun: (workspaceId: string, runId: string) =>
      request<SspPatrolRunDetailOut>(`/api/v1/workspaces/${workspaceId}/ssp/patrol-runs/${runId}`),
    startSspPatrolRun: (workspaceId: string, runId: string) =>
      request<SspPatrolRunOut>(`/api/v1/workspaces/${workspaceId}/ssp/patrol-runs/${runId}/start`, {
        method: "POST",
        body: "{}",
      }),
    completeSspPatrolRun: (workspaceId: string, runId: string) =>
      request<SspPatrolRunOut>(`/api/v1/workspaces/${workspaceId}/ssp/patrol-runs/${runId}/complete`, {
        method: "POST",
        body: "{}",
      }),
    createSspScan: (
      workspaceId: string,
      body: { code: string; run_id?: string; notes?: string },
    ) =>
      request<SspScanResultOut>(`/api/v1/workspaces/${workspaceId}/ssp/scans`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listSspEvents: (workspaceId: string, status?: string) => {
      const q = status ? `?status=${encodeURIComponent(status)}` : "";
      return request<{ items: SspEventOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/events${q}`,
      );
    },
    getSspEvent: (workspaceId: string, eventId: string) =>
      request<{ event: SspEventOut; actions: SspEventActionOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/events/${eventId}`,
      ),
    createSspEvent: (
      workspaceId: string,
      body: {
        title: string;
        description?: string;
        category?: string;
        severity?: string;
        location_label?: string;
        run_id?: string;
        checkpoint_id?: string;
      },
    ) =>
      request<SspEventOut>(`/api/v1/workspaces/${workspaceId}/ssp/events`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchSspEvent: (
      workspaceId: string,
      eventId: string,
      body: {
        status?: string;
        severity?: string;
        assignee_user_id?: string | null;
        description?: string;
        note?: string;
      },
    ) =>
      request<SspEventOut>(`/api/v1/workspaces/${workspaceId}/ssp/events/${eventId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    listSspDistributions: (workspaceId: string) =>
      request<{ items: SspDistributionOut[]; targets?: SspDistributionTargetOut[]; data_mode: string }>(
        `/api/v1/workspaces/${workspaceId}/ssp/distributions`,
      ),
    getSspDistribution: (workspaceId: string, distributionId: string) =>
      request<{
        distribution: SspDistributionOut;
        targets: SspDistributionTargetOut[];
        data_mode: string;
      }>(`/api/v1/workspaces/${workspaceId}/ssp/distributions/${distributionId}`),
    createSspDistribution: (
      workspaceId: string,
      body: {
        form_id: string;
        title?: string;
        due_at?: string;
        require_completion?: boolean;
        target_user_ids?: string[];
        department_id?: string;
        org_unit_id?: string;
      },
    ) =>
      request<SspDistributionOut>(`/api/v1/workspaces/${workspaceId}/ssp/distributions`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    startSspDistribution: (workspaceId: string, distributionId: string) =>
      request<SspDistributionTargetOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/distributions/${distributionId}/start`,
        { method: "POST", body: "{}" },
      ),
    completeSspDistribution: (workspaceId: string, distributionId: string) =>
      request<SspDistributionTargetOut>(
        `/api/v1/workspaces/${workspaceId}/ssp/distributions/${distributionId}/complete`,
        { method: "POST", body: "{}" },
      ),
  };
}

export type SspOrgCompanyOut = {
  id: string;
  workspace_id: string;
  company_id: string;
  name: string;
  created_at?: string;
};

export type SspOrgMembershipOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  user_id: string;
  org_unit_id?: string | null;
  department_id?: string | null;
  product_role: "org_admin" | "patrol_manager" | "patrol_officer";
  manager_user_id?: string | null;
  status: string;
};

export type SspOrgMeOut = {
  company: SspOrgCompanyOut | null;
  membership: SspOrgMembershipOut | null;
  workspace_role_key: string;
  has_ssp_entitlement: boolean;
};

export type SspOrgUnitOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  parent_id: string | null;
  name: string;
  unit_type: string;
  sort_order: number;
  is_active: boolean;
};

export type SspDepartmentOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  org_unit_id: string;
  key: string;
  name_he: string;
  name_en?: string | null;
  is_active: boolean;
};

export type SspOrgBootstrapOut = {
  company: SspOrgCompanyOut;
  root_unit: SspOrgUnitOut;
  patrol_department: SspDepartmentOut;
  membership: SspOrgMembershipOut;
};

export type SspDashboardOut = {
  company: { id: string; company_id: string; name: string } | null;
  runs: { planned: number; active: number; completed: number; late: number };
  open_events: number;
  checkpoints_active: number;
  checkpoint_scans_ok?: number;
  officers: number;
  distributions_overdue?: number;
  sites_active?: number;
  forms_published?: number;
  site_assignments_active?: number;
  submissions_pending?: number;
  submissions_submitted?: number;
  submissions_overdue?: number;
  sites_pending_activation?: number;
  enrollments_pending?: number;
  devices_active?: number;
  devices_revoked?: number;
  site_members_active?: number;
  user_joins_pending?: number;
  users_active?: number;
  offices_active?: number;
  updated_at?: string;
  filters?: Record<string, string | null | undefined>;
  data_mode: "live" | "empty";
};

export type SspSiteOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  site_id: string;
  code?: string | null;
  name: string;
  phone: string | null;
  description: string;
  org_unit_id: string | null;
  department_id: string | null;
  manager_user_id: string | null;
  is_active: boolean;
  admin_notes?: string | null;
  kind?: "office" | "ops_center" | "physical_site" | "other";
  created_at: string;
  updated_at: string;
  activation_status?: string;
  assigned_forms_count?: number;
  overdue_count?: number;
  active_devices_count?: number;
  last_device_seen_at?: string | null;
  members_count?: number;
  pending_join_count?: number;
  submissions_count?: number;
};

export type SspActivationCodeOut = {
  id: string;
  site_pk: string;
  status: string;
  created_at: string;
  expires_at: string;
  redeemed_at: string | null;
  revoked_at: string | null;
  code?: string | null;
  audience?: "device" | "user";
  invited_role?: string | null;
  join_path?: string | null;
};

export type SspEnrollmentOut = {
  id: string;
  site_pk: string;
  status: string;
  device_label: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  decided_by: string | null;
  device_id: string | null;
  site_name?: string | null;
  site_phone?: string | null;
  site_public_id?: string | null;
  audience?: "device" | "user";
  requested_user_id?: string | null;
  invited_role?: string | null;
  user_id?: string | null;
};

export type SspSiteDeviceOut = {
  id: string;
  site_pk: string;
  status: string;
  device_label: string | null;
  approved_by: string | null;
  approved_at: string | null;
  last_seen_at: string | null;
  revoked_at: string | null;
  session_status?: string;
  sessions?: number;
  created_at: string;
};

export type SspPublicActivateOut = {
  status: string;
  poll_token: string;
  enrollment_id: string;
  site: { name: string; phone: string | null };
  message: string;
};

export type SspPublicEnrollmentPollOut = {
  status: string;
  enrollment_id: string;
  message: string;
  claimable?: boolean;
};

export type SspPublicClaimOut = {
  status: string;
  device_token: string;
  expires_at: string;
  site: { id: string; name: string; phone: string | null; site_id: string };
  message: string;
};

export type SspUnitLoginOut = {
  unit_token: string;
  expires_at: string;
  identity: "unit";
  workspace_id: string;
  site: { id: string; name: string | null; kind: string | null; site_id: string | null };
};

export type SspUnitMeOut = {
  identity: "unit";
  workspace_id: string;
  site: { id: string; name: string | null; kind: string | null; is_active: boolean };
  session: { id: string; expires_at: string };
  permissions: string[];
};

export type SspUnitCodeOut = {
  id?: string | null;
  site_pk?: string | null;
  status?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  remaining_seconds: number;
  code: string | null;
  site: { id: string; name: string | null; kind: string | null };
};

export type SspDeviceMeOut = {
  site: { id: string; name: string; phone: string | null; site_id: string; is_active: boolean };
  device: { id: string; status: string; device_label: string | null };
  session: { id: string; expires_at: string };
  identity: "site_device";
};

export type SspSiteMemberOut = {
  id: string;
  workspace_id: string;
  site_pk: string;
  user_id: string;
  created_at: string;
};

export type SspSiteAssignmentOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  form_id: string;
  form_version_id: string;
  site_pk: string;
  status: "active" | "paused" | "completed" | "cancelled";
  cadence: "once";
  filler_mode: "site" | "users" | "group";
  starts_at: string | null;
  due_at: string | null;
  department_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  paused_at: string | null;
  completed_at: string | null;
  form_title?: string | null;
  form_category?: string | null;
  form_status?: string | null;
  fill_status?: string;
  submission_count?: number;
  latest_submission_at?: string | null;
  target_count?: number;
  target_names?: string[];
  definition_snapshot?: { fields?: Array<{ id: string; type: string; label: string; required?: boolean; help_text?: string; options?: Array<{ id: string; label: string }> }> } | null;
};

export type SspSiteOpsOut = {
  site: SspSiteOut;
  assignments: SspSiteAssignmentOut[];
  buckets: Record<string, string[]>;
  submissions: Array<{
    id: string;
    site_assignment_id: string | null;
    form_id: string;
    submitted_at: string;
    submitted_by: string | null;
    device_id?: string | null;
    status: string;
  }>;
  members?: Array<{
    id: string;
    user_id: string;
    role: string | null;
    is_active: boolean;
  }>;
  data_mode: "live" | "empty";
};

export type SspCheckpointOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  code: string;
  name: string;
  location_label?: string | null;
  code_format: string;
  is_active: boolean;
};

export type SspPatrolOut = {
  id: string;
  workspace_id: string;
  company_pk: string;
  name: string;
  description: string;
  status: string;
  department_id?: string | null;
};

export type SspPatrolStopOut = {
  id: string;
  patrol_id: string;
  checkpoint_id: string;
  sort_order: number;
  is_required: boolean;
};

export type SspPatrolRunOut = {
  id: string;
  patrol_id: string;
  status: string;
  planned_start_at?: string | null;
  planned_end_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
};

export type SspCheckpointScanOut = {
  id: string;
  checkpoint_id: string;
  run_id?: string | null;
  result: string;
  scanned_at: string;
};

export type SspScanResultOut = {
  scan: SspCheckpointScanOut;
  checkpoint: { id: string; name?: string; code?: string };
  result: string;
};

export type SspPatrolRunDetailOut = {
  run: SspPatrolRunOut;
  assignees: string[];
  stops: SspPatrolStopOut[];
  scans: SspCheckpointScanOut[];
  progress: {
    total_stops: number;
    required_stops: number;
    completed_stops: number;
    missing_checkpoint_ids: string[];
    percent: number;
  };
  data_mode: string;
};

export type SspEventOut = {
  id: string;
  title: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  created_at: string;
  assignee_user_id?: string | null;
  run_id?: string | null;
  checkpoint_id?: string | null;
};

export type SspEventActionOut = {
  id: string;
  actor_user_id: string;
  action_type: string;
  from_value?: string | null;
  to_value?: string | null;
  note?: string | null;
  created_at: string;
};

export type SspDistributionOut = {
  id: string;
  form_id: string;
  form_version_id?: string | null;
  title: string;
  due_at?: string | null;
  status: string;
  require_completion: boolean;
};

export type SspDistributionTargetOut = {
  id?: string;
  distribution_id?: string;
  user_id?: string;
  status: string;
  effective_status?: string;
  submitted_at?: string | null;
  started_at?: string | null;
  form_id?: string | null;
  title?: string | null;
  due_at?: string | null;
};

export type SspFieldType =
  | "short_text"
  | "long_text"
  | "notes"
  | "number"
  | "time"
  | "single_choice"
  | "multi_choice"
  | "date"
  | "datetime"
  | "heading"
  | "yes_no"
  | "checkbox"
  | "consent";

export type SspFormField = {
  id: string;
  type: SspFieldType;
  label: string;
  help_text?: string;
  required: boolean;
  order?: number;
  options?: Array<{ id: string; label: string }>;
  consent_wording?: string;
};

export type SspFormDefinition = { fields: SspFormField[] };

export type SspFormOut = {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  status: "draft" | "published" | "archived";
  latest_published_version: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  category?: string | null;
};

export type SspFormVersionOut = {
  id: string;
  workspace_id: string;
  form_id: string;
  version: number;
  status: "draft" | "published";
  definition: SspFormDefinition;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
};

export type SspFormDetailOut = {
  form: SspFormOut;
  draft_version: SspFormVersionOut | null;
  latest_published: SspFormVersionOut | null;
  versions: SspFormVersionOut[];
};

export type SspAssignmentOut = {
  id: string;
  workspace_id: string;
  form_id: string;
  form_version_id: string;
  label: string;
  require_account: boolean;
  status: "active" | "completed" | "expired" | "revoked";
  expires_at: string | null;
  max_submissions: number | null;
  submission_count: number;
  created_by: string | null;
  created_at: string;
  revoked_at: string | null;
  completed_at: string | null;
};

export type SspAssignmentCreatedOut = SspAssignmentOut & {
  public_token: string;
  public_path: string;
};

export type SspSubmissionSummaryOut = {
  id: string;
  form_id: string;
  form_title?: string | null;
  form_version_id: string;
  assignment_id: string;
  site_assignment_id?: string | null;
  status: string;
  submitted_at: string;
  has_consent: boolean;
  submitted_by?: string | null;
  submitted_by_name?: string | null;
};

export type SspPersonOut = {
  user_id: string;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  product_role?: "org_admin" | "patrol_manager" | "patrol_officer" | null;
  status: string;
  workspace_role_key?: string | null;
  org_unit_id?: string | null;
  department_id?: string | null;
  manager_user_id?: string | null;
  sites: Array<{ id: string; name?: string | null; kind?: string | null; code?: string | null }>;
  created_at?: string;
  ssp_membership_id?: string;
  created_auth?: boolean;
  resumed?: boolean;
  assignments?: Array<{
    id: string;
    site_assignment_id: string;
    created_at?: string;
    form_id?: string | null;
    form_title?: string | null;
    status?: string | null;
    due_at?: string | null;
  }>;
  submissions?: Array<{
    id: string;
    form_id: string;
    site_assignment_id?: string | null;
    status: string;
    submitted_at?: string | null;
  }>;
};

export type SspMyFormItem = {
  assignment_id: string;
  form_id: string;
  form_title?: string | null;
  form_category?: string | null;
  site_id: string;
  site_name?: string | null;
  status: string;
  fill_status: string;
  due_at?: string | null;
  starts_at?: string | null;
  submitted_at?: string | null;
  submission_id?: string | null;
  form_version_id?: string | null;
};

export type SspSubmissionOut = {
  id: string;
  workspace_id: string;
  form_id: string;
  form_title?: string | null;
  form_version_id: string;
  form_version?: number | null;
  assignment_id: string;
  site_assignment_id?: string | null;
  site_name?: string | null;
  submitted_by?: string | null;
  submitted_by_name?: string | null;
  status: string;
  answers: Record<string, unknown>;
  consent: Array<{ field_id: string; accepted: boolean; consent_wording: string }>;
  definition_snapshot: SspFormDefinition;
  submitted_at: string;
  created_at: string;
};

export type SspPublicPeekOut = {
  requires_access_code: boolean;
  form_title: string;
  form_description: string;
  status: string;
  version?: number;
  definition?: SspFormDefinition;
  require_account?: boolean;
};

export type SspPublicFormOut = {
  form_title: string;
  form_description: string;
  version: number;
  definition: SspFormDefinition;
  require_account: boolean;
};

export type SspPublicSubmitOut = {
  id: string;
  status: string;
  submitted_at: string;
  replayed: boolean;
};

export type WorkforceEmployeeOut = {
  id: string;
  workspace_id: string;
  user_id: string | null;
  membership_id: string | null;
  employee_number: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  username: string | null;
  employment_status: string;
  position_id: string | null;
  region_id: string | null;
  site_id: string | null;
  hire_date: string | null;
  must_change_password?: boolean;
  created_at: string | null;
  updated_at: string | null;
  account_status: string;
};

export type WorkforceLookupItem = {
  id: string;
  name: string;
  code?: string | null;
  is_active: boolean;
  timezone?: string;
};

export type WorkforceLookupsOut = {
  regions: WorkforceLookupItem[];
  sites: WorkforceLookupItem[];
  positions: WorkforceLookupItem[];
  product_roles: string[];
};

export type WorkforceEmployeeCreateIn = {
  first_name: string;
  last_name: string;
  email: string;
  username: string;
  password: string;
  phone?: string;
  employee_number?: string;
  product_role?: string;
  position_id?: string;
  region_id?: string;
  site_id?: string;
  hire_date?: string;
};

export type WorkforceSummaryOut = {
  employees_total: number;
  employees_active: number;
  employees_with_account: number;
  sites_total: number;
  sites_active: number;
  data_mode: "empty" | "live";
};

export type WorkforceRegionOut = {
  id: string;
  workspace_id: string;
  name: string;
  code: string | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkforceRegionWrite = {
  name?: string;
  code?: string | null;
  is_active?: boolean;
  workspace_id?: string;
};

export type WorkforceSiteOut = WorkforceRegionOut & {
  region_id: string | null;
  kind: string;
  address: Record<string, unknown>;
  timezone: string;
  notes: string | null;
  created_by: string | null;
};

export type WorkforceSiteWrite = {
  name?: string;
  code?: string | null;
  kind?: string;
  region_id?: string | null;
  address?: Record<string, unknown>;
  is_active?: boolean;
  timezone?: string;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforcePositionOut = WorkforceRegionOut;

export type WorkforceShiftOut = {
  id: string;
  workspace_id: string;
  employee_id: string | null;
  site_id: string | null;
  region_id: string | null;
  position_id: string | null;
  slot_id: string | null;
  starts_at: string;
  ends_at: string;
  notes: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  employee_name: string | null;
  site_name: string | null;
  region_name: string | null;
  position_name: string | null;
};

export type WorkforceMyShiftOut = {
  id: string;
  starts_at: string;
  ends_at: string;
  local_date: string;
  starts_local: string;
  ends_local: string;
  timezone: string;
  site_id: string | null;
  site_name: string | null;
  region_id: string | null;
  region_name: string | null;
  position_id: string | null;
  position_name: string | null;
  notes: string | null;
  status: "assigned";
  overnight: boolean;
};

export type WorkforceMyShiftsOut = {
  employee: { id: string; first_name: string; last_name: string };
  starts_from: string;
  starts_to: string;
  items: WorkforceMyShiftOut[];
};

export type WorkforceShiftWrite = {
  employee_id?: string;
  site_id?: string;
  region_id?: string | null;
  position_id?: string | null;
  slot_id?: string | null;
  starts_at?: string;
  ends_at?: string;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceIssue = {
  code: string;
  severity: "hard" | "soft";
  category?: "legal" | "policy" | "operational" | "advisory";
  finding_severity?: "blocking" | "warning" | "informational";
  message: string;
  slot_id?: string;
  required_count?: number;
  assigned_count?: number;
  site_id?: string;
  starts_at?: string;
  ends_at?: string;
  qualification_key?: string;
  rule_code?: string;
  employee_id?: string;
};

export type WorkforceSlotOut = {
  id: string;
  workspace_id: string;
  site_id: string | null;
  region_id: string | null;
  position_id: string | null;
  coverage_requirement_id: string | null;
  starts_at: string;
  ends_at: string;
  required_count: number;
  assigned_count: number;
  unfilled_count: number;
  notes: string | null;
  site_name: string | null;
  position_name: string | null;
  timezone: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkforceSlotWrite = {
  site_id?: string;
  region_id?: string | null;
  position_id?: string;
  coverage_requirement_id?: string | null;
  starts_at?: string;
  ends_at?: string;
  required_count?: number;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceCoverageOut = {
  id: string;
  workspace_id: string;
  site_id: string | null;
  position_id: string | null;
  weekday: number;
  start_local: string;
  end_local: string;
  crosses_midnight: boolean;
  required_count: number;
  is_active: boolean;
  notes: string | null;
  site_name: string | null;
  position_name: string | null;
  timezone: string | null;
};

export type WorkforceCoverageWrite = {
  site_id?: string;
  position_id?: string;
  weekday?: number;
  start_local?: string;
  end_local?: string;
  crosses_midnight?: boolean;
  required_count?: number;
  is_active?: boolean;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforcePolicyOut = {
  workspace_id: string;
  max_shift_hours: number;
  min_rest_hours: number | null;
  rest_rule_enabled: boolean;
  weekly_hour_cap: number | null;
};

export type WorkforcePolicyWrite = {
  max_shift_hours?: number;
  min_rest_hours?: number | null;
  rest_rule_enabled?: boolean;
  weekly_hour_cap?: number | null;
  workspace_id?: string;
};

export type WorkforceRulePackOut = {
  pack_code: string;
  name_he: string;
  description_he: string | null;
  pack_kind: string;
};

export type WorkforceRuleOut = {
  id: string;
  workspace_id: string | null;
  pack_code: string;
  rule_code: string;
  version: number;
  name_he: string;
  description_he: string | null;
  rule_type: string;
  verification_status: string;
  severity: string;
  source_citation: string;
  source_section: string | null;
  source_url: string | null;
  reviewed_on: string | null;
  effective_from: string;
  effective_to: string | null;
  parameters: Record<string, unknown>;
  cannot_be_relaxed: boolean;
  enforced_on_assignment: boolean;
  would_block_if_engine_on: boolean;
  origin: "platform" | "workspace";
};

export type WorkforceRuleWrite = {
  pack_code?: string;
  rule_code?: string;
  name_he?: string;
  description_he?: string | null;
  rule_type?: string;
  verification_status?: string;
  severity?: string;
  source_kind?: string;
  source_citation?: string;
  source_section?: string | null;
  source_url?: string | null;
  reviewed_on?: string;
  effective_from?: string;
  scope?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  workspace_id?: string;
};

export type WorkforceRuleCloseWrite = {
  verification_status?: "expired" | "superseded";
  workspace_id?: string;
};

export type WorkforceLegalInstrumentOut = {
  id: string;
  workspace_id: string;
  instrument_kind: string;
  code: string;
  title_he: string;
  citation: string;
  verification_status: string;
  effective_from: string;
  effective_to: string | null;
  in_force: boolean;
  enforced_on_assignment: boolean;
};

export type WorkforceLegalInstrumentWrite = {
  instrument_kind?: string;
  code?: string;
  title_he?: string;
  citation?: string;
  source_url?: string | null;
  verification_status?: string;
  effective_from?: string;
  effective_to?: string | null;
  scope?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceWorkspacePackOut = {
  workspace_id: string;
  pack_code: string;
  is_enabled: boolean;
  notes: string | null;
  enforced_on_assignment: boolean;
};

export type WorkforceWorkspacePackWrite = {
  is_enabled?: boolean;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceEmploymentProfileOut = {
  employee_id: string;
  workspace_id: string;
  rest_weekday: number | null;
  hours_law_covered: boolean;
  sector_pack_code: string | null;
  weekly_pattern: string | null;
  shortened_weekday: number | null;
  is_minor: boolean;
  night_work_restricted: boolean;
  notes: string | null;
};

export type WorkforceEmploymentProfileWrite = {
  rest_weekday?: number | null;
  hours_law_covered?: boolean;
  sector_pack_code?: string | null;
  weekly_pattern?: string | null;
  shortened_weekday?: number | null;
  is_minor?: boolean;
  night_work_restricted?: boolean;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceTimeOffOut = {
  id: string;
  workspace_id: string;
  employee_id: string | null;
  starts_at: string;
  ends_at: string;
  kind: string;
  status: string;
  notes: string | null;
  employee_name: string | null;
};

export type WorkforceTimeOffWrite = {
  employee_id?: string;
  starts_at?: string;
  ends_at?: string;
  kind?: string;
  status?: string;
  notes?: string | null;
  workspace_id?: string;
};

export type WorkforceQualificationWrite = {
  employee_id?: string;
  qualification_key?: string;
  expires_on?: string | null;
  is_active?: boolean;
  workspace_id?: string;
};

export type WorkforceQualificationOut = {
  id: string;
  workspace_id: string;
  employee_id: string;
  qualification_key: string;
  expires_on: string | null;
  is_active: boolean;
};

export type WorkforcePositionRequirementWrite = {
  position_id?: string;
  qualification_key?: string;
  enforcement?: "required" | "preferred";
  workspace_id?: string;
};

export type WorkforcePositionRequirementOut = {
  id: string;
  workspace_id: string;
  position_id: string;
  qualification_key: string;
  enforcement: string;
};

export type WorkforceValidationOut = {
  ok: boolean;
  issues: WorkforceIssue[];
  hard: WorkforceIssue[];
  soft: WorkforceIssue[];
  findings?: WorkforceIssue[];
  legal?: WorkforceIssue[];
  policy_findings?: WorkforceIssue[];
  operational?: WorkforceIssue[];
  advisory?: WorkforceIssue[];
  legal_status: "not_certified";
  certified_legal: false;
  has_blocking_legal_findings?: boolean;
  compliance_disclaimer?: string;
  policy: WorkforcePolicyOut;
};

export type WorkforceWeekValidationOut = WorkforceValidationOut & {
  starts_from: string;
  starts_to: string;
  slots: WorkforceSlotOut[];
  assignments: WorkforceShiftOut[];
  coverage: WorkforceCoverageOut[];
};

export type WorkforceWeekOut = {
  starts_from: string;
  starts_to: string;
  slots: WorkforceSlotOut[];
  assignments: WorkforceShiftOut[];
  coverage: WorkforceCoverageOut[];
  issues: WorkforceIssue[];
  policy: WorkforcePolicyOut;
  legal_status: "not_certified";
  certified_legal: false;
};

export type ApiClient = ReturnType<typeof createApiClient>;
