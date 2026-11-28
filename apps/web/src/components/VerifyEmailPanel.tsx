import { Alert, Button } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { he } from "../i18n/he";
import { AuthAlert, AuthEmailNotice, AuthField } from "./auth";

export function VerifyEmailPanel({
  email,
  loading,
  resent,
  error,
  registerSearch,
  onResend,
}: {
  email?: string;
  loading?: boolean;
  resent?: boolean;
  error?: string | null;
  registerSearch?: Record<string, string | number>;
  onResend: (targetEmail?: string) => Promise<void> | void;
}) {
  const [fallbackEmail, setFallbackEmail] = useState("");
  const hasSearch = Boolean(registerSearch && Object.keys(registerSearch).length > 0);
  const trimmedFallback = fallbackEmail.trim();
  const targetEmail = email || trimmedFallback;
  return (
    <div className="flex flex-col gap-6">
      {email ? (
        <AuthEmailNotice lead={he.verifySent} email={email} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-body text-fg-muted">{he.verifyMissingEmail}</p>
          <AuthField
            id="verify-fallback-email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            ltr
            label={he.email}
            placeholder="name@company.co.il"
            value={fallbackEmail}
            onChange={(ev) => setFallbackEmail(ev.target.value)}
            autoComplete="email"
            disabled={loading}
          />
        </div>
      )}

      <ol className="auth-steps-list">
        <li>{he.verifyStepOpen}</li>
        <li>{he.verifyStepClick}</li>
        <li>{he.verifyNext}</li>
      </ol>

      {error ? <AuthAlert>{error}</AuthAlert> : null}
      {resent && !error ? <Alert tone="success">{he.verifyResent}</Alert> : null}

      <div className="flex flex-col gap-3">
        {targetEmail ? (
          <>
            <p className="text-caption text-fg-muted">{he.verifySpamHint}</p>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              loading={loading}
              loadingLabel={he.verifyResending}
              className="w-full"
              onClick={() => void onResend(targetEmail)}
            >
              {he.verifyResend}
            </Button>
          </>
        ) : null}
        <Link
          to="/register"
          search={hasSearch ? registerSearch : undefined}
          className="auth-link auth-link-tap self-center"
        >
          {he.verifyChangeEmail}
        </Link>
      </div>
    </div>
  );
}
