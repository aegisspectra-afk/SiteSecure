import { ApiClientError } from "@site-secure/api-client";
import {
  PRICING_CAPABILITY_ROWS,
  catalogPlansOrdered,
  planHasCapability,
  planLabel,
} from "@site-secure/authz";
import { he } from "../i18n/he";

export const BILLING_ROUTE = "/app/settings/billing";

export type PlanQuotaNotice = {
  message: string;
  ctaLabel: string;
  ctaHref: string;
  resource: string;
  capabilityKey?: string;
  requiredPlanKey?: string;
};

const EXTRA_CAPABILITY_LABELS: Record<string, string> = {
  "field.dispatch": "שיבוץ עבודות",
};

function capabilityLabelHe(capabilityKey: string): string | null {
  if (!capabilityKey) return null;
  const row = PRICING_CAPABILITY_ROWS.find((item) => item.key === capabilityKey);
  if (row?.label_he) return row.label_he;
  return EXTRA_CAPABILITY_LABELS[capabilityKey] ?? null;
}

function resolveRequiredPlanKey(
  capabilityKey: string,
  hintedPlanKey?: unknown,
): string | undefined {
  const ordered = catalogPlansOrdered();
  if (capabilityKey) {
    const fromCatalog = ordered.find((plan) => planHasCapability(plan.key, capabilityKey));
    if (fromCatalog) return fromCatalog.key;
  }
  const hinted = typeof hintedPlanKey === "string" ? hintedPlanKey.trim().toLowerCase() : "";
  if (hinted && ordered.some((plan) => plan.key === hinted)) {
    return hinted;
  }
  return undefined;
}

function capabilityNotice(details: Record<string, unknown>): PlanQuotaNotice {
  const capabilityKey = String(details.capability || details.capability_key || "").trim();
  const requiredPlanKey = resolveRequiredPlanKey(
    capabilityKey,
    details.required_plan ?? details.required_plan_hint,
  );
  const capLabel = capabilityLabelHe(capabilityKey);
  const planName = requiredPlanKey ? planLabel(requiredPlanKey) : null;

  let message: string;
  if (capLabel && planName) {
    message = `היכולת "${capLabel}" זמינה החל ממסלול ${planName}.`;
  } else if (planName) {
    message = `יכולת זו זמינה החל ממסלול ${planName}.`;
  } else if (capLabel) {
    message = `המסלול הנוכחי אינו כולל את היכולת "${capLabel}".`;
  } else {
    message = "המסלול הנוכחי אינו כולל יכולת זו.";
  }

  return {
    message,
    ctaLabel: planName ? `מעבר לבקשת מעבר למסלול ${planName}` : "לפרטי תוכנית ובקשת מעבר מסלול",
    ctaHref: BILLING_ROUTE,
    resource: "capability",
    capabilityKey: capabilityKey || undefined,
    requiredPlanKey,
  };
}

function resolveQuotaUpgradePlan(
  details: Record<string, unknown>,
  currentPlanKey?: string | null,
): string {
  const ordered = catalogPlansOrdered().filter((plan) => plan.key !== "free");
  const hinted = typeof details.required_plan === "string"
    ? details.required_plan
    : typeof details.required_plan_hint === "string"
      ? details.required_plan_hint
      : "";
  const normalizedHint = hinted.trim().toLowerCase();
  if (normalizedHint && ordered.some((plan) => plan.key === normalizedHint)) {
    return normalizedHint;
  }
  const current = (currentPlanKey ?? "").trim().toLowerCase();
  if (current === "pro") return "business";
  if (current === "business") return "enterprise";
  return "pro";
}

function usageSuffix(details: Record<string, unknown>): string {
  const current = Number(details.current);
  const limit = Number(details.limit);
  if (!Number.isFinite(current) || !Number.isFinite(limit) || limit <= 0) return "";
  return ` (${current}/${limit})`;
}

/** Machine-readable plan quota errors → contextual Hebrew UX + billing route CTA (never invent checkout). */
export function planQuotaNotice(
  err: unknown,
  currentPlanKey?: string | null,
): PlanQuotaNotice | null {
  if (!(err instanceof ApiClientError) || err.code !== "PLAN_LIMIT_REACHED") return null;
  const details = (err.details ?? {}) as Record<string, unknown>;
  const resource = String(details.resource || details.limit_key || "");
  const hasCapability =
    resource === "capability" ||
    Boolean(details.capability || details.capability_key);
  if (hasCapability) {
    return capabilityNotice(details);
  }
  const used = usageSuffix(details);
  const requiredPlanKey = resolveQuotaUpgradePlan(details, currentPlanKey);
  const targetLabel = planLabel(requiredPlanKey);
  const defaultCta =
    requiredPlanKey && targetLabel
      ? `לבקשת מעבר למסלול ${targetLabel}`
      : "לפרטי תוכנית ובקשת מעבר מסלול";
  if (resource === "customers" || resource === "quota_clients") {
    return {
      message: `${he.clientsAtLimit}${used}. ${he.upgradeToIncreaseClients}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "quotes" || resource === "quota_quotes") {
    return {
      message: `${he.quotesAtLimit}${used}. ${he.upgradeToIncreaseQuotes}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "storage" || resource === "storage_gb") {
    return {
      message: he.storageQuotaReached,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "seats_field") {
    return {
      message: `${he.seatsFieldAtLimit}${used}. ${he.upgradeToIncreaseSeats}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "seats_operator") {
    return {
      message: `${he.seatsOperatorAtLimit}${used}. ${he.upgradeToIncreaseSeats}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "technicians" || resource === "max_technicians") {
    return {
      message: `${he.techniciansAtLimit}${used}. ${he.upgradeToIncreaseSeats}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  if (resource === "members" || resource === "max_members") {
    return {
      message: `${he.membersAtLimit}${used}. ${he.upgradeToIncreaseSeats}`,
      ctaLabel: defaultCta,
      ctaHref: BILLING_ROUTE,
      resource,
      requiredPlanKey,
    };
  }
  return {
    message: err.message || he.planLimitReached,
    ctaLabel: defaultCta,
    ctaHref: BILLING_ROUTE,
    resource,
    requiredPlanKey,
  };
}

/** Machine-readable plan quota errors → contextual Hebrew UX (never invent checkout). */
export function planQuotaMessage(err: unknown): string | null {
  return planQuotaNotice(err)?.message ?? null;
}
