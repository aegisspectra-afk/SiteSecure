import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SmartBusinessOnboarding } from "../src/components/SmartBusinessOnboarding";
import {
  SPECIALTY_OPTIONS,
  START_FOCUS_OPTIONS,
  TEAM_SIZE_OPTIONS,
  WORKFLOW_OPTIONS,
  WIZARD_STEPS,
  focusIdsToNeedsGoals,
  normalizeWizardStepId,
} from "../src/lib/onboarding-business";
import { onboardingSteps } from "../src/components/auth/AuthStepRail";

describe("onboarding 3-step funnel", () => {
  it("collapses the wizard to identity → operations → start", () => {
    expect(WIZARD_STEPS.map((s) => s.id)).toEqual(["identity", "operations", "start"]);
    expect(WIZARD_STEPS[1]?.title).toBe("התאמת סביבת העבודה");
    expect(WIZARD_STEPS[2]?.title).toBe("מתחילים לעבוד");
    expect(normalizeWizardStepId("specialties")).toBe("operations");
    expect(normalizeWizardStepId("needs")).toBe("start");
    expect(normalizeWizardStepId("catalog")).toBe("start");
  });

  it("maps outer rail status to the active wizard step", () => {
    expect(onboardingSteps("identity").map((s) => s.status)).toEqual([
      "current",
      "upcoming",
      "upcoming",
    ]);
    expect(onboardingSteps("operations").map((s) => s.status)).toEqual([
      "done",
      "current",
      "upcoming",
    ]);
    expect(onboardingSteps("start").map((s) => s.status)).toEqual(["done", "done", "current"]);
  });

  it("exposes compact specialty/workflow/focus option sets", () => {
    expect(SPECIALTY_OPTIONS).toHaveLength(9);
    expect(TEAM_SIZE_OPTIONS).toHaveLength(5);
    expect(WORKFLOW_OPTIONS.some((o) => o.id === "whatsapp")).toBe(true);
    expect(START_FOCUS_OPTIONS).toHaveLength(6);
    expect(focusIdsToNeedsGoals(["quotes", "inventory"]).needs).toEqual(
      expect.arrayContaining(["quotes", "inventory"]),
    );
  });
});

describe("SmartBusinessOnboarding workspace-fit + start", () => {
  it("shows redesigned step 2 without survey questions", async () => {
    render(
      <SmartBusinessOnboarding
        email="owner@test.co.il"
        initialWorkspaceName="מגן מערכות"
        initialBusinessType="security_installer"
        onCreateWorkspace={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    expect(await screen.findByTestId("onboarding-workspace-fit")).toBeInTheDocument();
    expect(screen.getByText(/בוא נתאים את SITE SECURE/)).toBeInTheDocument();
    expect(screen.queryByText("מי ישתמש ב-SITE SECURE?")).not.toBeInTheDocument();
    expect(screen.queryByText("כמה עבודות בחודש בממוצע?")).not.toBeInTheDocument();
    expect(screen.queryByText("מה חשוב לך לנהל ב-SITE SECURE?")).not.toBeInTheDocument();
  });

  it("advances to start step with focus cards, max 3, skip, and catalog", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(
      <SmartBusinessOnboarding
        email="owner@test.co.il"
        initialWorkspaceName="מגן מערכות"
        initialBusinessType="security_installer"
        onCreateWorkspace={onCreate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await screen.findByTestId("onboarding-workspace-fit");
    fireEvent.click(screen.getByTestId("onboarding-team-size-1"));
    fireEvent.click(screen.getByTestId("onboarding-specialty-cctv"));
    fireEvent.click(screen.getByRole("button", { name: "המשך" }));

    expect(await screen.findByTestId("onboarding-start-working")).toBeInTheDocument();
    expect(screen.getByText("מה תרצה לשפר קודם?")).toBeInTheDocument();
    expect(screen.queryByText("מה חשוב לך לנהל ב-SITE SECURE?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("onboarding-focus-quotes"));
    fireEvent.click(screen.getByTestId("onboarding-focus-customers"));
    fireEvent.click(screen.getByTestId("onboarding-focus-projects"));
    fireEvent.click(screen.getByTestId("onboarding-focus-calendar"));
    // 4th selection blocked — still 3 selected
    expect(screen.getByText("3/3 נבחרו")).toBeInTheDocument();
    expect(screen.getByTestId("onboarding-focus-calendar")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByTestId("onboarding-catalog-without"));
    fireEvent.click(screen.getByRole("button", { name: "התחל לעבוד" }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogChoice: "without_catalog",
          startFocus: expect.arrayContaining(["quotes", "customers", "projects"]),
          teamSize: "1",
          specialties: ["cctv"],
        }),
      );
    });
  });

  it("allows skipping focus and still creating with catalog choice", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(
      <SmartBusinessOnboarding
        email="owner@test.co.il"
        initialWorkspaceName="מגן מערכות"
        initialBusinessType="security_company"
        initialTeamSize="2-3"
        onCreateWorkspace={onCreate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await screen.findByTestId("onboarding-workspace-fit");
    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await screen.findByTestId("onboarding-start-working");

    fireEvent.click(screen.getByTestId("onboarding-focus-skip"));
    fireEvent.click(screen.getByTestId("onboarding-catalog-with"));
    fireEvent.click(screen.getByRole("button", { name: "התחל לעבוד" }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogChoice: "with_catalog",
          startFocus: [],
        }),
      );
    });
  });

  it("persists workspace-fit + focus through save-later", async () => {
    const onSaveLater = vi.fn().mockResolvedValue(undefined);
    render(
      <SmartBusinessOnboarding
        email="owner@test.co.il"
        initialWorkspaceName="מגן מערכות"
        initialBusinessType="security_company"
        initialTeamSize="2-3"
        initialSpecialties={["cctv"]}
        onSaveLater={onSaveLater}
        onCreateWorkspace={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await screen.findByTestId("onboarding-workspace-fit");
    fireEvent.click(screen.getByTestId("onboarding-specialty-network"));
    fireEvent.click(screen.getByTestId("onboarding-workflow-sheets"));
    fireEvent.click(screen.getByRole("button", { name: "המשך" }));
    await screen.findByTestId("onboarding-start-working");
    fireEvent.click(screen.getByTestId("onboarding-focus-service"));
    fireEvent.click(screen.getByTestId("onboarding-save-later"));

    await waitFor(() => {
      expect(onSaveLater).toHaveBeenCalledWith(
        expect.objectContaining({
          teamSize: "2-3",
          specialties: expect.arrayContaining(["cctv", "network"]),
          startFocus: ["service"],
          answers: expect.objectContaining({
            operations: expect.objectContaining({
              workflow: expect.arrayContaining(["sheets"]),
            }),
          }),
        }),
      );
    });
  });
});
