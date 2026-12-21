import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AuthResult, Me, Prefs } from "@nav/contracts";
import { api, client, onUnauthorized, qk, setSessionToken } from "./api";
import { queryClient, persister, useApi } from "./query";
import { secureStorage } from "./storage";
import { LangContext } from "./i18n";

const TOKEN_KEY = "nav.session";

type AuthState = {
  /** True until the stored token has been read. */
  loading: boolean;
  token: string | null;
  me: Me | null;
  prefs: Prefs | null;
  signIn: (result: AuthResult) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    secureStorage.get(TOKEN_KEY).then((t) => {
      if (!alive) return;
      setSessionToken(t);
      setToken(t);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const clearSession = useCallback(async () => {
    setSessionToken(null);
    setToken(null);
    await secureStorage.remove(TOKEN_KEY);
    queryClient.clear();
    await persister.removeClient();
  }, []);

  useEffect(() => onUnauthorized(() => void clearSession()), [clearSession]);

  const signIn = useCallback(async (result: AuthResult) => {
    await secureStorage.set(TOKEN_KEY, result.token);
    setSessionToken(result.token);
    queryClient.setQueryData(qk(api.me.get), result.user);
    setToken(result.token);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await client.call(api.auth.logout);
    } catch {
      // The server session may already be gone; clear locally regardless.
    }
    await clearSession();
  }, [clearSession]);

  const meQuery = useApi(api.me.get, undefined, { enabled: !!token, staleTime: 5 * 60_000 });
  const prefsQuery = useApi(api.me.prefs, undefined, { enabled: !!token, staleTime: 5 * 60_000 });

  const value = useMemo<AuthState>(
    () => ({
      loading: loading || (!!token && !meQuery.data && meQuery.isPending),
      token,
      me: token ? (meQuery.data ?? null) : null,
      prefs: token ? (prefsQuery.data ?? null) : null,
      signIn,
      signOut,
    }),
    [loading, token, meQuery.data, meQuery.isPending, prefsQuery.data, signIn, signOut],
  );

  return (
    <AuthContext.Provider value={value}>
      <LangContext.Provider value={value.prefs?.language ?? "en"}>{children}</LangContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}

/** The signed-in user. Only use under the authenticated route group. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("useMe without a session");
  return me;
}
