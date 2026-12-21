"use client";

import { api, type AuthResult } from "@nav/contracts";
import { ArrowRight, FlaskConical } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { CompassMark } from "@/components/logo";
import { Avatar, Button, Field, InlineError, Input, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/query";

type GoogleId = {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; auto_select?: boolean }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};

export default function LoginPage() {
  const { client, signIn, state } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [accounts, setAccounts] = useState<{ email: string; name: string; label: string }[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const gBtn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "ready") router.replace("/");
  }, [state.status, router]);

  useEffect(() => {
    if (!env.devLogin) return;
    client
      .call(api.auth.devAccounts)
      .then(setAccounts)
      .catch((e) => setAccountsError(errorMessage(e)));
  }, [client]);

  const finish = useCallback(
    (r: AuthResult) => {
      signIn(r);
      router.replace("/");
    },
    [signIn, router],
  );

  const devLogin = async (addr: string) => {
    setPending(addr);
    setError(null);
    try {
      finish(await client.call(api.auth.dev, { email: addr, client: "admin" }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  // Google Identity Services button.
  useEffect(() => {
    if (!gsiReady || !env.googleClientId || !gBtn.current) return;
    const g = (window as unknown as { google?: GoogleId }).google;
    if (!g) return;
    g.accounts.id.initialize({
      client_id: env.googleClientId,
      callback: async ({ credential }) => {
        setPending("google");
        setError(null);
        try {
          finish(await client.call(api.auth.google, { idToken: credential, client: "admin" }));
        } catch (e) {
          setError(errorMessage(e));
        } finally {
          setPending(null);
        }
      },
    });
    g.accounts.id.renderButton(gBtn.current, { theme: "outline", size: "large", width: 320, text: "signin_with", shape: "rectangular" });
  }, [gsiReady, client, finish]);

  const staffAccounts = accounts ?? [];

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {env.googleClientId && <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setGsiReady(true)} />}

      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-brand-ink text-white lg:flex lg:flex-col lg:justify-between lg:p-10">
        <CompassRose />
        <div className="relative flex items-center gap-2.5">
          <CompassMark size={32} />
          <span className="text-lg font-semibold tracking-[-0.01em]">Navigator</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Run the campus from one console.</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-[#B7C0DD]">
            Timetables, notices, marks, placement drives, approvals and hostel operations for NIT Kurukshetra — published once, delivered to every
            student’s phone.
          </p>
        </div>
        <p className="relative text-xs text-[#7D89AD]">Staff access only. Every change is signed in to your name and kept in the audit log.</p>
      </section>

      {/* Sign-in */}
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <CompassMark size={30} />
            <span className="text-lg font-semibold">Navigator</span>
          </div>
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Sign in to the console</h2>
          <p className="mt-1 text-[13px] text-muted">Use your institute Google account (@nitkkr.ac.in).</p>

          <div className="mt-6 flex flex-col gap-4">
            {error && <InlineError error={error} />}

            {env.googleClientId ? (
              <div className="min-h-11">
                <div ref={gBtn} />
                {!gsiReady && (
                  <div className="flex h-11 items-center gap-2 text-[13px] text-muted">
                    <Spinner /> Loading Google sign-in…
                  </div>
                )}
                {pending === "google" && (
                  <div className="mt-2 flex items-center gap-2 text-[13px] text-muted">
                    <Spinner /> Signing you in…
                  </div>
                )}
              </div>
            ) : (
              !env.devLogin && (
                <p className="rounded-[10px] border border-border bg-surface p-3 text-[13px] text-muted">
                  Google sign-in isn’t configured. Set <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>, or enable dev login with{" "}
                  <code>NEXT_PUBLIC_DEV_LOGIN=true</code>.
                </p>
              )
            )}

            {env.devLogin && (
              <div className="rounded-[12px] border border-dashed border-accent/60 bg-accent/[0.05] p-4">
                <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
                  <FlaskConical className="size-4 text-[#9a5b00] dark:text-accent" />
                  Development sign-in
                </div>
                {accountsError ? (
                  <p className="mb-3 text-[13px] text-danger">Couldn’t load seeded accounts: {accountsError}</p>
                ) : accounts == null ? (
                  <div className="mb-3 flex items-center gap-2 text-[13px] text-muted">
                    <Spinner /> Loading seeded accounts…
                  </div>
                ) : (
                  <div className="mb-3 flex max-h-[340px] flex-col gap-1 overflow-y-auto">
                    {staffAccounts.map((a) => (
                      <button
                        key={a.email}
                        onClick={() => devLogin(a.email)}
                        disabled={!!pending}
                        className="flex items-center gap-2.5 rounded-[8px] border border-transparent bg-surface px-2.5 py-2 text-left hover:border-border disabled:opacity-60"
                      >
                        <Avatar name={a.name} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{a.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {a.label} · {a.email}
                          </span>
                        </span>
                        {pending === a.email ? <Spinner /> : <ArrowRight className="size-4 text-muted" />}
                      </button>
                    ))}
                  </div>
                )}
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (email.trim()) void devLogin(email.trim());
                  }}
                >
                  <Field label="Or any seeded email" className="flex-1">
                    <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@nitkkr.ac.in" />
                  </Field>
                  <Button type="submit" variant="primary" pending={!!pending && pending === email.trim()} disabled={!email.trim() || !!pending}>
                    Sign in
                  </Button>
                </form>
              </div>
            )}
          </div>
          <p className="mt-8 text-xs text-muted">
            Need to check a notice or certificate?{" "}
            <a href="/verify" className="font-medium text-brand-text hover:underline">
              Verify it here
            </a>
            .
          </p>
        </div>
      </section>
    </div>
  );
}

/** Large, faint compass rose for the brand panel; only the north needle carries colour. */
function CompassRose() {
  return (
    <svg viewBox="0 0 400 400" className="pointer-events-none absolute -right-28 -bottom-28 size-[560px]" aria-hidden>
      <g fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="1">
        <circle cx="200" cy="200" r="190" />
        <circle cx="200" cy="200" r="150" strokeDasharray="2 6" />
        <circle cx="200" cy="200" r="100" />
        {Array.from({ length: 72 }).map((_, i) => {
          const a = (i * 5 * Math.PI) / 180;
          const r1 = i % 18 === 0 ? 168 : i % 2 === 0 ? 178 : 183;
          return <line key={i} x1={200 + Math.sin(a) * r1} y1={200 - Math.cos(a) * r1} x2={200 + Math.sin(a) * 190} y2={200 - Math.cos(a) * 190} />;
        })}
      </g>
      <path d="M200 200 L218 200 L200 370 L182 200 Z" fill="#fff" fillOpacity="0.08" />
      <path d="M30 200 L200 182 L370 200 L200 218 Z" fill="#fff" fillOpacity="0.05" />
      <path d="M200 30 L218 200 L182 200 Z" fill="#F5A524" fillOpacity="0.7" />
      <circle cx="200" cy="200" r="6" fill="#0B1430" stroke="#fff" strokeOpacity="0.4" />
    </svg>
  );
}
