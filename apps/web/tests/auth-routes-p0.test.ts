import { describe, expect, it } from "vitest";
import { isIncompleteOwnerWorkspace, landingPathForSession } from "../src/lib/auth-routes";

const SS = ["core", "crm", "quotes", "projects", "service"];

describe("P0 Group D: centralized auth routing", () => {
  it("prioritizes valid invitation deep link before workspace/onboarding checks", () => {
    const invite = "/invite/abcdefghijklmnopqrstuv";
    expect(
      landingPathForSession({ has_workspace: false, memberships: [] }, invite),
    ).toBe(invite);
    expect(
      landingPathForSession(
        {
          has_workspace: true,
          memberships: [{ features: SS, role_key: "owner", onboarding_completed: false }],
        },
        invite,
      ),
    ).toBe(invite);
    expect(
      landingPathForSession(
        { has_workspace: true, memberships: [{ features: SS, role_key: "owner", onboarding_completed: true }] },
        "https://evil.example/steal",
      ),
    ).toBe("/app");
  });

  it("routes users with no workspace to /onboarding", () => {
    expect(landingPathForSession(null)).toBe("/onboarding");
    expect(landingPathForSession({ has_workspace: false, memberships: [] })).toBe("/onboarding");
  });

  it("resumes /onboarding for owner with incomplete workspace, never creating a duplicate", () => {
    const incompleteSession = {
      has_workspace: true,
      memberships: [{ features: SS, role_key: "owner", onboarding_completed: false }],
    };
    expect(isIncompleteOwnerWorkspace(incompleteSession.memberships[0])).toBe(true);
    expect(landingPathForSession(incompleteSession)).toBe("/onboarding");
  });

  it("never traps invited non-owners in owner onboarding even if onboarding_completed is false", () => {
    expect(
      landingPathForSession({
        has_workspace: true,
        memberships: [{ features: SS, role_key: "technician", onboarding_completed: false }],
      }),
    ).toBe("/app/today");
    expect(
      landingPathForSession({
        has_workspace: true,
        memberships: [{ features: SS, role_key: "sales", onboarding_completed: false }],
      }),
    ).toBe("/app");
  });

  it("routes completed / legacy existing users straight into app or platform", () => {
    expect(
      landingPathForSession({
        has_workspace: true,
        memberships: [{ features: SS, role_key: "owner", onboarding_completed: true }],
      }),
    ).toBe("/app");
    // Legacy mock without onboarding_completed defaults to completed (never locks out legacy users)
    expect(
      landingPathForSession({
        has_workspace: true,
        memberships: [{ features: SS, role_key: "owner" }],
      }),
    ).toBe("/app");
    expect(
      landingPathForSession({
        has_workspace: true,
        is_platform_admin: true,
        memberships: [{ features: SS, role_key: "owner", onboarding_completed: false }],
      }),
    ).toBe("/platform");
    expect(
      landingPathForSession({
        has_workspace: true,
        memberships: [
          { features: SS, role_key: "owner", onboarding_completed: true },
          { features: SS, role_key: "owner", onboarding_completed: false },
        ],
      }),
    ).toBe("/platform");
  });
});
