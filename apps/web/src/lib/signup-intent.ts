import {
  catalogPlansOrdered,
  planAllowsExtraSeats,
  type CatalogPlan,
} from "@site-secure/authz";
import { peekPublicCctvDraft, type PublicCctvDraft } from "./public-cctv-draft";

export const SIGNUP_INTENT_STORAGE_KEY = "ss.signup-intent.v1";
export const SIGNUP_INTENT_TTL_MS = 24 * 60 * 60 * 1000;
const LEGACY_PREFERRED_PLAN_KEY = "ss_preferred_plan";

export type CanonicalPlanIntentKey = "free" | "pro" | "business" | "enterprise";
export type SelfServePlanIntentKey = "free" | "pro" | "business";

export type SignupIntent = {
  plan_key: CanonicalPlanIntentKey;
  extra_seats: number;
  source_path?: string;
  cctv_draft?: PublicCctvDraft | null;
  updated_at: string;
};

function catalogPlanByKey(planKey: CanonicalPlanIntentKey): CatalogPlan | undefined {
  return catalogPlansOrdered().find((plan) => plan.key === planKey);
}

export function normalizePlanIntentKey(raw: unknown): CanonicalPlanIntentKey | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  const normalized = cleaned === "solo" ? "free" : cleaned;
  const validKeys = new Set(catalogPlansOrdered().map((plan) => plan.key));
  if (!validKeys.has(normalized)) return null;
  if (
    normalized === "free" ||
    normalized === "pro" ||
    normalized === "business" ||
    normalized === "enterprise"
  ) {
    return normalized;
  }
  return null;
}

export function isSelfServePlanKey(planKey: CanonicalPlanIntentKey | null): planKey is SelfServePlanIntentKey {
  return planKey === "free" || planKey === "pro" || planKey === "business";
}

export function normalizeExtraSeats(planKey: CanonicalPlanIntentKey, raw: unknown): number {
  const plan = catalogPlanByKey(planKey);
  if (!plan || !planAllowsExtraSeats(plan)) return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(500, Math.floor(num));
}

function safeStorageGet(storage: Storage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(storage: Storage | undefined, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    /* ignore storage restrictions */
  }
}

function safeStorageRemove(storage: Storage | undefined, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore storage restrictions */
  }
}

function currentLocalStorage(): Storage | undefined {
  return typeof localStorage !== "undefined" ? localStorage : undefined;
}

function currentSessionStorage(): Storage | undefined {
  return typeof sessionStorage !== "undefined" ? sessionStorage : undefined;
}

export function clearSignupIntent(): void {
  safeStorageRemove(currentLocalStorage(), SIGNUP_INTENT_STORAGE_KEY);
  safeStorageRemove(currentSessionStorage(), LEGACY_PREFERRED_PLAN_KEY);
}

export function saveSignupIntent(input: {
  plan_key: unknown;
  extra_seats?: unknown;
  source_path?: string;
  cctv_draft?: PublicCctvDraft | null;
  now?: number;
}): SignupIntent | null {
  const planKey = normalizePlanIntentKey(input.plan_key);
  if (!planKey) return null;

  const extraSeats = normalizeExtraSeats(planKey, input.extra_seats);
  const nowMs = typeof input.now === "number" && Number.isFinite(input.now) ? input.now : Date.now();
  const sourcePath =
    typeof input.source_path === "string" && input.source_path.trim().startsWith("/")
      ? input.source_path.trim()
      : undefined;
  const cctvDraft = input.cctv_draft ?? peekPublicCctvDraft() ?? undefined;

  const intent: SignupIntent = {
    plan_key: planKey,
    extra_seats: extraSeats,
    ...(sourcePath ? { source_path: sourcePath } : {}),
    ...(cctvDraft ? { cctv_draft: cctvDraft } : {}),
    updated_at: new Date(nowMs).toISOString(),
  };

  safeStorageSet(currentLocalStorage(), SIGNUP_INTENT_STORAGE_KEY, JSON.stringify(intent));
  safeStorageRemove(currentSessionStorage(), LEGACY_PREFERRED_PLAN_KEY);
  return intent;
}

export function readSignupIntent(now = Date.now()): SignupIntent | null {
  const ls = currentLocalStorage();
  const raw = safeStorageGet(ls, SIGNUP_INTENT_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SignupIntent>;
      const planKey = normalizePlanIntentKey(parsed?.plan_key);
      const updatedMs = typeof parsed?.updated_at === "string" ? Date.parse(parsed.updated_at) : NaN;
      if (!planKey || !Number.isFinite(updatedMs) || now - updatedMs > SIGNUP_INTENT_TTL_MS || now - updatedMs < -60_000) {
        safeStorageRemove(ls, SIGNUP_INTENT_STORAGE_KEY);
        return null;
      }
      return {
        plan_key: planKey,
        extra_seats: normalizeExtraSeats(planKey, parsed.extra_seats),
        ...(typeof parsed.source_path === "string" ? { source_path: parsed.source_path } : {}),
        ...(parsed.cctv_draft ? { cctv_draft: parsed.cctv_draft } : {}),
        updated_at: new Date(updatedMs).toISOString(),
      };
    } catch {
      safeStorageRemove(ls, SIGNUP_INTENT_STORAGE_KEY);
      return null;
    }
  }

  // One-time migration fallback from legacy sessionStorage key if present.
  const legacyRaw = safeStorageGet(currentSessionStorage(), LEGACY_PREFERRED_PLAN_KEY);
  const legacyPlan = normalizePlanIntentKey(legacyRaw);
  if (legacyPlan) {
    return saveSignupIntent({ plan_key: legacyPlan, now });
  }
  return null;
}

export function isInviteNextPath(next?: string | null): boolean {
  return typeof next === "string" && next.trim().startsWith("/invite/");
}

export function resolveSignupIntent(opts?: {
  queryPlan?: unknown;
  querySeats?: unknown;
  userMetadata?: Record<string, unknown> | null;
  sourcePath?: string;
  now?: number;
  allowEnterprise?: boolean;
  ignoreStored?: boolean;
}): SignupIntent | null {
  const now = opts?.now ?? Date.now();
  const allowEnterprise = opts?.allowEnterprise !== false;
  if (opts?.ignoreStored) return null;

  const queryPlan = normalizePlanIntentKey(opts?.queryPlan);
  if (queryPlan && (allowEnterprise || isSelfServePlanKey(queryPlan))) {
    return saveSignupIntent({
      plan_key: queryPlan,
      extra_seats: opts?.querySeats,
      source_path: opts?.sourcePath,
      now,
    });
  }

  const stored = readSignupIntent(now);
  if (stored && (allowEnterprise || isSelfServePlanKey(stored.plan_key))) {
    const liveDraft = peekPublicCctvDraft();
    if (liveDraft && !stored.cctv_draft) {
      return saveSignupIntent({
        plan_key: stored.plan_key,
        extra_seats: stored.extra_seats,
        source_path: stored.source_path,
        cctv_draft: liveDraft,
        now,
      });
    }
    return stored;
  }

  const metaPlan = normalizePlanIntentKey(opts?.userMetadata?.intended_plan_key);
  if (metaPlan && (allowEnterprise || isSelfServePlanKey(metaPlan))) {
    const metaDraft = opts?.userMetadata?.cctv_draft as PublicCctvDraft | undefined;
    return saveSignupIntent({
      plan_key: metaPlan,
      extra_seats: opts?.userMetadata?.intended_extra_seats,
      source_path: opts?.sourcePath,
      cctv_draft: metaDraft ?? peekPublicCctvDraft() ?? undefined,
      now,
    });
  }

  return null;
}

export function signupIntentSearchParams(opts: {
  next?: string | null;
  plan?: string | null;
  seats?: number | null;
}): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (opts.next) out.next = opts.next;
  const planKey = normalizePlanIntentKey(opts.plan);
  if (planKey) {
    out.plan = planKey;
    const seats = normalizeExtraSeats(planKey, opts.seats);
    if (seats > 0) out.seats = seats;
  }
  return out;
}
