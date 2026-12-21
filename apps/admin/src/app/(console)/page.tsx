"use client";

import { api, type AdminStats } from "@nav/contracts";
import { campusDate } from "@nav/core";
import clsx from "clsx";
import { ArrowUpRight, Flag, Megaphone, ClipboardList } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Pill, StatusPill, QueryState } from "@/components/ui";
import { useMe } from "@/lib/auth";
import { fmtDateTime, fmtDay, fmtNumber, fmtPct, fmtRelative, humanize } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useApi } from "@/lib/query";
import { firstName } from "@nav/core";

export default function OverviewPage() {
  const me = useMe();
  // The API decides who may read campus stats; hide the grid quietly when it says no.
  const stats = useApi(api.admin.stats, undefined);
  const showStats = !(stats.isError && stats.error.code === "forbidden");
  const queue = useApi(api.requests.queue, can.requests(me) ? {} : null);
  const notices = useApi(api.notices.list, { limit: 6 });
  const reports = useApi(api.reports.list, can.moderation(me) ? { status: "open" } : null);
  const today = campusDate();
  const first = firstName(me.name);

  return (
    <>
      <PageHeader title={`Good ${greeting()}, ${first}`} description={`${fmtDay(today)} · campus time`} />

      {showStats && (
        <section className="mb-6">
          {stats.isPending ? (
            <Card>
              <LoadingBlock />
            </Card>
          ) : stats.isError ? (
            <Card>
              <ErrorState error={stats.error} onRetry={() => void stats.refetch()} compact />
            </Card>
          ) : (
            <StatGrid s={stats.data} />
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {can.requests(me) && (
          <Card className="min-w-0">
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <ClipboardList className="size-4 text-muted" /> Waiting for your decision
                </span>
              }
              actions={<MoreLink href="/requests">Open queue</MoreLink>}
            />
            <QueryState query={queue} compact>
              {(rows) => {
                const pending = rows.filter((r) => r.canDecide);
                return pending.length === 0 ? (
                  <EmptyState compact title="Queue is clear" body="New requests from students land here when your step comes up." />
                ) : (
                  <ul>
                    {pending.slice(0, 6).map((r) => (
                      <li key={r.id} className="border-b border-border/70 last:border-0">
                        <Link href={`/requests?id=${r.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-fg/[0.025]">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium">{r.type.name}</div>
                            <div className="truncate text-xs text-muted">
                              {r.requester.name}
                              {r.requester.rollNo ? ` · ${r.requester.rollNo}` : ""} · step {r.currentStep + 1} of {r.steps.length}
                            </div>
                          </div>
                          <span className="text-xs text-muted">{fmtRelative(r.createdAt)}</span>
                        </Link>
                      </li>
                    ))}
                    {pending.length > 6 && <li className="px-4 py-2 text-xs text-muted">+{pending.length - 6} more in the queue</li>}
                  </ul>
                );
              }}
            </QueryState>
          </Card>
        )}

        <div className="flex min-w-0 flex-col gap-5">
          {can.moderation(me) && (
            <Card>
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <Flag className="size-4 text-muted" /> Community reports
                  </span>
                }
                actions={<MoreLink href="/moderation">Review</MoreLink>}
              />
              <div className="flex items-baseline gap-2 px-4 py-4">
                {reports.isPending ? (
                  <span className="text-[13px] text-muted">Loading…</span>
                ) : reports.isError ? (
                  <span className="text-[13px] text-danger">{reports.error.message}</span>
                ) : (
                  <>
                    <span className={clsx("text-3xl font-semibold tabular-nums", reports.data.length > 0 && "text-danger")}>{reports.data.length}</span>
                    <span className="text-[13px] text-muted">{reports.data.length === 1 ? "open report" : "open reports"} waiting for review</span>
                  </>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Megaphone className="size-4 text-muted" /> Recent notices
                </span>
              }
              actions={can.notices(me) ? <MoreLink href="/notices">All notices</MoreLink> : undefined}
            />
            <QueryState query={notices} compact>
              {(page) =>
                page.items.length === 0 ? (
                  <EmptyState compact title="No notices yet" body="Publish one from Notices → New notice." />
                ) : (
                  <ul>
                    {page.items.map((n) => (
                      <li key={n.id} className="border-b border-border/70 last:border-0">
                        <Link href={`/notices/${n.id}`} className="flex items-start gap-3 px-4 py-2.5 hover:bg-fg/[0.025]">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {n.pinned && <Pill tone="accent">Pinned</Pill>}
                              <span className="truncate text-[13px] font-medium">{n.title}</span>
                            </div>
                            <div className="truncate text-xs text-muted">
                              {n.issuer.label} · {fmtDateTime(n.publishedAt)}
                            </div>
                          </div>
                          {n.withdrawnAt ? <StatusPill status="withdrawn" /> : <Pill>{humanize(n.category)}</Pill>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )
              }
            </QueryState>
          </Card>
        </div>
      </div>
    </>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-brand-text hover:underline">
      {children}
      <ArrowUpRight className="size-3.5" />
    </Link>
  );
}

/**
 * KPI grid. Attention metrics (pending/overdue requests, open reports, open complaints) get an
 * amber or red edge when non-zero so the eye lands on what needs action.
 */
function StatGrid({ s }: { s: AdminStats }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-border bg-border sm:grid-cols-3">
      <Kpi label="Students" value={fmtNumber(s.users.students)} sub={`${fmtNumber(s.users.faculty)} faculty · ${fmtNumber(s.users.staff)} staff`} href="/users" />
      <Kpi label="Active in last 7 days" value={fmtNumber(s.users.activeLast7d)} sub="people who opened the app" />
      <Kpi
        label="Average attendance"
        value={fmtPct(s.academics.avgAttendancePct)}
        sub={`${fmtNumber(s.academics.attendanceSessionsThisWeek)} sessions this week · ${fmtNumber(s.academics.offerings)} offerings`}
        href="/offerings"
        tone={s.academics.avgAttendancePct != null && s.academics.avgAttendancePct < 75 ? "warn" : undefined}
      />
      <Kpi
        label="Requests pending"
        value={fmtNumber(s.requests.pending)}
        sub={s.requests.overdue > 0 ? `${fmtNumber(s.requests.overdue)} past SLA` : "none past SLA"}
        href="/requests"
        tone={s.requests.overdue > 0 ? "danger" : s.requests.pending > 0 ? "warn" : undefined}
      />
      <Kpi
        label="Placement"
        value={fmtNumber(s.placement.offers)}
        sub={`offers · ${fmtNumber(s.placement.openDrives)} open drives · ${fmtNumber(s.placement.applications)} applications`}
        href="/placement"
      />
      <Kpi label="Upcoming events" value={fmtNumber(s.events.upcoming)} sub={`${fmtNumber(s.notices.last30d)} notices in 30 days`} href="/events" />
      <Kpi
        label="Open reports"
        value={fmtNumber(s.community.openReports)}
        sub={`${fmtNumber(s.community.messagesLast7d)} messages this week`}
        href="/moderation"
        tone={s.community.openReports > 0 ? "danger" : undefined}
      />
      <Kpi label="Hostel complaints" value={fmtNumber(s.complaints.open)} sub="open" href="/hostel/complaints" tone={s.complaints.open > 0 ? "warn" : undefined} />
      <Kpi label="Grievances" value={fmtNumber(s.grievances.open)} sub="open" href="/grievances" tone={s.grievances.open > 0 ? "warn" : undefined} className="col-span-2 sm:col-span-1" />
    </div>
  );
}

function Kpi({ label, value, sub, href, tone, className }: { label: string; value: string; sub?: string; href?: string; tone?: "warn" | "danger"; className?: string }) {
  const body = (
    <div className={clsx("relative h-full bg-surface px-4 py-3.5", href && "transition-colors hover:bg-bg")}>
      {tone && <span className={clsx("absolute top-0 left-0 h-full w-[3px]", tone === "danger" ? "bg-danger" : "bg-accent")} />}
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {sub && <div className="mt-1.5 text-[11.5px] leading-snug text-muted">{sub}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className={clsx("block", className)}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
