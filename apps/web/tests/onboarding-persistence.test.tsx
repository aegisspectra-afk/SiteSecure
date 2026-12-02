import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ApiClient } from "@site-secure/api-client";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { OnboardingForm } from "../src/components/OnboardingForm";
import { OnboardingSoloSetup } from "../src/components/OnboardingSoloSetup";
import { he } from "../src/i18n/he";
import {
  CONSOLIDATED_ONBOARDING_STEPS,
  nextSoloOnboardingStep,
  previousSoloOnboardingStep,
  resolveInitialSoloOnboardingStep,
  toWireSkippedSteps,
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

  it("maps consolidated skip ids onto the API allowlist", () => {
    expect(toWireSkippedSteps(["personalize", "first_quote"])).toEqual(["catalog", "first_quote"]);
    expect(toWireSkippedSteps(["personalize"])).toEqual(["catalog"]);
    expect(toWireSkippedSteps([])).toEqual([]);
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

    fireEvent.click(screen.getByTestId("onboarding-catalog-without"));
    fireEvent.click(screen.getByRole("button", { name: he.profileContinue }));
    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        name: "לוי מערכות מיגון",
        businessType: "security_installer",
        specialties: ["cctv"],
        teamSize: "2-5",
        catalogChoice: "without_catalog",
      });
    });
  });

  it("requires an equal catalog choice and persists with_catalog", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onSaveLater = vi.fn().mockResolvedValue(undefined);

    render(
      <OnboardingForm
        email="owner@test.co.il"
        profileDone
        initialWorkspaceName="מגן מערכות"
        initialBusinessType="security_company"
        initialCatalogChoice=""
        onSaveLater={onSaveLater}
        onSaveProfile={vi.fn()}
        onCreateWorkspace={onCreate}
        onEnter={vi.fn()}
      />,
    );

    expect(screen.getByTestId("onboarding-catalog-with")).toBeInTheDocument();
    expect(screen.getByTestId("onboarding-catalog-without")).toBeInTheDocument();
    expect(screen.getByText(he.onboardingCatalogChoiceLaterNote)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: he.profileContinue }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByText(he.onboardingCatalogChoiceRequired)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("onboarding-catalog-with"));
    fireEvent.click(screen.getByTestId("onboarding-save-later"));
    await waitFor(() => {
      expect(onSaveLater).toHaveBeenCalledWith(
        expect.objectContaining({ catalogChoice: "with_catalog" }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: he.profileContinue }));
    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        name: "מגן מערכות",
        businessType: "security_company",
        catalogChoice: "with_catalog",
      });
    });
  });
});

describe("P1 Onboarding: OnboardingSoloSetup personalize → start_working", () => {
  it("advances to start_working on שמור והמשך and keeps simple color labels", async () => {
    const api = mockOnboardingApi();
    const onProgressPersisted = vi.fn();
    const onStepChange = vi.fn();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onStepChange={onStepChange}
        onProgressPersisted={onProgressPersisted}
        onComplete={vi.fn()}
      />,
    );

    expect(screen.getByText("כחול")).toBeInTheDocument();
    expect(screen.getByText("אפור")).toBeInTheDocument();
    expect(screen.getByText("ירוק")).toBeInTheDocument();
    expect(screen.getByText("כתום")).toBeInTheDocument();
    expect(screen.getByText("אדום")).toBeInTheDocument();
    expect(screen.getByText("סגול")).toBeInTheDocument();
    expect(screen.queryByText("צפחה")).not.toBeInTheDocument();
    expect(screen.queryByTestId("onboarding-setup-save-later")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("onboarding-personalize-continue"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    });
    expect(api.patchWorkspaceOnboarding).toHaveBeenCalledWith(
      "ws-1",
      expect.objectContaining({
        step: "first_customer",
        preferences: expect.objectContaining({ ui_step: "start_working" }),
      }),
    );
    expect(onStepChange).toHaveBeenCalledWith("start_working");
    expect(onProgressPersisted).toHaveBeenCalled();
  });

  it("keeps the user on personalize and shows an error when persistence fails", async () => {
    const api = mockOnboardingApi({
      patchWorkspaceOnboarding: vi.fn().mockRejectedValue(new Error("workspace offline")),
      patchOnboardingDraft: vi.fn().mockRejectedValue(new Error("draft offline")),
    });

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("onboarding-personalize-continue"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/offline/);
    });
    expect(screen.queryByTestId("onboarding-step-start_working")).not.toBeInTheDocument();
    expect(screen.getByTestId("onboarding-personalize-continue")).toBeInTheDocument();
  });

  it("allows retry after a failed save", async () => {
    const patchWorkspaceOnboarding = vi
      .fn()
      .mockRejectedValueOnce(new Error("workspace offline"))
      .mockResolvedValue({
        id: "ws-1",
        name: "מגן אבטחה",
        status: "active",
        onboarding_completed: false,
        onboarding_metadata: {},
      });
    const patchOnboardingDraft = vi
      .fn()
      .mockRejectedValueOnce(new Error("draft offline"))
      .mockResolvedValue({ onboarding_draft: {} });
    const api = mockOnboardingApi({ patchWorkspaceOnboarding, patchOnboardingDraft });

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("onboarding-personalize-continue"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("onboarding-personalize-continue"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    });
    expect(patchWorkspaceOnboarding).toHaveBeenCalledTimes(2);
  });

  it("skips personalize with defaults and wires skipped_steps for the API", async () => {
    const api = mockOnboardingApi();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("onboarding-personalize-skip"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    });
    expect(api.patchWorkspaceOnboarding).toHaveBeenCalledWith(
      "ws-1",
      expect.objectContaining({
        step: "first_customer",
        skipped_steps: ["catalog"],
        preferences: expect.objectContaining({ ui_step: "start_working" }),
      }),
    );
  });

  it("goes back to workspace from personalize without losing selected preferences", async () => {
    const api = mockOnboardingApi();
    const onBackToWorkspace = vi.fn();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{ step: "business_vat" }}
        onBackToWorkspace={onBackToWorkspace}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText("ירוק"));
    fireEvent.click(screen.getByTestId("onboarding-setup-back"));
    expect(onBackToWorkspace).toHaveBeenCalledTimes(1);
  });

  it("completes onboarding from start_working with wire-safe skipped steps", async () => {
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
          skipped_steps: ["catalog", "first_quote"],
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

  it("resumes start_working from persisted preferences after remount (refresh)", () => {
    const api = mockOnboardingApi();
    const { unmount } = render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{
          step: "first_customer",
          preferences: { ui_step: "start_working", accent_color: "#047857" },
        }}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    unmount();

    render(
      <OnboardingSoloSetup
        api={api}
        workspaceId="ws-1"
        workspaceName="מגן אבטחה"
        initialMetadata={{
          step: "first_customer",
          preferences: { ui_step: "start_working", accent_color: "#047857" },
        }}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
    expect(screen.queryByTestId("onboarding-personalize-continue")).not.toBeInTheDocument();
  });
});

describe("Parent step rail updates must not bounce back to personalize", () => {
  it("keeps start_working after parent re-renders with the next rail step", async () => {
    const api = mockOnboardingApi();

    function Harness() {
      const [setupStep, setSetupStep] = useState<"personalize" | "start_working">("personalize");
      return (
        <div>
          <p data-testid="parent-setup-step">{setupStep}</p>
          {/*
            Stable slot mirrors fixed AuthLayout (no remount on rail step change).
          */}
          <div key="stable-onboarding-slot">
            <OnboardingSoloSetup
              api={api}
              workspaceId="ws-1"
              workspaceName="מגן אבטחה"
              initialMetadata={{ step: "business_vat" }}
              onStepChange={setSetupStep}
              onComplete={vi.fn()}
            />
          </div>
        </div>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByTestId("onboarding-personalize-continue"));
    await waitFor(() => {
      expect(screen.getByTestId("onboarding-step-start_working")).toBeInTheDocument();
      expect(screen.getByTestId("parent-setup-step")).toHaveTextContent("start_working");
    });
    expect(screen.queryByTestId("onboarding-personalize-continue")).not.toBeInTheDocument();
  });
});
