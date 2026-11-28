import {
  ApiClientError,
  createApiClient,
  type ApiClient,
  type SessionResponse,
} from "@site-secure/api-client";
import { type User } from "@supabase/supabase-js";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { he } from "../i18n/he";
import { guestEntryPath, withNextParam } from "./auth-routes";
import { isHostedBrowser, isSpaApiUrl, requireProductionApiUrl } from "./public-api-url";
import { syncAccountAvatarWithUser } from "./account-avatar";
import { clearWorkspaceScopedCaches } from "./query-client";
import { supabase } from "./supabase";

function apiClientConfig(): { baseUrl: string; sameOriginProxy: boolean } {
  const fromEnv = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").trim().replace(/\/$/, "");
  if (import.meta.env.DEV) {
    return { baseUrl: "", sameOriginProxy: true };
  }
  const hosted = isHostedBrowser();
  const url = requireProductionApiUrl(fromEnv, hosted);
  if (!url || isSpaApiUrl(url)) {
    return { baseUrl: "", sameOriginProxy: false };
  }
  return { baseUrl: url, sameOriginProxy: false };
}

const apiConfig = apiClientConfig();

type SessionState = {
  loading: boolean;
  user: User | null;
  session: SessionResponse | null;
  error: string | null;
  api: ApiClient;
  /** True while active-workspace preference is being persisted and session refreshed. */
  workspaceSwitching: boolean;
  refresh: () => Promise<SessionResponse | null>;
  switchWorkspace: (workspaceId: string) => Promise<SessionResponse | null>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [workspaceSwitching, setWorkspaceSwitching] = useState(false);
  const tokenRef = useRef<string | null>(null);
  const hydrateGen = useRef(0);
  const signingOut = useRef(false);
  const switchGen = useRef(0);

  const api = useMemo(
    () =>
      createApiClient({
        baseUrl: apiConfig.baseUrl,
        sameOriginProxy: apiConfig.sameOriginProxy,
        getAccessToken: async () => {
          if (tokenRef.current) return tokenRef.current;
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token ?? null;
        },
        refreshAccessToken: async () => {
          const { data, error } = await supabase.auth.refreshSession();
          if (error || !data.session?.access_token) {
            tokenRef.current = null;
            return null;
          }
          tokenRef.current = data.session.access_token;
          return data.session.access_token;
        },
        onAuthFailure: (_err: ApiClientError) => {
          const next = `${window.location.pathname}${window.location.search}`;
          const login = withNextParam(guestEntryPath(), next);
          const url = `${login}${login.includes("?") ? "&" : "?"}msg=${encodeURIComponent(he.sessionExpiredLogin)}`;
          if (!window.location.pathname.startsWith("/login")) {
            window.location.assign(url);
          }
        },
      }),
    // Recreate when the workspace client gains methods (Vite HMR / new package).
    [createApiClient],
  );

  const hydrate = useCallback(
    async (nextUser: User | null): Promise<SessionResponse | null> => {
      if (signingOut.current && nextUser) return null;
      const gen = ++hydrateGen.current;
      setUser(nextUser);
      if (!nextUser) {
        tokenRef.current = null;
        setSession(null);
        setError(null);
        setLoading(false);
        return null;
      }
      syncAccountAvatarWithUser(
        (nextUser.user_metadata ?? null) as Record<string, unknown> | null,
      );
      try {
        const hydrated = await api.getSession();
        if (gen !== hydrateGen.current) return null;
        setSession(hydrated);
        setError(null);
        return hydrated;
      } catch (err) {
        if (gen !== hydrateGen.current) return null;
        setSession(null);
        const code = err && typeof err === "object" && "code" in err ? String((err as { code: string }).code) : "";
        const message = err instanceof Error ? err.message : "שגיאה";
        if (code === "ACCOUNT_INACTIVE") {
          setError(message);
          signingOut.current = true;
          hydrateGen.current += 1;
          tokenRef.current = null;
          setUser(null);
          try {
            await supabase.auth.signOut({ scope: "local" });
          } finally {
            signingOut.current = false;
          }
          return null;
        }
        setError(message);
        return null;
      } finally {
        if (gen === hydrateGen.current) setLoading(false);
      }
    },
    [api],
  );

  const refresh = useCallback(async (): Promise<SessionResponse | null> => {
    if (signingOut.current) return null;
    const { data } = await supabase.auth.getSession();
    tokenRef.current = data.session?.access_token ?? null;
    return hydrate(data.session?.user ?? null);
  }, [hydrate]);

  const switchWorkspace = useCallback(
    async (workspaceId: string): Promise<SessionResponse | null> => {
      if (signingOut.current) return null;
      const gen = ++switchGen.current;
      setWorkspaceSwitching(true);
      try {
        await api.setActiveWorkspace(workspaceId);
        if (gen !== switchGen.current) return null;
        // Cancel in-flight tenant queries before clear so late responses cannot repopulate.
        await clearWorkspaceScopedCaches();
        if (gen !== switchGen.current) return null;
        const next = await refresh();
        if (gen !== switchGen.current) return null;
        if (!next) {
          await clearWorkspaceScopedCaches();
          return null;
        }
        return next;
      } finally {
        if (gen === switchGen.current) setWorkspaceSwitching(false);
      }
    },
    [api, refresh],
  );

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, authSession) => {
      if (signingOut.current && event !== "SIGNED_OUT") return;
      tokenRef.current = authSession?.access_token ?? null;
      if (event === "USER_UPDATED" && authSession?.user) {
        setUser(authSession.user);
        syncAccountAvatarWithUser(
          (authSession.user.user_metadata ?? null) as Record<string, unknown> | null,
        );
        return;
      }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "SIGNED_OUT") {
        void hydrate(authSession?.user ?? null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [hydrate]);

  const value: SessionState = {
    loading,
    user,
    session,
    error,
    api,
    workspaceSwitching,
    refresh,
    switchWorkspace,
    signOut: async () => {
      signingOut.current = true;
      switchGen.current += 1;
      setWorkspaceSwitching(false);
      hydrateGen.current += 1;
      tokenRef.current = null;
      setUser(null);
      setSession(null);
      setError(null);
      setLoading(false);
      await clearWorkspaceScopedCaches();
      try {
        await supabase.auth.signOut({ scope: "local" });
        await supabase.auth.signOut({ scope: "global" });
      } finally {
        signingOut.current = false;
      }
    },
  };

  return createElement(SessionContext.Provider, { value }, children);
}

/** Like useSession, but returns null outside a provider (public pages rendered in isolation). */
export function useOptionalSession(): SessionState | null {
  return useContext(SessionContext);
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
