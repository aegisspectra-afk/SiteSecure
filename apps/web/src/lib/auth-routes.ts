import { isProductAvailable } from "./entitlement-revoke";
import { homeVariant } from "./home";

/** Unauthenticated /app and onboarding send guests to Login. `/` is the public website. */
/** Safe post-auth redirects for invite acceptance (and similar deep links). */

const ALLOWED_NEXT = [
  /^\/invite\/[A-Za-z0-9_-]{16,}$/,
  /^\/portal\/invite\/[A-Za-z0-9_-]{16,}$/,
];

export type SessionRouteShape = {
  has_workspace: boolean;
  is_platform_admin?: boolean | null;
  memberships: {
    features?: string[] | null;
    role_key?: string | null;
    onboarding_completed?: boolean | null;
  }[];
};

export function guestEntryPath(): "/login" {
  return "/login";
}

export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) return null;
  if (value.includes("?") || value.includes("#")) return null;
  if (!ALLOWED_NEXT.some((re) => re.test(value))) return null;
  return value;
}

export function withNextParam(path: "/login" | "/register", next: string | null | undefined): string {
  const safe = sanitizeNextPath(next);
  if (!safe) return path;
  return `${path}?next=${encodeURIComponent(safe)}`;
}

export function afterAuthPath(hasWorkspace: boolean): "/app" | "/onboarding";
export function afterAuthPath(hasWorkspace: boolean, next: string | null | undefined): string;
export function afterAuthPath(hasWorkspace: boolean, next?: string | null): string {
  const safe = sanitizeNextPath(next);
  if (safe) return safe;
  return hasWorkspace ? "/app" : "/onboarding";
}

/** After setup, enter Site Secure ops — not the product picker. */
export function onboardingEnterPath(): "/app" {
  return "/app";
}

function siteSecureEntryForMembership(membership: { role_key?: string | null } | undefined): "/app" | "/app/today" {
  return homeVariant(membership?.role_key ?? undefined) === "today" ? "/app/today" : "/app";
}

export function isIncompleteOwnerWorkspace(
  membership: { role_key?: string | null; onboarding_completed?: boolean | null } | undefined,
): boolean {
  return Boolean(membership && membership.role_key === "owner" && membership.onboarding_completed === false);
}

/**
 * Deterministic post-authentication routing priority:
 * 1. Account/session errors are handled explicitly by auth gates before routing.
 * 2. Valid invite deep-link (`?next=/invite/...` or `/portal/invite/...`) wins before onboarding.
 * 3. No workspace -> `/onboarding`.
 * 4. Platform admin or multi-workspace user -> `/platform`.
 * 5. Single workspace with incomplete owner onboarding (`onboarding_completed === false`) -> `/onboarding`.
 * 6. Completed Site Secure workspace -> `/app` (or `/app/today` for technicians); otherwise `/platform`.
 */
export function landingPathForSession(
  session: SessionRouteShape | null,
  next?: string | null,
): string {
  const safe = sanitizeNextPath(next);
  if (safe) return safe;
  if (!session?.has_workspace || session.memberships.length === 0) return "/onboarding";
  if (session.is_platform_admin) return "/platform";
  if (session.memberships.length > 1) return "/platform";
  const primary = session.memberships[0];
  if (isIncompleteOwnerWorkspace(primary)) return "/onboarding";
  return isProductAvailable("site_secure", primary?.features ?? [])
    ? siteSecureEntryForMembership(primary)
    : "/platform";
}

/** Portal vs workspace after auth (register / hybrid accounts). */
export function resolveAuthDestination(opts: {
  hasWorkspace: boolean;
  hasPortal: boolean;
  next?: string | null;
}): string {
  const safe = sanitizeNextPath(opts.next);
  if (safe) return safe;
  if (!opts.hasWorkspace && opts.hasPortal) return "/portal";
  if (opts.hasWorkspace && opts.hasPortal) return "/portal/choose";
  if (opts.hasWorkspace) return "/app";
  return "/onboarding";
}
