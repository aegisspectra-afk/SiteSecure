import { describe, expect, it } from "vitest";
import { ApiClientError } from "@site-secure/api-client";
import { BILLING_ROUTE, planQuotaMessage, planQuotaNotice } from "../src/lib/plan-quota";
import { hasForbiddenPaymentClaim } from "../src/lib/billing-honesty";

describe("planQuotaMessage", () => {
  it("maps customers resource", () => {
    const err = new ApiClientError(403, "PLAN_LIMIT_REACHED", "x", { resource: "customers" });
    const notice = planQuotaNotice(err, "free");
    expect(notice?.message).toContain("לקוחות");
    expect(notice?.requiredPlanKey).toBe("pro");
    expect(notice?.message).not.toMatch(/שדרגו|Stripe|checkout|שלמו עכשיו/i);
  });

  it("maps storage resource", () => {
    const err = new ApiClientError(403, "PLAN_LIMIT_REACHED", "x", { resource: "storage" });
    const msg = planQuotaMessage(err);
    expect(msg).toContain("אחסון");
  });

  it("names field seats from plan-limit details without a checkout claim", () => {
    const err = new ApiClientError(409, "PLAN_LIMIT_REACHED", "הגעתם למגבלת התוכנית הנוכחית", {
      resource: "seats_field",
      limit_key: "seats_field",
      current: 3,
      limit: 3,
    });
    const msg = planQuotaMessage(err);
    expect(msg).toContain("בשטח");
    expect(msg).toContain("(3/3)");
    expect(msg).not.toMatch(/שדרגו|Stripe|checkout|שלמו עכשיו/i);
  });

  it("maps capability restrictions dynamically from catalog with billing CTA", () => {
    const altErr = new ApiClientError(409, "PLAN_LIMIT_REACHED", "שדרג", {
      resource: "capability",
      capability: "quotes.alternatives",
      plan_key: "free",
    });
    const altNotice = planQuotaNotice(altErr);
    expect(altNotice?.requiredPlanKey).toBe("pro");
    expect(altNotice?.message).toContain("Pro");
    expect(altNotice?.message).toContain("חלופות לוועד בית");
    expect(altNotice?.ctaHref).toBe(BILLING_ROUTE);
    expect(hasForbiddenPaymentClaim(altNotice?.message ?? "")).toBe(false);

    const techErr = new ApiClientError(409, "PLAN_LIMIT_REACHED", "שדרג", {
      resource: "capability",
      capability_key: "field.technicians",
      plan_key: "pro",
    });
    const techNotice = planQuotaNotice(techErr);
    expect(techNotice?.requiredPlanKey).toBe("business");
    expect(techNotice?.message).toContain("Business");
    expect(techNotice?.message).toContain("טכנאים בשטח");
    expect(techNotice?.ctaHref).toBe(BILLING_ROUTE);
    expect(hasForbiddenPaymentClaim(techNotice?.message ?? "")).toBe(false);
  });

  it("ignores an unrelated HTTP 409", () => {
    expect(planQuotaMessage(new Error("nope"))).toBeNull();
    expect(planQuotaMessage(new ApiClientError(400, "VALIDATION_ERROR", "x"))).toBeNull();
    const conflict = new ApiClientError(
      409,
      "SSP_ACCOUNT_CONFLICT",
      "לא ניתן ליצור משתמש עם פרטי ההתחברות האלה — ייתכן שהחשבון כבר קיים",
    );
    expect(planQuotaMessage(conflict)).toBeNull();
  });
});
