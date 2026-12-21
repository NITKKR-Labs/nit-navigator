"use client";

import { createClient, type ApiClient, type AuthResult, type Me } from "@nav/contracts";
import { api } from "@nav/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { env } from "./env";

const TOKEN_KEY = "nav.admin.token";

function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
function writeToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked: the session lasts until reload */
  }
}

type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error"; message: string }
  | { status: "ready"; me: Me };

type AuthContextValue = {
  state: AuthState;
  client: ApiClient;
  /** Convenience: the signed-in user or null. */
  me: Me | null;
  signIn: (result: AuthResult) => void;
  signOut: () => Promise<void>;
  reload: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Paths that render without a session. */
const PUBLIC_PATHS = ["/login", "/verify"];

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const tokenRef = useRef<string | null>(null);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const handleUnauthorized = useCallback(() => {
    if (!tokenRef.current) return;
    tokenRef.current = null;
    writeToken(null);
    qc.clear();
    setState({ status: "anonymous" });
    if (!PUBLIC_PATHS.some((p) => pathRef.current?.startsWith(p))) router.replace("/login");
  }, [qc, router]);

  const client = useMemo(
    () =>
      createClient({
        baseUrl: env.apiUrl,
        getToken: () => tokenRef.current,
        onUnauthorized: () => handleUnauthorized(),
      }),
    [handleUnauthorized],
  );

  const load = useCallback(async () => {
    const token = readToken();
    tokenRef.current = token;
    if (!token) {
      setState({ status: "anonymous" });
      return;
    }
    setState({ status: "loading" });
    try {
      const me = await client.call(api.me.get);
      setState({ status: "ready", me });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      if (e.status === 401) {
        tokenRef.current = null;
        writeToken(null);
        setState({ status: "anonymous" });
      } else {
        setState({ status: "error", message: e.message ?? "Couldn't load your account." });
      }
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const signIn = useCallback(
    (result: AuthResult) => {
      tokenRef.current = result.token;
      writeToken(result.token);
      qc.clear();
      setState({ status: "ready", me: result.user });
    },
    [qc],
  );

  const signOut = useCallback(async () => {
    try {
      if (tokenRef.current) await client.call(api.auth.logout);
    } catch {
      /* the session may already be gone */
    }
    tokenRef.current = null;
    writeToken(null);
    qc.clear();
    setState({ status: "anonymous" });
    router.replace("/login");
  }, [client, qc, router]);

  const value = useMemo<AuthContextValue>(
    () => ({ state, client, me: state.status === "ready" ? state.me : null, signIn, signOut, reload: () => void load() }),
    [state, client, signIn, signOut, load],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** The signed-in user; only call inside the console layout, which guarantees a session. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("useMe called without a session");
  return me;
}
