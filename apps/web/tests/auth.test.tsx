import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { AuthLayout } from "../src/components/AuthLayout";
import { LoginForm } from "../src/components/LoginForm";
import { RegisterForm } from "../src/components/RegisterForm";
import { VerifyEmailPanel } from "../src/components/VerifyEmailPanel";
import { he } from "../src/i18n/he";
import { authErrorMessage, unitLoginErrorMessage } from "../src/lib/auth-errors";
import { resetPasswordRedirectUrl, signupVerifyRedirectUrl, hasAuthCallback } from "../src/lib/auth-redirect";
import { afterAuthPath, guestEntryPath } from "../src/lib/auth-routes";
import { scorePassword } from "../src/lib/password-strength";
import { isSpaApiUrl, requireProductionApiUrl } from "../src/lib/public-api-url";
import { authTokenStorage, getRememberDevice, setRememberDevice } from "../src/lib/remember-device";
import { API_UNAVAILABLE_HE, createApiClient, parseApiResponse } from "@site-secure/api-client";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    params,
    hash,
  }: {
    to: string;
    children: ReactNode;
    className?: string;
    params?: Record<string, string>;
    hash?: string;
  }) => {
    let href = to;
    if (params) {
      for (const [key, value] of Object.entries(params)) href = href.replace(`$${key}`, value);
    }
    if (hash) href = `${href}#${hash}`;
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  },
  Navigate: ({ to, params }: { to: string; params?: Record<string, string> }) => {
    let href = to;
    if (params) {
      for (const [key, value] of Object.entries(params)) href = href.replace(`$${key}`, value);
    }
    return <span data-testid="navigate">{href}</span>;
  },
}));

describe("auth routing", () => {
  it("sends guests to login, never register", () => {
    expect(guestEntryPath()).toBe("/login");
    expect(guestEntryPath()).not.toBe("/register");
  });

  it("sends authenticated users into Site Secure or onboarding", () => {
    expect(afterAuthPath(true)).toBe("/app");
    expect(afterAuthPath(false)).toBe("/onboarding");
  });
});

describe("auth email redirects", () => {
  it("follows the current origin and never hardcodes localhost or a Vercel alias", () => {
    const production = "https://site-secure-umber.vercel.app";
    const local = "http://localhost:5173";
    expect(signupVerifyRedirectUrl(production)).toBe(`${production}/login`);
    expect(resetPasswordRedirectUrl(production)).toBe(`${production}/reset-password`);
    expect(signupVerifyRedirectUrl(local)).toBe(`${local}/login`);
    expect(resetPasswordRedirectUrl(local)).toBe(`${local}/reset-password`);
    expect(signupVerifyRedirectUrl(production)).not.toContain("localhost");
    expect(resetPasswordRedirectUrl(production)).not.toContain("localhost");
    expect(signupVerifyRedirectUrl()).toBe(`${window.location.origin}/login`);
    expect(resetPasswordRedirectUrl()).toBe(`${window.location.origin}/reset-password`);
  });

  it("detects the email confirmation callback so Site URL / does not stay on the marketing page", () => {
    expect(hasAuthCallback("?code=abc", "")).toBe(true);
    expect(hasAuthCallback("", "#access_token=tok&type=signup")).toBe(true);
    expect(hasAuthCallback("", "")).toBe(false);
    expect(hasAuthCallback("?utm=1", "#hero")).toBe(false);
  });
});

describe("production API URL", () => {
  it("rejects localhost so Vercel never bakes in :8000", () => {
    expect(() => requireProductionApiUrl(undefined)).toThrow(/VITE_API_URL/);
    expect(requireProductionApiUrl(undefined, true)).toBe("");
    expect(() => requireProductionApiUrl("http://localhost:8000", true)).toThrow(/localhost/);
    expect(() => requireProductionApiUrl("http://127.0.0.1:8000", true)).toThrow(/localhost/);
    expect(requireProductionApiUrl("http://localhost:8000", false)).toBe("http://localhost:8000");
    expect(requireProductionApiUrl("https://api.example.com/")).toBe("https://api.example.com");
    expect(isSpaApiUrl("http://localhost:5173")).toBe(true);
    expect(isSpaApiUrl("http://localhost:8000")).toBe(false);
    expect(isSpaApiUrl("https://site-secure-umber.vercel.app", "https://site-secure-umber.vercel.app")).toBe(true);
  });
});

describe("parseApiResponse", () => {
  it("does not crash on empty 405 from a static host", async () => {
    const res = new Response("", { status: 405, statusText: "Method Not Allowed" });
    await expect(parseApiResponse(res)).rejects.toMatchObject({
      status: 405,
      code: "API_UNAVAILABLE",
      message: API_UNAVAILABLE_HE,
    });
  });

  it("maps FastAPI unmatched-route detail JSON to NOT_FOUND, not API_UNAVAILABLE", async () => {
    const res = new Response(JSON.stringify({ detail: "Not Found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
    await expect(parseApiResponse(res)).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      message: expect.stringMatching(/נתיב|לא נמצא/),
    });
  });

  it("does not call a relative /api URL when the API origin is missing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const client = createApiClient({ baseUrl: "", getAccessToken: async () => "token" });
    await expect(client.patchMe({ full_name: "Ilya Kerner" })).rejects.toMatchObject({
      status: 503,
      code: "API_UNAVAILABLE",
      message: API_UNAVAILABLE_HE,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("uses a same-origin /api path only when the Vite proxy is enabled", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const client = createApiClient({
      baseUrl: "",
      sameOriginProxy: true,
      getAccessToken: async () => "token",
    });
    await client.patchMe({ full_name: "Ilya Kerner" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "PATCH" }),
    );
    fetchSpy.mockRestore();
  });
});

describe("authErrorMessage", () => {
  it("maps known Supabase errors to Hebrew and hides raw English", () => {
    expect(authErrorMessage("Invalid login credentials")).toBe(he.loginFailed);
    expect(authErrorMessage("Email not confirmed")).toBe(he.emailNotConfirmed);
    expect(authErrorMessage("User already registered")).toBe(he.userExists);
    expect(authErrorMessage("some unknown english failure")).toBe(he.authGenericError);
    expect(authErrorMessage("דוא״ל או סיסמה שגויים")).toBe("דוא״ל או סיסמה שגויים");
  });

  it("turns network, rate-limit, link and policy failures into actionable Hebrew", () => {
    expect(authErrorMessage("Failed to fetch")).toBe(he.authNetworkError);
    expect(authErrorMessage("NetworkError when attempting to fetch resource.")).toBe(he.authNetworkError);
    expect(authErrorMessage("Request rate limit reached")).toBe(he.authTooManyAttempts);
    expect(authErrorMessage("For security purposes, you can only request this after 42 seconds.")).toBe(
      he.emailRateLimited,
    );
    expect(authErrorMessage("Email link is invalid or has expired")).toBe(he.resetInvalid);
    expect(authErrorMessage("Password is known to be weak and easy to guess")).toBe(he.authWeakPassword);
    expect(authErrorMessage("Signups not allowed for this instance")).toBe(he.authSignupDisabled);
    expect(authErrorMessage("User is banned until tomorrow")).toBe(he.accountInactive);
  });

  it("never shows raw English for unit-code login failures", () => {
    expect(unitLoginErrorMessage(new Error("Unauthorized"))).toBe(he.sspUnitLoginInvalid);
    expect(unitLoginErrorMessage(new Error("Failed to fetch"))).toBe(he.authNetworkError);
    expect(unitLoginErrorMessage(new Error("הקוד פג תוקף"))).toBe("הקוד פג תוקף");
    expect(unitLoginErrorMessage("boom")).toBe(he.sspUnitLoginInvalid);
  });
});

describe("LoginForm", () => {
  it("keeps one Hebrew primary and a quieter forgot-password link", () => {
    render(<LoginForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: he.loginPrimary })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: he.rememberMe })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: he.loginSecondaryForgot })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(screen.getByRole("button", { name: he.showPassword })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: he.loginSecondaryRegister })).not.toBeInTheDocument();
  });

  it("shows connecting label while submitting", () => {
    render(<LoginForm loading onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: he.authenticating })).toBeDisabled();
  });

  it("blocks submit with invalid email", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<LoginForm onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText(he.email), "not-an-email");
    await user.type(screen.getByLabelText(he.password), "secret");
    await user.click(screen.getByRole("button", { name: he.loginPrimary }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(he.invalidEmail);
    expect(screen.getByLabelText(he.email)).toHaveFocus();
  });

  it("keeps a single primary when unit-code login is available", async () => {
    const user = userEvent.setup();
    render(<LoginForm onSubmit={vi.fn()} onSubmitUnit={vi.fn()} />);
    expect(screen.getAllByRole("button", { name: he.loginPrimary })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: he.sspUnitLoginToggle }));
    expect(screen.getByLabelText(he.sspUnitCodeLabel)).toBeInTheDocument();
    expect(screen.queryByLabelText(he.email)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: he.sspUnitLoginSubmit })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: he.sspUnitLoginBack }));
    expect(screen.getByLabelText(he.email)).toBeInTheDocument();
  });

  it("preserves typed values while submitting", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<LoginForm onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText(he.email), "qa@sitesecure.test");
    rerender(<LoginForm loading onSubmit={vi.fn()} />);
    expect((screen.getByLabelText(he.email) as HTMLInputElement).value).toBe("qa@sitesecure.test");
    expect(screen.getByLabelText(he.email)).toBeDisabled();
  });
});

describe("RegisterForm", () => {
  it("primary action continues account creation", () => {
    render(<RegisterForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: he.registerPrimary })).toBeInTheDocument();
    expect(screen.getByText(he.passwordStrength)).toBeInTheDocument();
    expect(screen.getByText(he.passwordRuleLength)).toBeInTheDocument();
  });

  it("blocks short password and mismatched confirmation", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<RegisterForm onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText(he.fullName), "שם בדיקה");
    await user.type(screen.getByLabelText(he.email), "qa@sitesecure.test");
    await user.type(screen.getByLabelText(he.password), "short");
    await user.type(screen.getByLabelText(he.passwordConfirm), "short");
    await user.click(screen.getByRole("button", { name: he.registerPrimary }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").some((el) => el.textContent === he.passwordMin)).toBe(true);

    await user.clear(screen.getByLabelText(he.password));
    await user.clear(screen.getByLabelText(he.passwordConfirm));
    await user.type(screen.getByLabelText(he.password), "long-enough");
    await user.type(screen.getByLabelText(he.passwordConfirm), "does-not-match");
    expect(screen.getByText(he.passwordMismatch)).toBeInTheDocument();
    expect(screen.getByLabelText(he.passwordConfirm)).toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: he.registerPrimary }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(he.passwordMismatch)).toBeInTheDocument();
    expect(screen.getByLabelText(he.passwordConfirm)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(he.password)).not.toHaveAttribute("aria-invalid");
  });

  it("shows live match status when confirmation equals the password", async () => {
    const user = userEvent.setup();
    render(<RegisterForm onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText(he.password), "S197678a!");
    await user.type(screen.getByLabelText(he.passwordConfirm), "S197678a!");
    expect(screen.getByTestId("password-match-ok")).toHaveTextContent(he.passwordMatch);
    expect(screen.getByLabelText(he.passwordConfirm)).not.toHaveAttribute("aria-invalid");

    await user.type(screen.getByLabelText(he.passwordConfirm), "x");
    expect(screen.queryByTestId("password-match-ok")).not.toBeInTheDocument();
    expect(screen.getByText(he.passwordMismatch)).toBeInTheDocument();
  });

  it("names the password strength level as the user types", async () => {
    const user = userEvent.setup();
    render(<RegisterForm onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText(he.password), "short");
    expect(screen.getByText(he.passwordStrengthWeak)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(he.password));
    await user.type(screen.getByLabelText(he.password), "Longer-Pass1");
    expect(screen.getByText(he.passwordStrengthExcellent)).toBeInTheDocument();
  });
});

describe("register identity copy", () => {
  it("creates an account, not a workspace", () => {
    render(
      <AuthLayout
        kicker={he.authCreateAccount}
        title={he.registerTitle}
        heading={he.registerTitle}
        description={he.registerLead}
        steps={[
          { n: "01", label: he.stepAccount, status: "current" },
          { n: "02", label: he.stepBusiness, status: "upcoming" },
          { n: "03", label: he.stepReady, status: "upcoming" },
        ]}
      >
        <p>form</p>
      </AuthLayout>,
    );
    expect(screen.getByRole("heading", { name: he.registerTitle })).toBeInTheDocument();
    expect(screen.getByText(he.registerLead)).toBeInTheDocument();
    expect(screen.getByText(he.stepAccount)).toBeInTheDocument();
    expect(screen.getByText(he.stepBusiness)).toBeInTheDocument();
    expect(screen.queryByText(he.authStepOf(1, 3))).not.toBeInTheDocument();
    expect(screen.getByText(he.authCreateAccount)).toBeInTheDocument();
    expect(screen.queryByText(he.businessName)).not.toBeInTheDocument();
  });
});

describe("VerifyEmailPanel", () => {
  it("names the inbox and offers resend plus change-email", () => {
    const onResend = vi.fn();
    render(<VerifyEmailPanel email="ilya@example.com" onResend={onResend} />);
    expect(screen.getByText("ilya@example.com")).toBeInTheDocument();
    expect(screen.getByText(he.verifyNext)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: he.verifyResend })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: he.verifyChangeEmail })).toHaveAttribute("href", "/register");
  });
});

describe("AuthLayout", () => {
  it("is a quiet product entry that belongs to the same system as the app", () => {
    render(
      <AuthLayout
        kicker={he.authWelcomeBack}
        title={he.loginTitle}
        heading={he.loginLead}
        description={he.loginDescription}
      >
        <p>form</p>
      </AuthLayout>,
    );
    expect(screen.getByRole("complementary", { name: he.brand })).toBeInTheDocument();
    expect(screen.getAllByText(he.brand).length).toBeGreaterThan(0);
    expect(screen.getAllByText(he.authPlatformLabel).length).toBeGreaterThan(0);
    expect(screen.getByText(he.authHeadlineLine1)).toBeInTheDocument();
    expect(screen.getByText(he.authHeadlineLine2)).toBeInTheDocument();
    expect(screen.getByText(he.authHebrewSupport)).toBeInTheDocument();
    expect(screen.getByText(he.authWelcomeBack)).toBeInTheDocument();
    expect(screen.getByLabelText(he.authProductFlowAria)).toBeInTheDocument();
    expect(screen.getByText(he.authProductFlowLabel)).toBeInTheDocument();
    expect(screen.getByText("ליד")).toBeInTheDocument();
    expect(screen.getByText("שירות")).toBeInTheDocument();
    expect(screen.getByText(he.authFlowLead)).toBeInTheDocument();
    expect(screen.getByText(he.authFlowService)).toBeInTheDocument();
    expect(screen.getByLabelText(he.authTrustQuiet)).toBeInTheDocument();
    expect(screen.getByText(he.authTrustAccess)).toBeInTheDocument();
    expect(screen.getByText(he.authTrustRbacShort)).toBeInTheDocument();
    expect(screen.getByText(he.authTrustAuditShort)).toBeInTheDocument();
    expect(screen.queryByText(/142/)).not.toBeInTheDocument();
    expect(screen.queryByText(/DEMO DATA/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ACTIVE JOBS/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/EU-CENTRAL/i)).not.toBeInTheDocument();
    expect(screen.getByText(he.authFooterLegal)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/legal/privacy");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/legal/terms");
    expect(screen.getByRole("link", { name: "Security" })).toHaveAttribute("href", "/legal/security");
    expect(screen.getByRole("heading", { name: he.loginLead })).toBeInTheDocument();
    expect(screen.getByText(he.loginDescription)).toBeInTheDocument();
    expect(he.loginLead).toContain("SITE SECURE");
    expect(he.loginDescription).toMatch(/מערכות אבטחה ושירות/);
    expect(document.querySelector(".auth-root")).toHaveClass("auth-adaptive");
    const skip = screen.getByRole("link", { name: he.skipToForm });
    expect(skip).toHaveAttribute("href", "#auth-form");
    expect(skip).toHaveClass("skip-link");
    expect(screen.getAllByRole("link", { name: he.brand }).every((el) => el.getAttribute("href") === "/")).toBe(true);
    expect(screen.queryByText(/99\.9/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ROI/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /google/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /microsoft/i })).not.toBeInTheDocument();
  });

  it("always follows the theme; the forced-dark console shell is gone", () => {
    render(
      <AuthLayout title={he.loginTitle} heading={he.loginLead}>
        <p>form</p>
      </AuthLayout>,
    );
    const root = document.querySelector(".auth-root");
    expect(root).toHaveClass("auth-adaptive");
    expect(root).not.toHaveClass("auth-console");
    expect(root).not.toHaveClass("auth-shell");
    expect(root).not.toHaveClass("auth-premium");
    expect(screen.getByRole("complementary", { name: he.brand })).toHaveClass("dark");
  });
});

describe("password strength", () => {
  it("only treats length as the blocking bar, and scores complexity above that", () => {
    expect(scorePassword("")).toBe(0);
    expect(scorePassword("short")).toBe(0);
    expect(scorePassword("longenough")).toBe(1);
    expect(scorePassword("LongEnough1")).toBe(3);
    expect(scorePassword("LongEnoughPass1")).toBe(4);
  });
});

describe("remember device storage", () => {
  it("keeps existing local sessions readable and writes to session storage when opted out", () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    expect(getRememberDevice()).toBe(true);
    window.localStorage.setItem("sb-token", "existing");
    expect(authTokenStorage.getItem("sb-token")).toBe("existing");

    setRememberDevice(false);
    expect(getRememberDevice()).toBe(false);
    authTokenStorage.setItem("sb-token", "fresh");
    expect(window.sessionStorage.getItem("sb-token")).toBe("fresh");
    expect(window.localStorage.getItem("sb-token")).toBeNull();

    setRememberDevice(true);
    authTokenStorage.setItem("sb-token", "kept");
    expect(window.localStorage.getItem("sb-token")).toBe("kept");
    expect(window.sessionStorage.getItem("sb-token")).toBeNull();
  });
});
