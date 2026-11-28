import { Alert } from "@site-secure/ui";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AuthFooter, AuthHydrateError, AuthLaunchScreen, AuthLayout } from "../components/auth";
import { LoginForm } from "../components/LoginForm";
import { he } from "../i18n/he";
import { authErrorMessage, unitLoginErrorMessage } from "../lib/auth-errors";
import { landingPathForSession, sanitizeNextPath } from "../lib/auth-routes";
import {
  isInviteNextPath,
  normalizeExtraSeats,
  normalizePlanIntentKey,
  resolveSignupIntent,
  signupIntentSearchParams,
} from "../lib/signup-intent";
import { useSession } from "../lib/session";
import { supabase } from "../lib/supabase";
import { clearUnitSession, hasUnitSession, saveUnitSession } from "../lib/unit-session";

type AuthNextSearch = { next?: string; msg?: string; plan?: string; seats?: number };

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): AuthNextSearch => {
    const next = typeof search.next === "string" ? search.next : undefined;
    const msg = typeof search.msg === "string" ? search.msg : undefined;
    const plan = normalizePlanIntentKey(search.plan) ?? undefined;
    const seats = plan ? normalizeExtraSeats(plan, search.seats) : 0;
    return {
      ...(next ? { next } : {}),
      ...(msg ? { msg } : {}),
      ...(plan ? { plan } : {}),
      ...(seats > 0 ? { seats } : {}),
    };
  },
  component: LoginPage,
});

function LoginPage() {
  const { loading, user, session, error, refresh, signOut, api } = useSession();
  const navigate = useNavigate();
  const { next: nextRaw, msg: authMsg, plan: queryPlan, seats: querySeats } = Route.useSearch();
  const next = sanitizeNextPath(nextRaw);
  const isInviteFlow = isInviteNextPath(next);
  const shell = {
    title: he.loginTitle,
    heading: he.loginLead,
    description: he.loginDescription,
    variant: "login" as const,
  };
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [launching, setLaunching] = useState(false);

  const intent = useMemo(
    () =>
      resolveSignupIntent({
        queryPlan,
        querySeats,
        userMetadata: (user?.user_metadata ?? null) as Record<string, unknown> | null,
        sourcePath: "/login",
        allowEnterprise: false,
        ignoreStored: isInviteFlow,
      }),
    [isInviteFlow, queryPlan, querySeats, user?.user_metadata],
  );

  const workspaceName = session?.memberships[0]?.workspace_name ?? null;
  const ready = Boolean(user && session && !loading);

  useEffect(() => {
    if (loading || user) return;
    if (hasUnitSession()) {
      void navigate({ to: "/unit" });
    }
  }, [loading, navigate, user]);

  useEffect(() => {
    if (!ready || formError || submitting) return;
    setLaunching(true);
    void (async () => {
      const dest = landingPathForSession(session!, next);
      await navigate({ to: dest });
    })();
  }, [formError, navigate, next, ready, session, submitting]);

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
      <AuthLayout {...shell}>
        <AuthHydrateError
          error={error}
          onRetry={() => void refresh()}
          onSignOut={() => void signOut()}
        />
      </AuthLayout>
    );
  }

  const registerSearch = signupIntentSearchParams({
    next,
    plan: isInviteFlow ? undefined : intent?.plan_key,
    seats: isInviteFlow ? undefined : intent?.extra_seats,
  });

  return (
    <AuthLayout
      {...shell}
      footer={
        <AuthFooter
          prompt={he.noAccount}
          action={
            <Link to="/register" search={registerSearch} className="auth-link">
              {he.loginSecondaryRegister}
            </Link>
          }
        />
      }
    >
      {authMsg ? (
        <div data-testid="login-auth-msg" className="mb-5">
          <Alert tone="info">{authMsg}</Alert>
        </div>
      ) : null}
      <LoginForm
        loading={submitting}
        error={formError}
        onSubmitUnit={async (code) => {
          setSubmitting(true);
          setFormError(null);
          try {
            await supabase.auth.signOut({ scope: "local" });
            const result = await api.loginSspUnit({ code });
            saveUnitSession({
              token: result.unit_token,
              expiresAt: result.expires_at,
              workspaceId: result.workspace_id,
              siteId: result.site.id,
              siteName: result.site.name || "",
            });
            await navigate({ to: "/unit" });
          } catch (err) {
            clearUnitSession();
            setFormError(unitLoginErrorMessage(err));
          } finally {
            setSubmitting(false);
          }
        }}
        onSubmit={async (email, password) => {
          setSubmitting(true);
          setFormError(null);
          setLaunching(true);
          clearUnitSession();
          const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
          if (authError) {
            setSubmitting(false);
            setLaunching(false);
            setFormError(authErrorMessage(authError.message));
            return;
          }
          const hydrated = await refresh();
          const dest = landingPathForSession(hydrated ?? null, next);
          await navigate({ to: dest });
        }}
      />
    </AuthLayout>
  );
}
