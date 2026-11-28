import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ApiClient } from "@site-secure/api-client";
import { describe, expect, it, vi } from "vitest";
import { OnboardingForm } from "../src/components/OnboardingForm";
import { OnboardingSoloSetup } from "../src/components/OnboardingSoloSetup";
import { he } from "../src/i18n/he";
import {
  CONSOLIDATED_ONBOARDING_STEPS,
  nextSoloOnboardingStep,
  previousSoloOnboardingStep,
  resolveInitialSoloOnboardingStep,
} from "../src/lib/onboarding-solo";

function mockOnboardingApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    patchWorkspace: vi.fn().mockResolvedValue({ id: "ws-1", name: "עסק בדיקה", status: "active" }),
    patchWorkspaceSettings: vi.fn().mockResolvedValue({}),
    patchWorkspaceOnboarding: vi.fn().mockResolvedValue({
      id: "ws-1",
      name: "עסק בדיקה",
      status: "active",
      onboarding_completed: false,
      onboarding_metadata: {},
    }),
    completeWorkspaceOnboarding: vi.fn().mockResolvedValue({
      id: "ws-1",
      name: "עסק בדיקה",
      status: "active",
      onboarding_completed: true,
      onboarding_completed_at: "2026-11-26T20:00:00Z",
    }),
    patchOnboardingDraft: vi.fn().mockResolvedValue({ onboarding_draft: {} }),
    createCatalogProduct: vi.fn().mockResolvedValue({ id: "prod-1" }),
    createCustomer: vi.fn().mockResolvedValue({ id: "cust-1", display_name: "ישראל כהן" }),
    createQuote: vi.fn().mockResolvedValue({ id: "quote-1" }),
    ...overrides,
  } as unknown as ApiClient;
}

describe("P1 Onboarding: consolidated 3-step helpers", () => {
  it("resolves server-saved & legacy steps into personalize vs start_working", () => {
    expect(CONSOLIDATED_ONBOARDING_STEPS.map((s) => s.id)).toEqual([
      "personalize",
      "start_working",
    ]);
    expect(resolveInitialSoloOnboardingStep(null, null)).toBe("personalize");
    expect(resolveInitialSoloOnboardingStep({ step: "catalog" }, { step: "payment_terms" })).toBe(
      "personalize",
    );
    expect(resolveInitialSoloOnboardingStep(null, { step: "first_customer" })).toBe(
      "start_working",
    );
    expect(
      resolveInitialSoloOnboardingStep(
        { preferences: { ui_step: "start_working" } },
        { step: "business_vat" },
      ),
    ).toBe("start_working");

    expect(previousSoloOnboardingStep("personalize")).toBeNull();
    expect(previousSoloOnboardingStep("start_working")).toBe("personalize");
    expect(nextSoloOnboardingStep("personalize")).toBe("start_working");
    expect(nextSoloOnboardingStep("start_working")).toBeNull();
  });
});

describe("P1 Onboarding: OnboardingForm step 1 persistence, back, and save-later", () => {
  it("hydrates server draft fields, supports Back to profile, and saves later", async () => {
    const onBack = vi.fn();
    const onSaveLater = vi.fn().mockResolvedValue(undefined);
    const onCreate = vi.fn().mockResolvedValue(undefined);

    render(
      <OnboardingForm
        email="owner@test.co.il"
        profileDone
        initialFullName="דני לוי"
        initialWorkspaceName="לוי מערכות מיגון"
        initialBusinessType="security_installer"
        initialSpecialties={["cctv"]}
        initialTeamSize="2-5"
        intendedPlanNotice="בחירת תוכנית שנשמרה: Pro (+2 מושבים)"
        onBackToProfile={onBack}
        onSaveLater={onSaveLater}
        onSaveProfile={vi.fn()}
        onCreateWorkspace={onCreate}
        onEnter={vi.fn()}
      />,
    );

    expect(screen.getByTestId("onboarding-intended-plan")).toHaveTextContent("Pro");
    expect((screen.getByLabelText(he.businessName) as HTMLInputElement).value).toBe("לוי מערכות מיגון");

    fireEvent.click(screen.getByTestId("onboarding-back-profile"));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("onboarding-save-later"));
    await waitFor(() => {
      expect(onSaveLater).toHaveBeenCalledWith({
        fullName: "דני לוי",
        name: "לוי מערכות מיגון",
        businessType: "security_installer",
        specialties: ["cctv"],
        teamSize: "2-5",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: he.profileContinue }));
    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        name: "לוי מערכות מיגון",
        businessType: "security_installer",
        specialties: ["cctv"],
        teamSize: "2-5",
      });
    });
  });
});

describe("P1 Onboarding: OnboardingSoloSetup personalize + start_working without blockers", () => {
  it("renders live preview & preferences without bracketed payment-terms blockers, supports Save Later and Back", async () => {
    const api = mockOnboardingApi();
    const onBackToWorkspace = vi.fn();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        initialDraft={{
          workspace_name: "מגן אבטחה",
          preferences: { work_focus: "quotes_first", accent_color: "#047857" },
        }}
        onBackToWorkspace={onBackToWorkspace}
        onComplete={vi.fn()}
      />,
    );

    // Bracketed payment-terms placeholder must never block onboarding
    expect(screen.queryByText(/\[השלימו כאן/)).not.toBeInTheDocument();
    expect(screen.getByText("מגן אבטחה")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("onboarding-setup-save-later"));
    await waitFor(() => {
      expect(api.patchWorkspaceOnboarding).toHaveBeenCalledWith(
        "ws-1",
        expect.objectContaining({
          step: "business_vat",
          preferences: expect.objectContaining({ work_focus: "quotes_first", accent_color: "#047857" }),
        }),
      );
      expect(api.patchOnboardingDraft).toHaveBeenCalled();
    });
    expect(screen.getByTestId("onboarding-setup-saved-later")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("onboarding-setup-back"));
    expect(onBackToWorkspace).toHaveBeenCalledTimes(1);
  });

  it("supports Skip personalize and completes onboarding cleanly into dashboard or first quote", async () => {
    const api = mockOnboardingApi();
    const onComplete = vi.fn();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onComplete={onComplete}
      />,
    );

    fireEvent.click(screen.getByTestId("onboarding-personalize-skip"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("onboarding-quote-skip-finish"));
    await waitFor(() => {
      expect(api.completeWorkspaceOnboarding).toHaveBeenCalledWith(
        "ws-1",
        expect.objectContaining({
          name: "מגן אבטחה",
          vat_percent: 18,
          timezone: "Asia/Jerusalem",
          skipped_steps: ["personalize", "first_quote"],
        }),
      );
      expect(onComplete).toHaveBeenCalledWith("/app");
    });
  });

  it("creates first quote from start_working and passes quote route to onComplete", async () => {
    const api = mockOnboardingApi();
    const onComplete = vi.fn();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "first_quote", first_customer_id: "cust-42" }}
        onComplete={onComplete}
      />,
    );

    fireEvent.click(screen.getByTestId("onboarding-first-quote"));
    await waitFor(() => {
      expect(api.createQuote).toHaveBeenCalledWith("ws-1", {
        customer_id: "cust-42",
        title: he.setupFirstQuote,
      });
      expect(api.completeWorkspaceOnboarding).toHaveBeenCalledWith(
        "ws-1",
        expect.objectContaining({ name: "מגן אבטחה" }),
      );
      expect(onComplete).toHaveBeenCalledWith("/app/quotes/quote-1");
    });
  });
});
