import { describe, expect, it } from "vitest";
import { he } from "../src/i18n/he";

describe("customer quote experience copy", () => {
  it("has portal success and sign strings", () => {
    expect(he.cqxApproveCta).toContain("אישור וחתימה על הצעת המחיר");
    expect(he.cqxConfirmSign).toContain("אישור וחתימה על הצעת המחיר");
    expect(he.cqxSuccessTitle).toContain("אושרה");
    expect(he.cqxSuccessBody("Q-00012")).toContain("Q-00012");
    expect(he.cqxTermsAccept).toContain("קראתי את הצעת המחיר");
    expect(he.cqxTermsAcceptVersion).toBe("cqx_terms_v1");
    expect(he.cqxLockedHint).toContain("ננעלה");
    expect(he.cqxPortalOfferTitle).toContain("אזור אישי");
    expect(he.cqxRequestChanges).toContain("שינויים");
  });
});
