/**
 * Central marketing analytics events.
 * GA4 only when VITE_GA_MEASUREMENT_ID is set; never sends PII field values.
 */

export type MarketingEventName =
  | "page_view"
  | "cta_click"
  | "pricing_view"
  | "demo_start"
  | "beta_submit"
  | "signup_start"
  | "signup_started"
  | "signup_complete"
  | "signup_completed"
  | "email_verification_completed"
  | "onboarding_started"
  | "onboarding_completed"
  | "workspace_created"
  | "first_customer_created"
  | "first_job_created"
  | "first_quote_created"
  | "first_meaningful_action"
  | "upgrade_cta_viewed"
  | "upgrade_cta_clicked"
  | "plan_selected"
  | "subscription_start"
  | "enterprise_lead"
  | "calculator_complete";

type EventParams = Record<string, string | number | boolean | undefined>;

const TTFV_START_KEY = "ss.ttfv.start.v1";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

function gaId(): string {
  return ((import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined) ?? "").trim();
}

export function trackMarketingEvent(name: MarketingEventName, params: EventParams = {}) {
  const safe: EventParams = { ...params };
  // Never forward free-text or keys that might contain personal data.
  delete safe.email;
  delete safe.phone;
  delete safe.full_name;
  delete safe.name;
  delete safe.customer_name;
  delete safe.contact_name;
  delete safe.address;
  delete safe.company;

  try {
    if (typeof window !== "undefined" && typeof window.gtag === "function" && gaId()) {
      window.gtag("event", name, safe);
    }
  } catch {
    /* ignore analytics failures */
  }

  if (import.meta.env.DEV) {
    console.debug("[mkt-analytics]", name, safe);
  }
}

export function markOnboardingFlowStarted() {
  if (typeof window === "undefined") return;
  try {
    if (!window.localStorage.getItem(TTFV_START_KEY)) {
      window.localStorage.setItem(TTFV_START_KEY, String(Date.now()));
    }
  } catch {
    /* non-blocking */
  }
}

export function elapsedSinceOnboardingStartMs(): number | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(TTFV_START_KEY);
    if (!raw) return undefined;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
    return Math.max(0, Date.now() - parsed);
  } catch {
    return undefined;
  }
}

/**
 * Non-blocking, privacy-safe product activation milestone tracking (once per workspace per event).
 */
export function trackActivationMilestone(
  workspaceId: string | null | undefined,
  event:
    | "first_customer_created"
    | "first_job_created"
    | "first_quote_created"
    | "onboarding_started"
    | "onboarding_completed"
    | "workspace_created",
  params: EventParams = {},
) {
  if (typeof window === "undefined") return;
  const scope = workspaceId || "account";
  const dedupeKey = `ss.milestone.${scope}.${event}`;
  try {
    if (window.localStorage.getItem(dedupeKey)) return;
    window.localStorage.setItem(dedupeKey, "1");
  } catch {
    /* continue best-effort without throwing */
  }

  trackMarketingEvent(event, {
    workspace_scope: workspaceId ? "workspace" : "account",
    ...params,
  });

  if (
    event === "first_customer_created" ||
    event === "first_job_created" ||
    event === "first_quote_created"
  ) {
    const firstKey = `ss.milestone.${scope}.first_meaningful_action`;
    try {
      if (!window.localStorage.getItem(firstKey)) {
        window.localStorage.setItem(firstKey, "1");
        const ttfvMs = elapsedSinceOnboardingStartMs();
        trackMarketingEvent("first_meaningful_action", {
          action: event,
          ...(ttfvMs !== undefined ? { ttfv_ms: ttfvMs } : {}),
        });
      }
    } catch {
      /* non-blocking */
    }
  }
}

/** Inject GA4 bootstrap once when measurement id is configured. */
export function ensureGaBootstrap() {
  const id = gaId();
  if (!id || typeof document === "undefined") return;
  if (document.getElementById("ss-ga4")) return;

  const s = document.createElement("script");
  s.id = "ss-ga4";
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, { anonymize_ip: true });
}
