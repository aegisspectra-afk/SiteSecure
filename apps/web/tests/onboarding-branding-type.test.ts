import { describe, expect, it } from "vitest";
import { toBrandingNumberType } from "../src/lib/onboarding-business";

const ALLOWED = new Set([
  "company_number",
  "authorized_dealer",
  "exempt_dealer",
  "association",
  "other",
]);

describe("toBrandingNumberType", () => {
  it("maps every registration type onto company_profile allowlist", () => {
    for (const type of ["exempt", "authorized", "ltd", "partnership", "other", ""] as const) {
      const mapped = toBrandingNumberType(type);
      expect(ALLOWED.has(mapped), `${type} -> ${mapped}`).toBe(true);
    }
  });

  it("does not emit legacy invalid values that caused settings 400", () => {
    expect(toBrandingNumberType("exempt")).toBe("exempt_dealer");
    expect(toBrandingNumberType("partnership")).toBe("other");
    expect(toBrandingNumberType("exempt")).not.toBe("id_or_dealer");
    expect(toBrandingNumberType("partnership")).not.toBe("partnership");
  });
});
