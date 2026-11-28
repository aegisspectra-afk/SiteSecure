import { Link, Navigate, createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AuthFooter, AuthHydrateError, AuthLaunchScreen, AuthLayout } from "../components/auth";
import { VerifyEmailPanel } from "../components/VerifyEmailPanel";
import { he } from "../i18n/he";
import { trackMarketingEvent } from "../lib/marketing-analytics";
import { authErrorMessage } from "../lib/auth-errors";
import { signupVerifyRedirectUrl } from "../lib/auth-redirect";
import { landingPathForSession, sanitizeNextPath } from "../lib/auth-routes";
import {
  normalizeExtraSeats,
  normalizePlanIntentKey,
  resolveSignupIntent,
  signupIntentSearchParams,
} from "../lib/signup-intent";
import { useSession } from "../lib/session";
import { supabase } from "../lib/supabase";

type VerifySearch = {
  email?: string;
  next?: string;
  plan?: string;
  seats?: number;
};

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>): VerifySearch => {
    const email = typeof search.email === "string" && search.email.trim() ? search.email.trim() : undefined;
    const next = typeof search.next === "string" ? search.next : undefined;
    const plan = normalizePlanIntentKey(search.plan) ?? undefined;
    const seats = plan ? normalizeExtraSeats(plan, search.seats) : 0;
    return {
      ...(email ? { email } : {}),
      ...(next ? { next } : {}),
      ...(plan ? { plan } : {}),
      ...(seats > 0 ? { seats } : {}),
    };
  },
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { email, next: nextRaw, plan: queryPlan, seats: querySeats } = Route.useSearch();
  const next = sanitizeNextPath(nextRaw);
  const { loading, user, session, error: sessionError, refresh, signOut } = useSession();
  const [submitting, setSubmitting] = useState(false);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const intent = useMemo(
    () =>
      resolveSignupIntent({
        queryPlan,
        querySeats,
        userMetadata: (user?.user_metadata ?? null) as Record<string, unknown> | null,
        sourcePath: "/verify-email",
        allowEnterprise: false,
      }),
    [queryPlan, querySeats, user?.user_metadata],
  );

  // Recover seamlessly if the user clicks the confirmation link in another tab and returns here.
  useEffect(() => {
    if (typeof window === "undefined" || (user && session)) return;
    const checkVerified = () => {
      if (document.visibilityState === "hidden") return;
      void refresh();
    };
    window.addEventListener("focus", checkVerified);
    document.addEventListener("visibilitychange", checkVerified);
    return () => {
      window.removeEventListener("focus", checkVerified);
      document.removeEventListener("visibilitychange", checkVerified);
    };
  }, [refresh, session, user]);

  if (loading) {
    return <AuthLaunchScreen phase="session" />;
  }
  if (sessionError && user && !session) {
    return (
      <AuthLayout title={he.verifyTitle} kicker={he.verifyKicker} heading={he.verifyTitle}>
        <AuthHydrateError
          error={sessionError}
          onRetry={() => void refresh()}
          onSignOut={() => void signOut()}
        />
      </AuthLayout>
    );
  }
  if (user && session) {
    trackMarketingEvent("email_verification_completed", {
      plan_key: intent?.plan_key ?? "free",
    });
    return <Navigate to={landingPathForSession(session, next)} />;
  }

  const preservedSearch = signupIntentSearchParams({
    next,
    plan: intent?.plan_key,
    seats: intent?.extra_seats,
  });

  return (
    <AuthLayout
      title={he.verifyTitle}
      kicker={he.verifyKicker}
      heading={he.verifyTitle}
      footer={
        <AuthFooter
          action={
            <Link to="/login" search={preservedSearch} className="auth-link">
              {he.backToLogin}
            </Link>
          }
        />
      }
    >
      <VerifyEmailPanel
        email={email}
        loading={submitting}
        resent={resent}
        error={error}
        registerSearch={preservedSearch}
        onResend={async (targetEmail) => {
          const recipient = (targetEmail || email || "").trim();
          if (!recipient) return;
          setSubmitting(true);
          setError(null);
          const { error: authError } = await supabase.auth.resend({
            type: "signup",
            email: recipient,
            options: {
              emailRedirectTo: signupVerifyRedirectUrl(undefined, {
                next,
                plan: intent?.plan_key,
                seats: intent?.extra_seats,
              }),
            },
          });
          setSubmitting(false);
          if (authError) {
            setError(authErrorMessage(authError.message));
            return;
          }
          setResent(true);
        }}
      />
    </AuthLayout>
  );
}
