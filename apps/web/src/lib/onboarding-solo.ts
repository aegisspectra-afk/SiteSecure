import type { OnboardingDraft, WorkspaceOnboardingMetadata } from "@site-secure/api-client";

const STORAGE_KEY = "ss-solo-onboarding";

export const CONSOLIDATED_ONBOARDING_STEPS = [
  { id: "personalize", label: "onboardingStepPersonalize" },
  { id: "start_working", label: "onboardingStepStartWorking" },
] as const;

export type ConsolidatedOnboardingStepId =
  (typeof CONSOLIDATED_ONBOARDING_STEPS)[number]["id"];

export const SOLO_ONBOARDING_STEPS = CONSOLIDATED_ONBOARDING_STEPS;

export type SoloOnboardingStepId = ConsolidatedOnboardingStepId;

const STEP_IDS: readonly SoloOnboardingStepId[] = CONSOLIDATED_ONBOARDING_STEPS.map((s) => s.id);

export function isSoloOnboardingStepId(value: unknown): value is SoloOnboardingStepId {
  return typeof value === "string" && (STEP_IDS as readonly string[]).includes(value);
}

export function previousSoloOnboardingStep(step: SoloOnboardingStepId): SoloOnboardingStepId | null {
  const idx = STEP_IDS.indexOf(step);
  if (idx <= 0) return null;
  return STEP_IDS[idx - 1] ?? null;
}

export function nextSoloOnboardingStep(step: SoloOnboardingStepId): SoloOnboardingStepId | null {
  const idx = STEP_IDS.indexOf(step);
  if (idx < 0 || idx >= STEP_IDS.length - 1) return null;
  return STEP_IDS[idx + 1] ?? null;
}

function mapRawStepToConsolidated(raw: unknown): SoloOnboardingStepId | null {
  if (typeof raw !== "string") return null;
  if (raw === "personalize" || raw === "business_vat" || raw === "payment_terms" || raw === "catalog") {
    return "personalize";
  }
  if (raw === "start_working" || raw === "first_customer" || raw === "first_quote") {
    return "start_working";
  }
  return null;
}

export function resolveInitialSoloOnboardingStep(
  metadata?: WorkspaceOnboardingMetadata | null,
  draft?: OnboardingDraft | null,
): SoloOnboardingStepId {
  const metaPrefStep = mapRawStepToConsolidated(metadata?.preferences?.ui_step);
  if (metaPrefStep) return metaPrefStep;
  const metaStep = mapRawStepToConsolidated(metadata?.step);
  if (metaStep) return metaStep;
  const draftPrefStep = mapRawStepToConsolidated(draft?.preferences?.ui_step);
  if (draftPrefStep) return draftPrefStep;
  const draftStep = mapRawStepToConsolidated(draft?.step);
  if (draftStep) return draftStep;
  return "personalize";
}

/** Map consolidated UI step onto the backend-accepted step allowlist. */
export function toWireOnboardingStep(
  step: SoloOnboardingStepId,
): "business_vat" | "first_customer" {
  return step === "start_working" ? "first_customer" : "business_vat";
}

const WIRE_SKIPPED_ALLOWLIST = new Set([
  "business_vat",
  "payment_terms",
  "catalog",
  "first_customer",
  "first_quote",
]);

/**
 * Consolidated UI skip ids (e.g. `personalize`) are not accepted by the API.
 * Map them onto the server allowlist so persistence does not 400.
 */
export function toWireSkippedSteps(steps: readonly string[] | undefined | null): string[] {
  if (!steps?.length) return [];
  const out: string[] = [];
  for (const raw of steps) {
    const key = String(raw).trim();
    if (!key) continue;
    const wire =
      key === "personalize"
        ? "catalog"
        : key === "start_working"
          ? "first_customer"
          : WIRE_SKIPPED_ALLOWLIST.has(key)
            ? key
            : null;
    if (wire && !out.includes(wire)) out.push(wire);
  }
  return out;
}

/**
 * Payment terms are the owner's own wording (the product does not supply legal text).
 * The field starts with a bracketed placeholder that must be replaced before saving.
 */
export function paymentTermsReady(raw: string): boolean {
  const text = raw.trim();
  return text.length > 0 && !/[[\]]/.test(text);
}

/**
 * Legacy fallback helpers kept for backward-compatibility with existing helpers/tests;
 * primary persistence is server-side via `profiles.onboarding_draft` and `workspaces.onboarding_metadata`.
 */
export function markSoloOnboarding(workspaceId: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, workspaceId);
  } catch {
    // ignore quota / private mode
  }
}

export function readSoloOnboarding(workspaceId?: string | null): string | null {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    if (workspaceId && stored !== workspaceId) return null;
    return stored;
  } catch {
    return null;
  }
}

export function clearSoloOnboarding(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function parseCatalogImportRows(csvText: string): { name: string; sku?: string; list_price: number }[] {
  const text = csvText.replace(/^\uFEFF/, "").trim();
  if (!text) return [];
  const [headerLine, ...lines] = text.split(/\r?\n/).filter((line) => line.trim());
  if (!headerLine || lines.length === 0) return [];
  const headers = headerLine.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "").toLowerCase());
  const nameIdx = headers.findIndex((h) => ["name", "שם", "display_name"].includes(h));
  const skuIdx = headers.findIndex((h) => ["sku", "מקט", "מק״ט", 'מק"ט'].includes(h));
  const priceIdx = headers.findIndex((h) => ["list_price", "price", "מחיר"].includes(h));
  if (nameIdx < 0) return [];
  const rows: { name: string; sku?: string; list_price: number }[] = [];
  for (const line of lines.slice(0, 200)) {
    const cells = line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
    const name = cells[nameIdx]?.trim();
    if (!name || /^[=+\-@\t\r]/.test(name)) continue;
    const sku = skuIdx >= 0 ? cells[skuIdx]?.trim() : undefined;
    const priceRaw = priceIdx >= 0 ? cells[priceIdx]?.trim() : "0";
    const list_price = Number(priceRaw.replace(",", ".")) || 0;
    rows.push({ name: name.slice(0, 200), sku: sku || undefined, list_price });
  }
  return rows;
}
