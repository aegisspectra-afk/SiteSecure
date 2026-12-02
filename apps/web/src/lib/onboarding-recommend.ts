/**
 * Package recommendation from onboarding answers + real authz catalog.
 * Never invents features/prices — reads packages/authz/catalog.json via @site-secure/authz.
 */
import {
  catalogPlansOrdered,
  formatIls,
  getPlan,
  planDisplayBaseIls,
  planHasCapability,
  planHasFeature,
  planLabel,
  type CatalogPlan,
} from "@site-secure/authz";
import type { SmartOnboardingAnswers, TeamSizeId } from "./onboarding-business";

export type PlanRecommendation = {
  planKey: string;
  label: string;
  monthlyIls: number | null;
  monthlyDisplay: string;
  reasonsHe: string[];
  signals: string[];
  highlightsHe: string[];
  audienceHe: string;
  seatsIncluded: number;
  fieldTechnicians: boolean;
  /** True when enterprise custom pricing / contact sales. */
  customPricing: boolean;
  /** Self-serve create still grants Free; intended plan is metadata + billing path. */
  startsOnFreeNoticeHe: string;
};

const FIELD_NEEDS = new Set([
  "dispatch",
  "teams",
  "inventory",
  "warehouse",
  "tech_equipment",
  "installations",
  "service_calls",
]);

const TEAM_WHO = new Set(["technicians", "managers_techs", "multi_teams", "service", "mixed_roles"]);

function employeesFor(teamSize: TeamSizeId | ""): number {
  switch (teamSize) {
    case "1":
      return 1;
    case "2-3":
      return 3;
    case "4-10":
      return 10;
    case "11-25":
      return 25;
    case "25+":
      return 26;
    default:
      return 1;
  }
}

function wantsField(answers: SmartOnboardingAnswers): boolean {
  if (answers.needs.some((n) => FIELD_NEEDS.has(n))) return true;
  if (answers.operations.whoUses.some((w) => TEAM_WHO.has(w))) return true;
  if (answers.goals.some((g) => g === "manage_techs" || g === "schedule" || g === "dispatch"))
    return true;
  const teams = answers.operations.fieldTeams;
  if (teams && teams !== "none") return true;
  return false;
}

function wantsMultiUser(answers: SmartOnboardingAnswers): boolean {
  if (employeesFor(answers.teamSize) >= 2) return true;
  if (answers.operations.whoUses.some((w) => w !== "solo" && w !== "")) return true;
  if (answers.needs.includes("teams") || answers.needs.includes("crm")) return true;
  return false;
}

function wantsProOffice(answers: SmartOnboardingAnswers): boolean {
  // High quote volume exceeds Free quota_quotes=10 — nudge to Pro.
  if (
    answers.operations.jobsPerMonth === "31-75" ||
    answers.operations.jobsPerMonth === "76-150" ||
    answers.operations.jobsPerMonth === "150+"
  ) {
    return true;
  }
  return wantsMultiUser(answers);
}

function rankKey(key: string): number {
  switch (key) {
    case "free":
      return 0;
    case "pro":
      return 1;
    case "business":
      return 2;
    case "enterprise":
      return 3;
    default:
      return 0;
  }
}

function maxPlan(a: string, b: string): string {
  return rankKey(a) >= rankKey(b) ? a : b;
}

/**
 * Recommend the lowest plan that can support the expressed needs,
 * using real catalog capabilities/limits only.
 */
export function recommendPlan(answers: SmartOnboardingAnswers): PlanRecommendation {
  const reasons: string[] = [];
  const signals: string[] = [];
  let planKey = "free";

  const emp = employeesFor(answers.teamSize);
  if (answers.teamSize === "1") {
    signals.push("solo");
    reasons.push("העסק מוגדר כעצמאי / משתמש יחיד");
  } else if (emp >= 2 && emp <= 3) {
    signals.push("small_team");
    reasons.push("צוות קטן (2–3) — מתאים למסלול עם יותר ממשתמש אחד");
    planKey = maxPlan(planKey, "pro");
  } else if (emp >= 4 && emp <= 10) {
    signals.push("growing");
    reasons.push("עסק בצמיחה (4–10 עובדים)");
    planKey = maxPlan(planKey, "pro");
  } else if (emp >= 11 && emp <= 25) {
    signals.push("mid_org");
    reasons.push("ארגון בינוני (11–25 עובדים) — נדרש מסלול צוותי");
    planKey = maxPlan(planKey, "business");
  } else if (emp > 25) {
    signals.push("enterprise_size");
    reasons.push("מעל 25 עובדים — מומלץ מסלול Enterprise עם תמחור מותאם");
    planKey = maxPlan(planKey, "enterprise");
  }

  if (wantsField(answers)) {
    signals.push("field_technicians");
    reasons.push("נדרשות יכולות שטח / טכנאים / שיבוץ (קיימות במסלול Business ומעלה)");
    // Only Business+ has field.technicians in catalog
    if (planHasCapability("business", "field.technicians")) {
      planKey = maxPlan(planKey, "business");
    }
  }

  if (wantsMultiUser(answers) && !wantsField(answers)) {
    signals.push("multi_user");
    reasons.push("יותר ממשתמש אחד / תפקידים משותפים — Free מוגבל למשתמש אחד");
    planKey = maxPlan(planKey, "pro");
  }

  if (wantsProOffice(answers) && planKey === "free") {
    signals.push("quotes_volume");
    reasons.push("פעילות הצעות / מכירות שוטפת — Pro מסיר מגבלת 10 הצעות בחודש");
    planKey = maxPlan(planKey, "pro");
  }

  if (answers.needs.includes("inventory") || answers.needs.includes("warehouse")) {
    signals.push("inventory");
    reasons.push("ניהול מלאי / מחסן — זמין במסלול Business");
    if (planHasFeature("business", "inventory")) {
      planKey = maxPlan(planKey, "business");
    }
  }

  if (answers.needs.includes("reports") || answers.needs.includes("automation")) {
    signals.push("reports_automation");
    reasons.push("דוחות / אוטומציות — זמינים במסלול Business");
    if (planHasFeature("business", "reports")) {
      planKey = maxPlan(planKey, "business");
    }
  }

  if (answers.needs.includes("ai") || answers.needs.includes("customer_portal")) {
    // Portal exists as product area; AI is enterprise feature in catalog.
    if (answers.needs.includes("ai") && planHasFeature("enterprise", "ai")) {
      signals.push("ai");
      reasons.push("AI Assistant מופיע במסלול Enterprise בקטלוג היכולות");
      planKey = maxPlan(planKey, "enterprise");
    }
  }

  if (answers.operations.whoUses.includes("multi_teams") || answers.operations.fieldTeams === "4+") {
    signals.push("multi_teams");
    reasons.push("מבנה מרובה צוותים");
    planKey = maxPlan(planKey, "business");
  }

  // Ensure recommended plan actually exists
  const plan = getPlan(planKey) ?? getPlan("free");
  const key = plan?.key ?? "free";
  const commercial = (plan as CatalogPlan | undefined)?.commercial;
  const monthly = plan ? planDisplayBaseIls(plan as CatalogPlan) : null;

  if (reasons.length === 0) {
    reasons.push("התחלה מסודרת עם משתמש אחד — מסלול Free מספיק להתחלה");
  }

  const seats = Number(plan?.limits?.max_members ?? 1);
  const field = planHasCapability(key, "field.technicians");

  return {
    planKey: key,
    label: planLabel(key),
    monthlyIls: monthly ?? null,
    monthlyDisplay: formatIls(monthly ?? null),
    reasonsHe: reasons,
    signals,
    highlightsHe: commercial?.highlights_he ?? [],
    audienceHe: commercial?.audience_he ?? "",
    seatsIncluded: seats <= 0 ? 0 : seats,
    fieldTechnicians: field,
    customPricing: Boolean(commercial?.custom_pricing) || key === "enterprise",
    startsOnFreeNoticeHe:
      "יצירת סביבת העבודה מתחילה במסלול Free (גישה תהליכית). הבחירה נשמרת כהמלצה / כוונת שדרוג — ללא חיוב אוטומטי.",
  };
}

export function allPublicPlans(): CatalogPlan[] {
  return catalogPlansOrdered();
}
