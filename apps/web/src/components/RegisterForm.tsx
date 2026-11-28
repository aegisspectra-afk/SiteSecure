import { Button } from "@site-secure/ui";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { he } from "../i18n/he";
import { AuthAlert, AuthField, AuthForm, PasswordField, PasswordStrength } from "./auth";

const schema = z
  .object({
    fullName: z.string().refine((v) => v.trim().length >= 2, he.nameMin),
    email: z.string().trim().email(he.invalidEmail),
    password: z.string().min(8, he.passwordMin),
    confirm: z.string().min(8, he.passwordMin),
  })
  .refine((v) => v.password === v.confirm, { message: he.passwordMismatch, path: ["confirm"] });

const FIELD_ORDER = ["fullName", "email", "password", "confirm"] as const;

export function RegisterForm({
  onSubmit,
  error,
  loading,
}: {
  onSubmit: (input: { fullName: string; email: string; password: string }) => Promise<void>;
  error?: string | null;
  loading?: boolean;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const busy = Boolean(loading);

  function clearError(key: string) {
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const rest = { ...current };
      delete rest[key];
      return rest;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = schema.safeParse({ fullName, email, password, confirm });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      const first = FIELD_ORDER.find((key) => next[key]);
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setFieldErrors({});
    await onSubmit({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      password: parsed.data.password,
    });
  }

  return (
    <AuthForm onSubmit={handleSubmit} aria-busy={busy || undefined} className="gap-5">
      <AuthField
        id="fullName"
        name="fullName"
        label={he.fullName}
        autoComplete="name"
        enterKeyHint="next"
        value={fullName}
        onChange={(ev) => {
          setFullName(ev.target.value);
          clearError("fullName");
        }}
        error={fieldErrors.fullName}
        disabled={busy}
      />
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
        onChange={(ev) => {
          setEmail(ev.target.value);
          clearError("email");
        }}
        error={fieldErrors.email}
        disabled={busy}
      />
      <div className="flex flex-col gap-3">
        <PasswordField
          id="password"
          name="password"
          label={he.password}
          autoComplete="new-password"
          enterKeyHint="next"
          value={password}
          onChange={(ev) => {
            setPassword(ev.target.value);
            clearError("password");
          }}
          error={fieldErrors.password}
          disabled={busy}
        />
        <PasswordStrength password={password} />
      </div>
      <PasswordField
        id="confirm"
        name="confirm"
        label={he.passwordConfirm}
        autoComplete="new-password"
        enterKeyHint="go"
        value={confirm}
        onChange={(ev) => {
          setConfirm(ev.target.value);
          clearError("confirm");
        }}
        error={fieldErrors.confirm}
        disabled={busy}
      />
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      <Button type="submit" size="lg" loading={busy} loadingLabel={he.creatingAccount} className="w-full">
        {he.registerPrimary}
      </Button>
    </AuthForm>
  );
}
