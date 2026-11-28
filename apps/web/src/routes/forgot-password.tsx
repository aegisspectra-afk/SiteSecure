import { Button } from "@site-secure/ui";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AuthAlert, AuthEmailNotice, AuthField, AuthFooter, AuthForm, AuthLayout } from "../components/auth";
import { he } from "../i18n/he";
import { authErrorMessage } from "../lib/auth-errors";
import { resetPasswordRedirectUrl } from "../lib/auth-redirect";
import { supabase } from "../lib/supabase";

export const Route = createFileRoute("/forgot-password")({
  component: ForgotPage,
});

function ForgotPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    const parsed = z.string().trim().email(he.invalidEmail).safeParse(email);
    if (!parsed.success) {
      setFieldError(he.invalidEmail);
      document.getElementById("email")?.focus();
      return;
    }
    setFieldError(undefined);
    setLoading(true);
    setError(null);
    const { error: authError } = await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: resetPasswordRedirectUrl(),
    });
    setLoading(false);
    if (authError) {
      setError(authErrorMessage(authError.message));
      return;
    }
    setSent(true);
  }

  return (
    <AuthLayout
      title={he.forgotTitle}
      heading={sent ? he.forgotSent : he.forgotTitle}
      description={sent ? undefined : he.forgotLead}
      footer={
        <AuthFooter
          action={
            <Link to="/login" className="auth-link">
              {he.backToLogin}
            </Link>
          }
        />
      }
    >
      {sent ? (
        <div className="flex flex-col gap-6" role="status">
          <AuthEmailNotice lead={he.forgotSentTo} email={email.trim()} />
          <p className="text-body text-fg-muted">{he.forgotSentBody}</p>
          <div className="flex flex-col gap-3">
            <Button size="lg" className="w-full" onClick={() => void navigate({ to: "/login" })}>
              {he.continueToLogin}
            </Button>
            <Button size="lg" variant="ghost" className="w-full" onClick={() => setSent(false)}>
              {he.forgotUseOtherEmail}
            </Button>
          </div>
        </div>
      ) : (
        <AuthForm onSubmit={onSubmit} aria-busy={loading || undefined} className="gap-5">
          <AuthField
            id="email"
            name="email"
            label={he.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            ltr
            value={email}
            onChange={(ev) => {
              setEmail(ev.target.value);
              if (fieldError) setFieldError(undefined);
            }}
            error={fieldError}
            disabled={loading}
          />
          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <Button type="submit" size="lg" loading={loading} loadingLabel={he.sendingReset} className="w-full">
            {he.forgotPrimary}
          </Button>
        </AuthForm>
      )}
    </AuthLayout>
  );
}
