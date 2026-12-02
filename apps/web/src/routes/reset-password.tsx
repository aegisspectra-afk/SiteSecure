import { Button, LoadingBlock } from "@site-secure/ui";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AuthAlert, AuthFooter, AuthForm, AuthLayout, PasswordField, PasswordStrength } from "../components/auth";
import { he } from "../i18n/he";
import { authErrorMessage } from "../lib/auth-errors";
import { useSession } from "../lib/session";
import { supabase } from "../lib/supabase";

export const Route = createFileRoute("/reset-password")({
  component: ResetPage,
});

const shell = {
  title: he.resetTitle,
  heading: he.resetTitle,
  description: he.resetLead,
};

function ResetPage() {
  const { loading, user } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const passwordsMatch = confirm.length > 0 && password === confirm;

  function syncConfirmMatch(nextPassword: string, nextConfirm: string) {
    if (!nextConfirm) {
      setFieldErrors((current) => {
        if (!current.confirm) return current;
        const { confirm: _omit, ...rest } = current;
        return rest;
      });
      return;
    }
    setFieldErrors((current) => {
      if (nextPassword === nextConfirm) {
        if (!current.confirm) return current;
        const { confirm: _omit, ...rest } = current;
        return rest;
      }
      if (current.confirm === he.passwordMismatch) return current;
      return { ...current, confirm: he.passwordMismatch };
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (password.length < 8) {
      setFieldErrors({ password: he.passwordMin });
      setError(null);
      document.getElementById("password")?.focus();
      return;
    }
    if (password !== confirm) {
      setFieldErrors({ confirm: he.passwordMismatch });
      setError(null);
      document.getElementById("confirm")?.focus();
      return;
    }
    setFieldErrors({});
    setError(null);
    setSubmitting(true);
    const { error: authError } = await supabase.auth.updateUser({ password });
    if (authError) {
      setSubmitting(false);
      setError(authErrorMessage(authError.message));
      return;
    }
    await supabase.auth.signOut();
    await navigate({ to: "/login", search: { msg: he.resetDone } });
  }

  if (loading) {
    return (
      <AuthLayout {...shell}>
        <LoadingBlock label={he.loading} />
      </AuthLayout>
    );
  }

  if (!user) {
    return (
      <AuthLayout
        {...shell}
        heading={he.resetInvalid}
        description={he.resetInvalidBody}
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
        <Button size="lg" className="w-full" onClick={() => void navigate({ to: "/forgot-password" })}>
          {he.requestNewReset}
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      {...shell}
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
      <AuthForm onSubmit={onSubmit} aria-busy={submitting || undefined} className="gap-5">
        <div className="flex flex-col gap-3">
          <PasswordField
            id="password"
            name="password"
            label={he.password}
            autoComplete="new-password"
            enterKeyHint="next"
            value={password}
            onChange={(ev) => {
              const nextPassword = ev.target.value;
              setPassword(nextPassword);
              setFieldErrors((current) => {
                if (!current.password) return current;
                const { password: _omit, ...rest } = current;
                return rest;
              });
              syncConfirmMatch(nextPassword, confirm);
            }}
            error={fieldErrors.password}
            disabled={submitting}
          />
          <PasswordStrength password={password} />
        </div>
        <div className="flex flex-col gap-2">
          <PasswordField
            id="confirm"
            name="confirm"
            label={he.passwordConfirm}
            autoComplete="new-password"
            enterKeyHint="go"
            value={confirm}
            onChange={(ev) => {
              const nextConfirm = ev.target.value;
              setConfirm(nextConfirm);
              syncConfirmMatch(password, nextConfirm);
            }}
            onBlur={() => syncConfirmMatch(password, confirm)}
            error={fieldErrors.confirm}
            disabled={submitting}
          />
          {passwordsMatch ? (
            <p
              className="text-caption font-medium"
              style={{ color: "var(--color-success)" }}
              data-testid="password-match-ok"
              role="status"
            >
              {he.passwordMatch}
            </p>
          ) : null}
        </div>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <Button type="submit" size="lg" loading={submitting} loadingLabel={he.resetSaving} className="w-full">
          {he.resetPrimary}
        </Button>
      </AuthForm>
    </AuthLayout>
  );
}
