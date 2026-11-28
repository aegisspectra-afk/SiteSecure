import { afterEach, describe, expect, it, vi } from "vitest";
import {
  markOnboardingFlowStarted,
  trackActivationMilestone,
  trackMarketingEvent,
} from "../src/lib/marketing-analytics";

describe("privacy-safe activation & conversion analytics (P3)", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("strips PII keys even if passed accidentally", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    vi.stubEnv("VITE_GA_MEASUREMENT_ID", "G-TEST12345");

    trackMarketingEvent("signup_started", {
      plan_key: "pro",
      email: "user@example.com",
      phone: "0501234567",
      full_name: "אבי לוי",
      customer_name: "חברת דוגמה",
    });

    expect(gtag).toHaveBeenCalledWith("event", "signup_started", {
      plan_key: "pro",
    });
  });

  it("records workspace milestones once and computes TTFV on first meaningful action", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    vi.stubEnv("VITE_GA_MEASUREMENT_ID", "G-TEST12345");

    markOnboardingFlowStarted();
    trackActivationMilestone("ws-1", "first_customer_created", { source: "customers" });
    trackActivationMilestone("ws-1", "first_customer_created", { source: "customers" });
    trackActivationMilestone("ws-1", "first_quote_created", { source: "quote_builder" });

    const events = gtag.mock.calls.map((c) => c[1]);
    expect(events).toEqual([
      "first_customer_created",
      "first_meaningful_action",
      "first_quote_created",
    ]);
  });
});
