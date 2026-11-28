import { Button, Checkbox } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { he } from "../i18n/he";
import { getRememberDevice, setRememberDevice } from "../lib/remember-device";
import { AuthAlert, AuthField, AuthForm, PasswordField } from "./auth";

const schema = z.object({
  email: z.string().email(he.invalidEmail),
  password: z.string().min(1, he.required),
});

function focusField(id: string) {
  document.getElementById(id)?.focus();
}

export function LoginForm({
  onSubmit,
  onSubmitUnit,
  error,
  loading,
}: {
  onSubmit: (email: string, password: string) => Promise<void>;
  onSubmitUnit?: (code: string) => Promise<void>;
  error?: string | null;
  loading?: boolean;
}) {
  const [mode, setMode] = useState<"password" | "unit">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [remember, setRemember] = useState(() => getRememberDevice());
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string; code?: string }>({});
  const busy = Boolean(loading);

  function switchMode(next: "password" | "unit") {
    setMode(next);
    setFieldErrors({});
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (mode === "unit") {
      const code = unitCode.replace(/[\s_-]/g, "").trim();
      if (code.length < 8) {
        setFieldErrors({ code: he.required });
        focusField("unit-code");
        return;
      }
      setFieldErrors({});
      await onSubmitUnit?.(code);
      return;
    }
    const parsed = schema.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      const next: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "email" || key === "password") && !next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      focusField(next.email ? "email" : "password");
      return;
    }
    setFieldErrors({});
    setRememberDevice(remember);
    await onSubmit(parsed.data.email, parsed.data.password);
  }

  return (
    <AuthForm onSubmit={handleSubmit} aria-busy={busy || undefined} className="auth-login-form gap-5">
      {mode === "unit" && onSubmitUnit ? (
        <AuthField
          id="unit-code"
          name="unit-code"
          label={he.sspUnitCodeLabel}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          ltr
          value={unitCode}
          onChange={(ev) => setUnitCode(ev.target.value)}
          error={fieldErrors.code}
          disabled={busy}
          hint={he.sspUnitLoginHint}
        />
      ) : (
        <>
          <AuthField
            id="email"
            name="email"
            label={he.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            ltr
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
            error={fieldErrors.email}
            disabled={busy}
          />
          <PasswordField
            id="password"
            name="password"
            label={he.password}
            autoComplete="current-password"
            enterKeyHint="go"
            value={password}
            onChange={(ev) => setPassword(ev.target.value)}
            error={fieldErrors.password}
            disabled={busy}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <Checkbox
              id="remember"
              name="remember"
              label={he.rememberMe}
              checked={remember}
              onChange={(ev) => setRemember(ev.target.checked)}
              disabled={busy}
            />
            <Link to="/forgot-password" className="auth-link auth-link-tap">
              {he.loginSecondaryForgot}
            </Link>
          </div>
        </>
      )}

      {error ? <AuthAlert>{error}</AuthAlert> : null}

      <Button
        type="submit"
        size="lg"
        loading={busy}
        loadingLabel={he.authenticating}
        className="w-full"
      >
        {mode === "unit" ? he.sspUnitLoginSubmit : he.loginPrimary}
      </Button>

      {onSubmitUnit ? (
        <button
          type="button"
          className="auth-link auth-link-tap self-center"
          disabled={busy}
          onClick={() => switchMode(mode === "unit" ? "password" : "unit")}
        >
          {mode === "unit" ? he.sspUnitLoginBack : he.sspUnitLoginToggle}
        </button>
      ) : null}
    </AuthForm>
  );
}
