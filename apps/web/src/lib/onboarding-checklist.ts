import type { TeamSizeId } from "./onboarding-business";

export type ChecklistItem = {
  id: string;
  labelHe: string;
  done: boolean;
  href?: string;
};

export type ChecklistContext = {
  hasUser: boolean;
  hasWorkspace: boolean;
  onboardingCompleted: boolean;
  hasLogo: boolean;
  hasCatalogProducts: boolean;
  hasQuoteDefaults: boolean;
  hasCustomer: boolean;
  hasQuote: boolean;
  teamSize?: TeamSizeId | string | null;
  intendedPlanKey?: string | null;
  memberCount?: number;
};

/**
 * Dynamic post-onboarding checklist from real system state.
 * Solo businesses do not get invite/team items.
 */
export function buildOnboardingChecklist(ctx: ChecklistContext): ChecklistItem[] {
  const solo = !ctx.teamSize || ctx.teamSize === "1";
  const items: ChecklistItem[] = [
    { id: "user", labelHe: "יצירת משתמש", done: ctx.hasUser },
    { id: "business", labelHe: "הגדרת העסק", done: ctx.hasWorkspace },
    { id: "workspace_fit", labelHe: "התאמת סביבת העבודה", done: ctx.onboardingCompleted },
    {
      id: "logo",
      labelHe: "העלאת לוגו",
      done: ctx.hasLogo,
      href: "/app/settings/company",
    },
    {
      id: "catalog",
      labelHe: "הגדרת קטלוג",
      done: ctx.hasCatalogProducts,
      href: "/app/settings/products",
    },
    {
      id: "quote_terms",
      labelHe: "הגדרת תנאים להצעות מחיר",
      done: ctx.hasQuoteDefaults,
      href: "/app/settings/quotes",
    },
    {
      id: "first_customer",
      labelHe: "יצירת לקוח ראשון",
      done: ctx.hasCustomer,
      href: "/app/customers",
    },
    {
      id: "first_quote",
      labelHe: "יצירת הצעת מחיר ראשונה",
      done: ctx.hasQuote,
      href: "/app/quotes",
    },
  ];

  if (!solo) {
    items.push({
      id: "invite",
      labelHe: "הזמנת עובדים",
      done: (ctx.memberCount ?? 1) > 1,
      href: "/app/settings/team",
    });
    if (
      ctx.intendedPlanKey === "business" ||
      ctx.intendedPlanKey === "enterprise" ||
      ctx.teamSize === "4-10" ||
      ctx.teamSize === "11-25" ||
      ctx.teamSize === "25+"
    ) {
      items.push({
        id: "roles",
        labelHe: "הגדרת תפקידים והרשאות",
        done: false,
        href: "/app/settings/roles",
      });
    }
  }

  return items;
}
