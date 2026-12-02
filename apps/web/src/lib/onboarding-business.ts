/** Structured smart-onboarding questionnaire (Hebrew SaaS setup). */

export const REGISTRATION_TYPES = [
  "exempt",
  "authorized",
  "ltd",
  "partnership",
  "other",
] as const;

export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

export const REGISTRATION_TYPE_LABELS: Record<RegistrationType, string> = {
  exempt: "עוסק פטור",
  authorized: "עוסק מורשה",
  ltd: "חברה בע״מ",
  partnership: "שותפות",
  other: "אחר",
};

export const REGISTRATION_NUMBER_LABELS: Record<RegistrationType, string> = {
  exempt: "מספר עוסק / תעודת זהות",
  authorized: "מספר עוסק מורשה",
  ltd: "מספר ח.פ.",
  partnership: "מספר שותפות",
  other: "מספר מזהה עסקי",
};

/** Maps to branding.businessNumberType used by company_profile / validate_branding_values. */
export function toBrandingNumberType(type: RegistrationType | ""): string {
  switch (type) {
    case "exempt":
      return "exempt_dealer";
    case "authorized":
      return "authorized_dealer";
    case "ltd":
      return "company_number";
    case "partnership":
      // No dedicated partnership type in COMPANY_PROFILE allowlist — keep valid "other".
      return "other";
    case "other":
      return "other";
    default:
      return "other";
  }
}

/** Primary activity domains shown on workspace-fit onboarding (stable ids for drafts). */
export const SPECIALTY_OPTIONS = [
  { id: "cctv", label: "מצלמות ומערכות CCTV" },
  { id: "alarm", label: "אזעקות" },
  { id: "access_control", label: "בקרת כניסה" },
  { id: "intercom", label: "אינטרקום" },
  { id: "network", label: "תקשורת ורשתות" },
  { id: "low_voltage", label: "תשתיות ומערכות מתח נמוך" },
  { id: "service", label: "שירות ותיקונים" },
  { id: "maintenance", label: "תחזוקה" },
  { id: "integrated", label: "מגוון מערכות" },
] as const;

export const TEAM_SIZE_OPTIONS = [
  { id: "1", label: "אני לבד", employees: 1 },
  { id: "2-3", label: "2–3 עובדים", employees: 3 },
  { id: "4-10", label: "4–10 עובדים", employees: 10 },
  { id: "11-25", label: "11–25 עובדים", employees: 25 },
  { id: "25+", label: "יותר מ-25 עובדים", employees: 26 },
] as const;

export type TeamSizeId = (typeof TEAM_SIZE_OPTIONS)[number]["id"];

/** Map legacy onboarding team_size ids onto the new scale. */
export function normalizeTeamSizeId(raw: string | number | null | undefined): TeamSizeId | "" {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (v === "1" || v === "solo") return "1";
  if (v === "2-3" || v === "2-5") return v === "2-5" ? "2-3" : "2-3";
  if (v === "4-10" || v === "6-15") return "4-10";
  if (v === "11-25" || v === "16+") return v === "16+" ? "11-25" : "11-25";
  if (v === "25+") return "25+";
  return (TEAM_SIZE_OPTIONS.find((o) => o.id === v)?.id as TeamSizeId | undefined) || "";
}

export const WHO_USES_OPTIONS = [
  { id: "solo", label: "אני בלבד" },
  { id: "technicians", label: "צוות טכנאים" },
  { id: "sales", label: "צוות מכירות" },
  { id: "managers_techs", label: "מנהלים וטכנאים" },
  { id: "office", label: "משרד / אדמיניסטרציה" },
  { id: "service", label: "צוות שירות" },
  { id: "multi_teams", label: "מספר צוותים" },
  { id: "mixed_roles", label: "שילוב של מספר תפקידים" },
] as const;

export const WORKFLOW_OPTIONS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "sheets", label: "Excel / Google Sheets" },
  { id: "crm", label: "CRM" },
  { id: "job_system", label: "מערכת ייעודית" },
  { id: "paper", label: "ניהול ידני" },
  { id: "multiple", label: "שילוב של כמה מערכות" },
  { id: "other", label: "אחר" },
] as const;

export const JOBS_PER_MONTH_OPTIONS = [
  { id: "1-10", label: "1–10" },
  { id: "11-30", label: "11–30" },
  { id: "31-75", label: "31–75" },
  { id: "76-150", label: "76–150" },
  { id: "150+", label: "יותר מ-150" },
  { id: "unknown", label: "לא יודע / משתנה" },
] as const;

export const WORK_TYPE_OPTIONS = [
  { id: "small_install", label: "התקנות קטנות" },
  { id: "large_install", label: "התקנות גדולות" },
  { id: "complex_projects", label: "פרויקטים מורכבים" },
  { id: "service_repairs", label: "עבודות שירות ותיקונים" },
  { id: "periodic_maintenance", label: "תחזוקה תקופתית" },
  { id: "business_clients", label: "התקנות לעסקים" },
  { id: "residential", label: "התקנות ללקוחות פרטיים" },
  { id: "contractors", label: "עבודה מול חברות וקבלנים" },
] as const;

export const FIELD_TEAMS_OPTIONS = [
  { id: "none", label: "לא, אני עובד לבד" },
  { id: "1", label: "צוות אחד" },
  { id: "2-3", label: "2–3 צוותים" },
  { id: "4+", label: "4 צוותים ומעלה" },
  { id: "techs_and_managers", label: "צוותי טכנאים ומנהלים" },
] as const;

export const NEED_OPTIONS = [
  { id: "customers", label: "ניהול לקוחות" },
  { id: "crm", label: "CRM" },
  { id: "quotes", label: "הפקת הצעות מחיר" },
  { id: "projects", label: "ניהול פרויקטים" },
  { id: "installations", label: "ניהול התקנות" },
  { id: "service_calls", label: "קריאות שירות" },
  { id: "calendar", label: "יומן עבודה" },
  { id: "dispatch", label: "תיאום טכנאים" },
  { id: "teams", label: "ניהול צוותים" },
  { id: "inventory", label: "ניהול מלאי" },
  { id: "warehouse", label: "מחסן" },
  { id: "tech_equipment", label: "ציוד אצל טכנאים" },
  { id: "maintenance_contracts", label: "ניהול חוזי תחזוקה" },
  { id: "documents", label: "מסמכים" },
  { id: "esign", label: "חתימות דיגיטליות" },
  { id: "reports", label: "דוחות" },
  { id: "finance", label: "ניהול פיננסי" },
  { id: "customer_portal", label: "פורטל לקוחות" },
  { id: "automation", label: "אוטומציות" },
  { id: "ai", label: "AI Assistant" },
] as const;

export const GOAL_OPTIONS = [
  { id: "faster_quotes", label: "להפיק הצעות מחיר מהר יותר" },
  { id: "customers_one_place", label: "לנהל את כל הלקוחות במקום אחד" },
  { id: "stop_losing_jobs", label: "להפסיק לאבד עבודות" },
  { id: "manage_techs", label: "לנהל טכנאים" },
  { id: "schedule", label: "לתאם עבודות ויומן" },
  { id: "track_installs", label: "לעקוב אחר התקנות" },
  { id: "service_calls", label: "לנהל קריאות שירות" },
  { id: "inventory_control", label: "לשלוט בציוד ובמלאי" },
  { id: "reports", label: "להפיק דוחות" },
  { id: "better_service", label: "לשפר את השירות ללקוחות" },
  { id: "grow", label: "להגדיל את העסק" },
  { id: "professionalize", label: "להפוך את העסק למסודר ומקצועי יותר" },
] as const;

export type BusinessIdentityDraft = {
  legalName: string;
  registrationType: RegistrationType | "";
  registrationNumber: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  website: string;
};

export type OperationsDraft = {
  whoUses: string[];
  workflow: string[];
  jobsPerMonth: string;
  workTypes: string[];
  fieldTeams: string;
  specialtyOther: string;
};

export type SmartOnboardingAnswers = {
  workspaceName: string;
  businessType: string;
  specialties: string[];
  identity: BusinessIdentityDraft;
  teamSize: TeamSizeId | "";
  operations: OperationsDraft;
  needs: string[];
  goals: string[];
  catalogChoice: "with_catalog" | "without_catalog" | "";
  selectedPlanKey: string;
};

export const WIZARD_STEPS = [
  { id: "identity", title: "ספר לנו על העסק שלך" },
  { id: "operations", title: "התאמת סביבת העבודה" },
  { id: "start", title: "מתחילים לעבוד" },
] as const;

export type WizardStepId = (typeof WIZARD_STEPS)[number]["id"];

/** Compact Step-3 focus cards — maps onto needs/goals for plan recommendation. */
export const START_FOCUS_OPTIONS = [
  {
    id: "quotes",
    label: "הצעות מחיר",
    description: "להכין הצעות מחיר במהירות ובקלות",
    needs: ["quotes"],
    goals: ["faster_quotes"],
  },
  {
    id: "customers",
    label: "ניהול לקוחות",
    description: "לרכז את כל הלקוחות במקום אחד",
    needs: ["customers", "crm"],
    goals: ["customers_one_place"],
  },
  {
    id: "projects",
    label: "פרויקטים והתקנות",
    description: "לעקוב אחר עבודות משלב התכנון ועד הסיום",
    needs: ["projects", "installations"],
    goals: ["track_installs"],
  },
  {
    id: "calendar",
    label: "יומן ותיאום עבודה",
    description: "לתכנן משימות, ביקורים וטכנאים",
    needs: ["calendar", "dispatch"],
    goals: ["schedule", "manage_techs"],
  },
  {
    id: "service",
    label: "שירות ותחזוקה",
    description: "לטפל בקריאות שירות ולעקוב אחר תחזוקה",
    needs: ["service_calls", "maintenance_contracts"],
    goals: ["service_calls"],
  },
  {
    id: "inventory",
    label: "ציוד ומלאי",
    description: "לשלוט במוצרים, מחסן וציוד טכנאים",
    needs: ["inventory", "warehouse", "tech_equipment"],
    goals: ["inventory_control"],
  },
] as const;

export type StartFocusId = (typeof START_FOCUS_OPTIONS)[number]["id"];

export function focusIdsToNeedsGoals(focusIds: string[]): { needs: string[]; goals: string[] } {
  const needs = new Set<string>();
  const goals = new Set<string>();
  for (const id of focusIds) {
    const opt = START_FOCUS_OPTIONS.find((o) => o.id === id);
    if (!opt) continue;
    for (const n of opt.needs) needs.add(n);
    for (const g of opt.goals) goals.add(g);
  }
  return { needs: [...needs], goals: [...goals] };
}

/** Legacy step ids from earlier wizards — map onto the 3-step funnel. */
export function normalizeWizardStepId(raw: string | null | undefined): WizardStepId {
  if (raw === "specialties") return "operations";
  if (raw === "needs" || raw === "package" || raw === "catalog") return "start";
  if (WIZARD_STEPS.some((s) => s.id === raw)) return raw as WizardStepId;
  return "identity";
}

export function emptyIdentity(): BusinessIdentityDraft {
  return {
    legalName: "",
    registrationType: "",
    registrationNumber: "",
    ownerName: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    website: "",
  };
}

export function emptyOperations(): OperationsDraft {
  return {
    whoUses: [],
    workflow: [],
    jobsPerMonth: "",
    workTypes: [],
    fieldTeams: "",
    specialtyOther: "",
  };
}

export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Israeli business id: digits only, 8–9 typical; keep permissive. */
export function isPlausibleBusinessId(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 0 || (digits.length >= 8 && digits.length <= 9);
}
