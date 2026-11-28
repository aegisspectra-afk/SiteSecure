/**
 * Supabase Auth email redirects follow the current browser origin.
 * Never bake localhost, a Vercel alias, or WEB_PUBLIC_URL into the client.
 *
 * Auth only honors these URLs if they appear in Dashboard → Authentication →
 * URL Configuration → Redirect URLs. Otherwise it silently uses Site URL.
 */
export function authRedirectUrl(
  path: "/login" | "/reset-password",
  origin?: string,
): string {
  const base = (origin ?? window.location.origin).replace(/\/$/, "");
  return `${base}${path}`;
}

export function signupVerifyRedirectUrl(
  origin?: string,
  opts?: { next?: string | null; plan?: string | null; seats?: number | null },
): string {
  const base = authRedirectUrl("/login", origin);
  if (!opts) return base;
  const params = new URLSearchParams();
  if (opts.next) params.set("next", opts.next);
  if (opts.plan) params.set("plan", opts.plan);
  if (typeof opts.seats === "number" && Number.isFinite(opts.seats) && opts.seats > 0) {
    params.set("seats", String(Math.floor(opts.seats)));
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function resetPasswordRedirectUrl(origin?: string): string {
  return authRedirectUrl("/reset-password", origin);
}

export function hasAuthCallback(search: string, hash: string): boolean {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const fragment = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  return Boolean(
    query.get("code") ||
      fragment.get("access_token") ||
      fragment.get("refresh_token") ||
      fragment.get("type"),
  );
}
