import { describe, expect, it } from "vitest";
import { afterAuthPath, onboardingEnterPath } from "../src/lib/auth-routes";
import { homeVariant } from "../src/lib/home";
import {
  CONSOLIDATED_ONBOARDING_STEPS,
  parseCatalogImportRows,
  paymentTermsReady,
} from "../src/lib/onboarding-solo";
import { needsPlatformSetup } from "../src/lib/platform-setup";
import { he } from "../src/i18n/he";

describe("Site Secure public onboarding routing", () => {
  it("sends users with a workspace into Site Secure, not platform-path", () => {
    expect(afterAuthPath(true)).toBe("/app");
    expect(afterAuthPath(false)).toBe("/onboarding");
  });

  it("does not gate owners into product setup after workspace create", () => {
    expect(needsPlatformSetup({ workspaceId: "ws-new", roleKey: "owner" })).toBe(false);
  });

  it("uses consolidated 3-step onboarding (About Business + Personalize + Start Working) without CSV/VAT gates", () => {
    expect(onboardingEnterPath()).toBe("/app");
    expect(onboardingEnterPath()).not.toBe("/platform");
    expect(CONSOLIDATED_ONBOARDING_STEPS.map((step) => step.id)).toEqual([
      "personalize",
      "start_working",
    ]);
    expect(he.onboardingSetupLead).toContain("שלושה צעדים");
    expect(parseCatalogImportRows("שם,מחיר\nמצלמה,120\n=CMD,1\n")).toEqual([
      { name: "מצלמה", sku: undefined, list_price: 120 },
    ]);
  });

  it("keeps technician home variant separate from owner ops", () => {
    expect(homeVariant("technician")).toBe("today");
    expect(homeVariant("owner")).toBe("ops");
  });

  it("retains paymentTermsReady utility validation for settings", () => {
    expect(paymentTermsReady(he.onboardingPaymentTermsTemplate)).toBe(false);
    expect(paymentTermsReady("   ")).toBe(false);
    expect(paymentTermsReady("שוטף + 30 [לבדוק]")).toBe(false);
    expect(paymentTermsReady("שוטף + 30")).toBe(true);
  });
});
