import { he } from "../i18n/he";

const KNOWN: Record<string, string> = {
  "Invalid login credentials": he.loginFailed,
  "Email not confirmed": he.emailNotConfirmed,
  "User already registered": he.userExists,
  "A user with this email address has already been registered": he.userExists,
  "Password should be at least 6 characters": he.passwordMin,
  "Password should be at least 8 characters": he.passwordMin,
  "Signup requires a valid password": he.passwordMin,
  "Unable to validate email address: invalid format": he.invalidEmail,
  "New password should be different from the old password": he.passwordDifferent,
  "Auth session missing!": he.resetInvalid,
  "Email rate limit exceeded": he.emailRateLimited,
  "For security purposes, you can only request this once every 60 seconds": he.emailRateLimited,
  "User is banned": he.accountInactive,
  "user_banned": he.accountInactive,
};

/** Ordered: the first matching fragment wins. Raw provider text never reaches the UI. */
const PATTERNS: readonly [RegExp, string][] = [
  [/banned/i, he.accountInactive],
  [/failed to fetch|networkerror|network request failed|load failed|fetch failed/i, he.authNetworkError],
  [/email.*rate limit|over_email_send_rate_limit|only request this/i, he.emailRateLimited],
  [/rate limit|too many requests|429/i, he.authTooManyAttempts],
  [/(token|link).*(expired|invalid)|otp_expired|flow state/i, he.resetInvalid],
  [/weak[_ ]password|password should contain|password is known/i, he.authWeakPassword],
  [/signups? (not allowed|disabled)|signup is disabled/i, he.authSignupDisabled],
  [/already (registered|exists)/i, he.userExists],
  [/invalid.*email|email.*invalid/i, he.invalidEmail],
];

export function authErrorMessage(raw: string | undefined | null): string {
  if (!raw) return he.authGenericError;
  const mapped = KNOWN[raw];
  if (mapped) return mapped;
  if (/[\u0590-\u05FF]/.test(raw)) return raw;
  for (const [pattern, message] of PATTERNS) {
    if (pattern.test(raw)) return message;
  }
  return he.authGenericError;
}

/** Unit-code login errors come from our API: keep Hebrew server messages, never raw English. */
export function unitLoginErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  if (/[\u0590-\u05FF]/.test(raw)) return raw;
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(raw)) return he.authNetworkError;
  return he.sspUnitLoginInvalid;
}
