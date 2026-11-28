import { beforeEach, afterEach, describe, expect, it } from "vitest";
import {
  SIGNUP_INTENT_STORAGE_KEY,
  SIGNUP_INTENT_TTL_MS,
  clearSignupIntent,
  isInviteNextPath,
  isSelfServePlanKey,
  normalizeExtraSeats,
  normalizePlanIntentKey,
  readSignupIntent,
  resolveSignupIntent,
  saveSignupIntent,
  signupIntentSearchParams,
} from "../src/lib/signup-intent";
import { signupVerifyRedirectUrl } from "../src/lib/auth-redirect";

describe("P0 Group C: signup intent persistence", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("validates canonical plan keys and rejects invalid/tampered values", () => {
    expect(normalizePlanIntentKey("free")).toBe("free");
    expect(normalizePlanIntentKey("solo")).toBe("free");
    expect(normalizePlanIntentKey("PRO")).toBe("pro");
    expect(normalizePlanIntentKey("business")).toBe("business");
    expect(normalizePlanIntentKey("enterprise")).toBe("enterprise");
    expect(normalizePlanIntentKey("gold-vip")).toBeNull();
    expect(normalizePlanIntentKey("admin")).toBeNull();
    expect(normalizePlanIntentKey("")).toBeNull();
  });

  it("enforces extra_seats rules against catalog (Free/Enterprise = 0; Pro/Business allow)", () => {
    expect(normalizeExtraSeats("free", 5)).toBe(0);
    expect(normalizeExtraSeats("enterprise", 5)).toBe(0);
    expect(normalizeExtraSeats("pro", 3)).toBe(3);
    expect(normalizeExtraSeats("business", "4")).toBe(4);
    expect(normalizeExtraSeats("business", -2)).toBe(0);
    expect(normalizeExtraSeats("pro", 9999)).toBe(500);
  });

  it("persists Free, Pro, Business across refresh / new tab via localStorage with 24h TTL", () => {
    const t0 = Date.UTC(2026, 10, 26, 12, 0, 0);
    const saved = saveSignupIntent({
      plan_key: "pro",
      extra_seats: 2,
      source_path: "/pricing",
      now: t0,
    });
    expect(saved).toMatchObject({ plan_key: "pro", extra_seats: 2, source_path: "/pricing" });

    // Valid within 24h
    const within = readSignupIntent(t0 + SIGNUP_INTENT_TTL_MS - 1000);
    expect(within?.plan_key).toBe("pro");
    expect(within?.extra_seats).toBe(2);

    // Expired after 24h -> cleared and null
    expect(readSignupIntent(t0 + SIGNUP_INTENT_TTL_MS + 1000)).toBeNull();
    expect(localStorage.getItem(SIGNUP_INTENT_STORAGE_KEY)).toBeNull();
  });

  it("keeps Enterprise out of self-serve flow", () => {
    expect(isSelfServePlanKey("enterprise")).toBe(false);
    expect(isSelfServePlanKey("pro")).toBe(true);
    saveSignupIntent({ plan_key: "enterprise", source_path: "/pricing" });
    expect(resolveSignupIntent({ allowEnterprise: false })).toBeNull();
    expect(resolveSignupIntent({ queryPlan: "enterprise", allowEnterprise: false })).toBeNull();
    expect(resolveSignupIntent({ queryPlan: "enterprise", allowEnterprise: true })?.plan_key).toBe("enterprise");
  });

  it("falls back to Supabase user_metadata when localStorage is empty (cross-tab / cross-browser email verify)", () => {
    const resolved = resolveSignupIntent({
      userMetadata: { intended_plan_key: "business", intended_extra_seats: 3 },
      allowEnterprise: false,
    });
    expect(resolved).toMatchObject({ plan_key: "business", extra_seats: 3 });
    expect(readSignupIntent()?.plan_key).toBe("business");
  });

  it("preserves plan, seats, and next on verification redirect URL while remaining backward compatible", () => {
    expect(signupVerifyRedirectUrl("https://app.example.com")).toBe("https://app.example.com/login");
    expect(
      signupVerifyRedirectUrl("https://app.example.com", {
        next: "/invite/abcdefghijklmnopqrstuv",
        plan: "pro",
        seats: 2,
      }),
    ).toBe(
      "https://app.example.com/login?next=%2Finvite%2Fabcdefghijklmnopqrstuv&plan=pro&seats=2",
    );
  });

  it("handles missing or tampered search params safely without granting paid entitlements", () => {
    saveSignupIntent({ plan_key: "pro", extra_seats: 2 });
    // Tampering URL with invalid plan keeps valid stored intent instead of crashing or trusting junk
    const resolved = resolveSignupIntent({ queryPlan: "super_admin", allowEnterprise: false });
    expect(resolved?.plan_key).toBe("pro");
    expect(signupIntentSearchParams({ plan: "invalid", seats: 10 })).toEqual({});
    expect(isInviteNextPath("/invite/abcdefghijklmnop")).toBe(true);
    expect(isInviteNextPath("/app")).toBe(false);
    expect(resolveSignupIntent({ queryPlan: "pro", ignoreStored: true })).toBeNull();
    clearSignupIntent();
    expect(readSignupIntent()).toBeNull();
  });
});
