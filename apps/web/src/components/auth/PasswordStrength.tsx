import { cn } from "@site-secure/ui";
import { Check, Circle } from "lucide-react";
import { he } from "../../i18n/he";

const LEVELS = [
  { label: he.passwordStrengthWeak, tone: "is-weak" },
  { label: he.passwordStrengthFair, tone: "is-fair" },
  { label: he.passwordStrengthStrong, tone: "is-strong" },
  { label: he.passwordStrengthExcellent, tone: "is-excellent" },
] as const;

function Rule({ ok, label }: { ok: boolean; label: string }) {
  const Icon = ok ? Check : Circle;
  return (
    <li className={cn("auth-password-rule", ok && "is-met")}>
      <Icon className="auth-password-rule-mark" aria-hidden strokeWidth={ok ? 2.5 : 2} />
      <span>{label}</span>
    </li>
  );
}

export function PasswordStrength({ password }: { password: string }) {
  const lengthOk = password.length >= 8;
  const upperOk = /[A-Z]/.test(password);
  const numberOk = /\d/.test(password);
  const specialOk = /[^A-Za-z0-9]/.test(password);
  const active = password.length > 0;
  const metCount = [lengthOk, upperOk, numberOk, specialOk].filter(Boolean).length;
  /** Below the minimum length the password is weak no matter what else it contains. */
  const level = active ? (lengthOk ? Math.max(metCount, 1) : 1) : 0;
  const current = level > 0 ? LEVELS[level - 1] : null;

  return (
    <div className={cn("auth-password-strength", active && "is-active", current?.tone)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-caption font-medium text-fg-muted">{he.passwordStrength}</p>
        <p className="auth-password-level text-caption font-semibold" aria-live="polite">
          {current?.label ?? ""}
        </p>
      </div>
      <div className="auth-password-meter" aria-hidden>
        {[1, 2, 3, 4].map((slot) => (
          <span key={slot} className={cn("auth-password-meter-segment", slot <= level && "is-filled")} />
        ))}
      </div>
      <ul className="auth-password-rules">
        <Rule ok={lengthOk} label={he.passwordRuleLength} />
        {active ? (
          <>
            <Rule ok={upperOk} label={he.passwordRuleUpper} />
            <Rule ok={numberOk} label={he.passwordRuleNumber} />
            <Rule ok={specialOk} label={he.passwordRuleSpecial} />
          </>
        ) : null}
      </ul>
    </div>
  );
}
