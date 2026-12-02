import { planLabel } from "@site-secure/authz";
import { Alert } from "@site-secure/ui";
import { Link, Navigate, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AuthFooter, AuthHydrateError, AuthLaunchScreen, AuthLayout, registerSteps } from "../components/auth";
import { RegisterForm } from "../components/RegisterForm";
import { he } from "../i18n/he";
import { markOnboardingFlowStarted, trackMarketingEvent } from "../lib/marketing-analytics";
import { authErrorMessage } from "../lib/auth-errors";
import { signupVerifyRedirectUrl } from "../lib/auth-redirect";
import { landingPathForSession, sanitizeNextPath } from "../lib/auth-routes";
import { peekPublicCctvDraft } from "../lib/public-cctv-draft";
import {
  isInviteNextPath,
  isSelfServePlanKey,
  normalizeExtraSeats,
  normalizePlanIntentKey,
  resolveSignupIntent,
  saveSignupIntent,
  signupIntentSearchParams,
} from "../lib/signup-intent";
import { useSession } from "../lib/session";
import { supabase } from "../lib/supabase";

type AuthNextSearch = { next?: string; plan?: string; seats?: number };

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): AuthNextSearch => {
    const next = typeof search.next === "string" ? search.next : undefined;
    const plan = normalizePlanIntentKey(search.plan) ?? undefined;
    const seats = plan ? normalizeExtraSeats(plan, search.seats) : 0;
    return {
      ...(next ? { next } : {}),
      ...(plan ? { plan } : {}),
      ...(seats > 0 ? { seats } : {}),
    };
  },
  component: RegisterPage,
});

const registerShell = {
  title: he.registerTitle,
  kicker: he.authCreateAccount,
  heading: he.registerTitle,
  description: he.registerLead,
} as const;

function RegisterPage() {
  const { loading, user, session, api, error, refresh, signOut } = useSession();
  const navigate = useNavigate();
  const { next: nextRaw, plan: queryPlan, seats: querySeats } = Route.useSearch();
  const next = sanitizeNextPath(nextRaw);
  const isInviteFlow = isInviteNextPath(next);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [launching, setLaunching] = useState(false);

  const isEnterpriseQuery = !isInviteFlow && queryPlan === "enterprise";
  const effectiveIntent = useMemo(() => {
    if (isEnterpriseQuery || isInviteFlow) return null;
    return resolveSignupIntent({
      queryPlan,
      querySeats,
      sourcePath: "/register",
      allowEnterprise: false,
      ignoreStored: isInviteFlow,
    });
  }, [isEnterpriseQuery, isInviteFlow, queryPlan, querySeats]);

  useEffect(() => {
    if (isEnterpriseQuery) {
      saveSignupIntent({ plan_key: "enterprise", source_path: "/register" });
    }
  }, [isEnterpriseQuery]);

  const workspaceName = session?.memberships[0]?.workspace_name ?? null;
  const ready = Boolean(user && session && !loading);

  useEffect(() => {
    if (isEnterpriseQuery || !ready || formError || submitting) return;
    setLaunching(true);
    void (async () => {
      const dest = landingPathForSession(session!, next);
      await navigate({ to: dest });
    })();
  }, [formError, isEnterpriseQuery, navigate, next, ready, session, submitting]);

  if (isEnterpriseQuery) {
    return <Navigate to="/contact" search={{ topic: "enterprise" }} />;
  }

  if (loading || launching || (user && session)) {
    return (
      <AuthLaunchScreen
        phase={session?.has_workspace && !loading ? "workspace" : "session"}
        workspaceName={workspaceName}
      />
    );
  }

  if (error && user) {
    return (
      <AuthLayout {...registerShell} steps={registerSteps(1)}>
        <AuthHydrateError
          error={error}
          onRetry={() => void refresh()}
          onSignOut={() => void signOut()}
        />
      </AuthLayout>
    );
  }

  const preferredPlan =
    !isInviteFlow && effectiveIntent && isSelfServePlanKey(effectiveIntent.plan_key)
      ? effectiveIntent.plan_key
      : null;
  const preferredSeats = !isInviteFlow ? (effectiveIntent?.extra_seats ?? 0) : 0;
  const preservedSearch = signupIntentSearchParams({
    next,
    plan: preferredPlan,
    seats: preferredSeats,
  });

  return (
    <AuthLayout
      {...registerShell}
      steps={registerSteps(1)}
      footer={
        <AuthFooter
          prompt={he.registerHasAccount}
          action={
            <Link to="/login" search={preservedSearch} className="auth-link">
              {he.loginTitle}
            </Link>
          }
        />
      }
    >
      {preferredPlan && preferredPlan !== "free" ? (
        <div className="mb-6" data-testid="register-plan-note">
          <Alert tone="info" title={he.registerPlanKept(planLabel(preferredPlan))}>
            {preferredSeats > 0 ? `${he.registerPlanExtraSeats(preferredSeats)} ` : ""}
            {he.registerPlanKeptBody}
          </Alert>
        </div>
      ) : null}
      <RegisterForm
        loading={submitting}
        error={formError}
        onSubmit={async ({ fullName, email, password }) => {
          setSubmitting(true);
          setFormError(null);
          markOnboardingFlowStarted();
          trackMarketingEvent("signup_started", {
            plan_key: preferredPlan ?? "free",
            invite: isInviteFlow,
          });
          if (preferredPlan) {
            trackMarketingEvent("plan_selected", {
              plan_key: preferredPlan,
              extra_seats: preferredSeats,
              source: "register",
            });
          }
          const liveDraft = !isInviteFlow ? peekPublicCctvDraft() : null;
          if (!isInviteFlow && preferredPlan) {
            saveSignupIntent({
              plan_key: preferredPlan,
              extra_seats: preferredSeats,
              source_path: effectiveIntent?.source_path ?? "/register",
              cctv_draft: liveDraft ?? undefined,
            });
          }
          const metadata: Record<string, unknown> = { full_name: fullName };
          if (!isInviteFlow && preferredPlan) {
            metadata.intended_plan_key = preferredPlan;
            if (preferredSeats > 0) metadata.intended_extra_seats = preferredSeats;
          }
          if (liveDraft) {
            metadata.cctv_draft = liveDraft;
          }
          const { data, error: authError } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: metadata,
              emailRedirectTo: signupVerifyRedirectUrl(undefined, {
                next,
                plan: preferredPlan,
                seats: preferredSeats,
              }),
            },
          });
          if (authError) {
            setSubmitting(false);
            setFormError(authErrorMessage(authError.message));
            return;
          }
          trackMarketingEvent("signup_completed", {
            plan_key: preferredPlan ?? "free",
            needs_verification: !data.session,
          });
          if (!data.session) {
            setSubmitting(false);
            await navigate({
              to: "/verify-email",
              search: {
                email,
                ...preservedSearch,
              },
            });
            return;
          }
          setLaunching(true);
          try {
            try {
              await api.patchMe({ full_name: fullName, locale: "he" });
            } catch {
              // Soft: /onboarding collects full_name again. Never create a workspace here.
            }
            const hydrated = await refresh();
            const dest = landingPathForSession(hydrated ?? null, next);
            await navigate({ to: dest });
          } catch (err) {
            setLaunching(false);
            setFormError(err instanceof Error ? authErrorMessage(err.message) : he.sessionError);
          } finally {
            setSubmitting(false);
          }
        }}
      />
    </AuthLayout>
  );
}
