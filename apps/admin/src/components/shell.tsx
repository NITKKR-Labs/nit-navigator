"use client";

import { ROLE_LABELS } from "@nav/core";
import clsx from "clsx";
import { ChevronDown, LogOut, Menu as MenuIcon, Search, ShieldAlert, RotateCw, X, ExternalLink } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { env } from "@/lib/env";
import { CompassMark, Wordmark } from "./logo";
import { isActive, visibleNav, type NavItem } from "./nav";
import { Menu, MenuItem } from "./overlay";
import { Avatar, Button, LoadingBlock } from "./ui";

/** Guards the console: loading → login redirect → staff-only screen → shell. */
export function ConsoleGate({ children }: { children: ReactNode }) {
  const { state, signOut, reload } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "anonymous")
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Opening the console…" />
      </div>
    );

  if (state.status === "error")
    return (
      <CenteredCard>
        <h1 className="text-lg font-semibold">Can’t reach Navigator</h1>
        <p className="mt-1.5 text-[13px] text-muted">{state.message}</p>
        <p className="mt-1 text-xs text-muted">API: {env.apiUrl}</p>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" icon={RotateCw} onClick={reload}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </CenteredCard>
    );

  if (!state.me.isStaff)
    return (
      <CenteredCard>
        <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-accent/15">
          <ShieldAlert className="size-5 text-[#9a5b00] dark:text-accent" />
        </div>
        <h1 className="text-lg font-semibold">This console is for staff</h1>
        <p className="mt-1.5 text-[13px] text-muted">
          You’re signed in as <b className="text-fg">{state.me.email}</b>, which doesn’t have a staff role. Students can use the Navigator app on
          their phone. If you should have access, ask the department admin to grant you a role.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" icon={LogOut} onClick={() => void signOut()}>
            Sign in with another account
          </Button>
          <Link href="/verify" className="inline-flex h-9 items-center px-3 text-sm font-medium text-brand-text hover:underline">
            Verify a document
          </Link>
        </div>
      </CenteredCard>
    );

  return <Shell>{children}</Shell>;
}

function CenteredCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6">
      <div className="mb-6">
        <Wordmark sub="Staff console" />
      </div>
      <div className="w-full max-w-md rounded-[12px] border border-border bg-surface p-6">{children}</div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const { me } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const groups = useMemo(() => (me ? visibleNav(me) : []), [me]);

  useEffect(() => setMobileOpen(false), [pathname]);

  const sidebar = (
    <nav className="flex h-full flex-col bg-sidebar text-[#C9D1EA]" aria-label="Console">
      <div className="flex h-14 items-center px-4 text-white">
        <Link href="/" className="rounded-md">
          <Wordmark sub="NIT Kurukshetra · Staff" />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-2.5 pb-6">
        {groups.map((g, gi) => (
          <div key={gi} className="mt-4 first:mt-1">
            {g.label && <div className="px-2.5 pb-1 text-[11px] font-medium text-[#7D89AD]">{g.label}</div>}
            {g.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "relative flex h-8 items-center gap-2.5 rounded-[7px] px-2.5 text-[13px] font-medium transition-colors",
                    active ? "bg-white/[0.09] text-white" : "hover:bg-white/[0.05] hover:text-white",
                  )}
                >
                  {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-accent" />}
                  <item.icon className={clsx("size-4", active ? "text-accent" : "opacity-70")} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen overflow-x-clip lg:pl-[232px]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[232px] lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-brand-ink/50" onClick={() => setMobileOpen(false)} />
          <div className="anim-drawer absolute inset-y-0 left-0 w-[260px]">{sidebar}</div>
          <button className="absolute top-3 left-[270px] rounded-full bg-surface p-1.5" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X className="size-4" />
          </button>
        </div>
      )}
      <TopBar onMenu={() => setMobileOpen(true)} />
      <main className="mx-auto max-w-[1440px] min-w-0 px-4 pt-5 pb-16 sm:px-6">{children}</main>
    </div>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { me, signOut } = useAuth();
  const roles = useMemo(() => [...new Set(me?.roles.map((r) => r.role) ?? [])], [me]);
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur sm:px-6">
      <button className="rounded p-1.5 text-muted hover:text-fg lg:hidden" onClick={onMenu} aria-label="Open menu">
        <MenuIcon className="size-5" />
      </button>
      <span className="lg:hidden">
        <CompassMark size={24} />
      </span>
      <JumpTo />
      <div className="flex-1" />
      {me && (
        <Menu
          trigger={(toggle) => (
            <button onClick={toggle} className="flex items-center gap-2 rounded-[8px] py-1 pr-1.5 pl-1 hover:bg-fg/5">
              <Avatar name={me.name} url={me.avatarUrl} size={28} />
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-[13px] font-medium">{me.name}</span>
                <span className="block text-[11px] text-muted">{roles[0] ? ROLE_LABELS[roles[0]] : "Staff"}</span>
              </span>
              <ChevronDown className="size-4 text-muted" />
            </button>
          )}
        >
          {(close) => (
            <div className="w-64">
              <div className="border-b border-border px-2.5 pt-1.5 pb-2.5">
                <div className="text-[13px] font-medium">{me.name}</div>
                <div className="truncate text-xs text-muted">{me.email}</div>
                <div className="mt-2 flex flex-col gap-1">
                  {me.roles
                    .filter((r) => r.role !== "student")
                    .map((r) => (
                      <div key={r.id} className="text-xs">
                        <span className="font-medium">{ROLE_LABELS[r.role]}</span>
                        {r.scopeType !== "institute" && <span className="text-muted"> · {r.scopeLabel ?? r.scopeType}</span>}
                      </div>
                    ))}
                </div>
              </div>
              <div className="pt-1">
                <MenuItem
                  icon={ExternalLink}
                  onClick={() => {
                    close();
                    window.open("/verify", "_self");
                  }}
                >
                  Verify a document
                </MenuItem>
                <MenuItem
                  icon={LogOut}
                  onClick={() => {
                    close();
                    void signOut();
                  }}
                >
                  Sign out
                </MenuItem>
              </div>
            </div>
          )}
        </Menu>
      )}
    </header>
  );
}

/** Top-bar search: jump to any console page the user can open. Press "/" to focus. */
function JumpTo() {
  const { me } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const items: (NavItem & { group: string })[] = useMemo(
    () => (me ? visibleNav(me).flatMap((g) => g.items.map((i) => ({ ...i, group: g.label || "Console" }))) : []),
    [me],
  );
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return items;
    return items.filter((i) => `${i.label} ${i.group} ${i.keywords ?? ""}`.toLowerCase().includes(t));
  }, [items, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    router.push(href);
    setQ("");
    setOpen(false);
    input.current?.blur();
  };

  return (
    <div className="relative w-full max-w-sm">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setHi(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter" && results[hi]) go(results[hi].href);
          else if (e.key === "Escape") input.current?.blur();
        }}
        placeholder="Jump to…"
        aria-label="Jump to a page"
        className="h-9 w-full rounded-[8px] border border-border bg-surface pr-8 pl-8 text-sm placeholder:text-muted/80 focus:border-brand-text focus:ring-2 focus:ring-brand/20 focus:outline-none"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted sm:block">/</kbd>
      {open && results.length > 0 && (
        <div className="anim-pop absolute top-full right-0 left-0 z-50 mt-1.5 max-h-80 overflow-y-auto rounded-[10px] border border-border bg-surface p-1 shadow-xl shadow-black/15">
          {results.map((r, i) => (
            <button
              key={r.href}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => go(r.href)}
              className={clsx("flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-left text-[13px]", i === hi && "bg-fg/5")}
            >
              <r.icon className="size-4 text-muted" />
              <span className="flex-1">{r.label}</span>
              <span className="text-[11px] text-muted">{r.group}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
