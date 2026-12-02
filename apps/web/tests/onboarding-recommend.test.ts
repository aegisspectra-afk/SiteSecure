import { describe, expect, it } from "vitest";
import { emptyIdentity, emptyOperations, type SmartOnboardingAnswers } from "../src/lib/onboarding-business";
import { recommendPlan } from "../src/lib/onboarding-recommend";
import { buildOnboardingChecklist } from "../src/lib/onboarding-checklist";

function baseAnswers(over: Partial<SmartOnboardingAnswers> = {}): SmartOnboardingAnswers {
  return {
    workspaceName: "בדיקה",
    businessType: "security_installer",
    specialties: ["cctv"],
    identity: emptyIdentity(),
    teamSize: "1",
    operations: emptyOperations(),
    needs: ["quotes"],
    goals: ["faster_quotes"],
    catalogChoice: "without_catalog",
    selectedPlanKey: "",
    ...over,
  };
}

describe("smart onboarding package recommendation", () => {
  it("recommends Free for solo light usage", () => {
    const rec = recommendPlan(baseAnswers());
    expect(rec.planKey).toBe("free");
    expect(rec.reasonsHe.length).toBeGreaterThan(0);
    expect(rec.startsOnFreeNoticeHe).toContain("Free");
  });

  it("recommends Pro when multi-user office without field techs", () => {
    const rec = recommendPlan(
      baseAnswers({
        teamSize: "2-3",
        operations: { ...emptyOperations(), whoUses: ["office", "sales"] },
        needs: ["quotes", "crm"],
      }),
    );
    expect(rec.planKey).toBe("pro");
    expect(rec.fieldTechnicians).toBe(false);
  });

  it("recommends Business when field technicians / dispatch needed", () => {
    const rec = recommendPlan(
      baseAnswers({
        teamSize: "4-10",
        needs: ["dispatch", "installations", "service_calls"],
        operations: {
          ...emptyOperations(),
          whoUses: ["technicians"],
          fieldTeams: "2-3",
        },
      }),
    );
    expect(rec.planKey).toBe("business");
    expect(rec.fieldTechnicians).toBe(true);
  });

  it("recommends Enterprise for 25+ or AI need", () => {
    expect(recommendPlan(baseAnswers({ teamSize: "25+" })).planKey).toBe("enterprise");
    expect(recommendPlan(baseAnswers({ needs: ["ai"] })).planKey).toBe("enterprise");
  });
});

describe("onboarding checklist", () => {
  it("hides invite items for solo", () => {
    const items = buildOnboardingChecklist({
      hasUser: true,
      hasWorkspace: true,
      onboardingCompleted: false,
      hasLogo: false,
      hasCatalogProducts: false,
      hasQuoteDefaults: false,
      hasCustomer: false,
      hasQuote: false,
      teamSize: "1",
    });
    expect(items.some((i) => i.id === "invite")).toBe(false);
  });

  it("includes invite for team businesses", () => {
    const items = buildOnboardingChecklist({
      hasUser: true,
      hasWorkspace: true,
      onboardingCompleted: true,
      hasLogo: true,
      hasCatalogProducts: true,
      hasQuoteDefaults: true,
      hasCustomer: true,
      hasQuote: false,
      teamSize: "4-10",
      memberCount: 1,
      intendedPlanKey: "business",
    });
    expect(items.some((i) => i.id === "invite")).toBe(true);
    expect(items.some((i) => i.id === "roles")).toBe(true);
  });
});
