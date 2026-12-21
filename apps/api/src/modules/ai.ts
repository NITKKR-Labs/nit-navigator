import { api, type ChatReply, type Citation, type ConversationView, type Endpoint } from "@nav/contracts";
import { campusDate, formatClock, hasRole } from "@nav/core";
import { and, eq, schema, sql } from "@nav/db";
import { chatCompletion, embeddingsConfigured, enqueue, env, llmConfigured, type ChatMessage, type ToolDef } from "@nav/server";
import { audit, requireActor, requireStaff, type Ctx } from "../context";
import { badRequest, forbidden, must, rateLimited } from "../http";
import { implement } from "../route";
import { retrieve, type Passage } from "../services/retrieval";
import { isoReq } from "../views";

/** Calls another endpoint's handler as the same user; set by the registry to avoid a circular import. */
let invokeEndpoint: (<E extends Endpoint>(endpoint: E, input: unknown, ctx: Ctx) => Promise<unknown>) | null = null;
export function setInvoker(fn: typeof invokeEndpoint) {
  invokeEndpoint = fn;
}
async function call(endpoint: Endpoint, input: unknown, ctx: Ctx) {
  if (!invokeEndpoint) throw new Error("AI invoker not set");
  return invokeEndpoint(endpoint, input, ctx);
}

const TOOLS: ToolDef[] = [
  { type: "function", function: { name: "my_attendance", description: "The student's attendance per course, with how many classes they can skip or must attend to stay above the minimum.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "my_timetable", description: "The user's classes on a date (YYYY-MM-DD). Defaults to today.", parameters: { type: "object", properties: { date: { type: "string" } } } } },
  { type: "function", function: { name: "my_grades", description: "Published grades, SGPA per semester and CGPA.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "my_courses", description: "Courses the user is enrolled in or teaching, with assessments.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "placement_drives", description: "Open and recent placement drives with the student's eligibility and application status.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "interview_experiences", description: "Interview experiences shared by seniors, optionally for a company name.", parameters: { type: "object", properties: { company: { type: "string" } } } } },
  { type: "function", function: { name: "find_room", description: "Find a room or building on campus by name or code.", parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } } },
  { type: "function", function: { name: "faculty_status", description: "Where a faculty member is right now and their office hours.", parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } } },
  { type: "function", function: { name: "upcoming_events", description: "Upcoming campus events.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "search_knowledge", description: "Search notices, syllabus, course notes, policies and placement documents.", parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } } },
];

/** Run a tool as the asking user and return a compact JSON-able summary. */
async function runTool(name: string, args: Record<string, unknown>, ctx: Ctx, mode: "academic" | "placement", passages: Passage[]): Promise<unknown> {
  const a = requireActor(ctx);
  switch (name) {
    case "my_attendance":
      return call(api.attendance.mine, {}, ctx);
    case "my_timetable": {
      const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : campusDate();
      const r = (await call(api.timetable.day, { date }, ctx)) as { classes: { course: { code: string; name: string }; startTime: string; endTime: string; status: string; room: { code: string; building: string } | null }[] };
      return { date, classes: r.classes.map((c) => ({ course: `${c.course.code} ${c.course.name}`, time: `${formatClock(c.startTime)}–${formatClock(c.endTime)}`, status: c.status, room: c.room ? `${c.room.code}, ${c.room.building}` : null })) };
    }
    case "my_grades":
      return call(api.grades.mine, {}, ctx);
    case "my_courses": {
      const r = (await call(api.courses.mine, {}, ctx)) as { offeringId: string; course: { code: string; name: string; credits: number }; faculty: { name: string }[] }[];
      return r.map((c) => ({ code: c.course.code, name: c.course.name, credits: c.course.credits, faculty: c.faculty.map((f) => f.name) }));
    }
    case "placement_drives": {
      const r = (await call(api.placement.drives, {}, ctx)) as { company: { name: string }; title: string; kind: string; ctcLpa: number | null; stipendMonthly: number | null; status: string; applyBy: string; eligibility: { eligible: boolean; reasons: string[] } | null; myApplication: { status: string } | null }[];
      return r.slice(0, 15).map((d) => ({ company: d.company.name, role: d.title, kind: d.kind, ctcLpa: d.ctcLpa, stipend: d.stipendMonthly, status: d.status, applyBy: d.applyBy, eligible: d.eligibility?.eligible, reasons: d.eligibility?.reasons, myApplication: d.myApplication?.status ?? null }));
    }
    case "interview_experiences": {
      const companies = (await call(api.placement.companies, { q: typeof args.company === "string" ? args.company : undefined }, ctx)) as { id: string }[];
      const r = (await call(api.placement.experiences, { companyId: typeof args.company === "string" ? companies[0]?.id : undefined, limit: 5 }, ctx)) as { company: { name: string }; year: number; role: string; verdict: string; body: string; rounds: { name: string; details: string }[] }[];
      return r.map((e) => ({ company: e.company.name, year: e.year, role: e.role, verdict: e.verdict, rounds: e.rounds, summary: e.body.slice(0, 1200) }));
    }
    case "find_room":
      return call(api.map.search, { q: String(args.query ?? "").slice(0, 60) || "a" }, ctx);
    case "faculty_status": {
      const r = (await call(api.faculty.list, { q: String(args.name ?? "").slice(0, 60) }, ctx)) as { user: { name: string }; status: string; cabin: string | null; officeHours: string | null; note: string | null; teachingNow: unknown }[];
      return r.slice(0, 5).map((f) => ({ name: f.user.name, status: f.status, cabin: f.cabin, officeHours: f.officeHours, note: f.note, teachingNow: f.teachingNow }));
    }
    case "upcoming_events": {
      const r = (await call(api.events.list, { limit: 10 }, ctx)) as { title: string; startsAt: string; venue: string | null; club: { name: string } | null }[];
      return r.map((e) => ({ title: e.title, startsAt: e.startsAt, venue: e.venue, club: e.club?.name ?? null }));
    }
    case "search_knowledge": {
      const found = await retrieve(ctx.db, a, String(args.query ?? ""), { k: 5, mode });
      for (const p of found) if (!passages.some((x) => x.chunkId === p.chunkId)) passages.push(p);
      return found.map((p) => ({ ref: passages.findIndex((x) => x.chunkId === p.chunkId) + 1, title: p.title, text: p.snippet }));
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

function systemPrompt(name: string, mode: "academic" | "placement", isStudent: boolean) {
  return [
    `You are Navigator, the campus assistant for NIT Kurukshetra. You are talking to ${name}${isStudent ? ", a student" : ""}.`,
    mode === "placement"
      ? "Mode: placement. Help with drives, eligibility, applications, resumes and interview preparation."
      : "Mode: academic. Help with classes, attendance, grades, courses, notices, and campus life.",
    "Use the tools for anything personal (attendance, timetable, grades, applications). Never guess personal numbers.",
    "For rules, deadlines and policies, rely on the numbered sources. Cite them inline like [1] or [2]. If the sources don't answer it, say you couldn't find it and suggest who to ask.",
    "Be concise and practical. Use short paragraphs or bullets. Times are IST. Today is " + campusDate() + ".",
  ].join("\n");
}

const STOP = new Set("about after also and any are can could does for from have how into its just may might more most much must not off our out over should some such than that the their them then there these they this those through under was were what when where which while who why will with would your you".split(" "));

/** Content words of a question, lightly stemmed, for judging how on-topic a passage is. */
function keywords(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, ""));
}

/**
 * Rank fusion scores are flat, so re-rank by the question's words, each weighted by how rare it is
 * among the candidates ("attendance" in one passage beats "rule" in five), and keep the clear winners.
 */
function onTopic(question: string, passages: Passage[]): Passage[] {
  const words = keywords(question);
  const hays = passages.map((p) => (p.title + " " + p.snippet).toLowerCase());
  const df = new Map(words.map((w) => [w, hays.filter((h) => h.includes(w)).length]));
  const score = (h: string) => words.reduce((t, w) => t + (h.includes(w) ? 1 / df.get(w)! : 0), 0);
  const scored = passages.map((p, i) => ({ p, s: score(hays[i]!) }));
  const best = Math.max(0, ...scored.map((x) => x.s));
  if (best === 0) return passages.slice(0, 1);
  return scored.filter((x) => x.s >= best * 0.75).map((x) => x.p).slice(0, 3);
}

function searchOnlyAnswer(shown: Passage[]): string {
  if (!shown.length) return "I couldn't find anything about that in notices, course material or policies. Try different words, or ask your faculty advisor or the department office.";
  const body = (p: Passage) => (p.snippet.startsWith(p.title) ? p.snippet.slice(p.title.length).trimStart() : p.snippet);
  return ["Here's what I found (AI answers are off on this server, so these are the closest matches):", ...shown.map((p, i) => `\n[${i + 1}] ${p.title}\n${body(p)}`)].join("\n");
}

async function usedToday(ctx: Ctx, userId: string): Promise<number> {
  const [r] = await ctx.db.execute<{ n: number }>(sql`
    select count(*)::int as n from ai_conversations c, jsonb_array_elements(c.turns) t
    where c.user_id = ${userId} and t->>'role' = 'user' and (t->>'at')::timestamptz >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`);
  return r?.n ?? 0;
}

function conversationView(c: typeof schema.aiConversations.$inferSelect): ConversationView {
  return { id: c.id, mode: c.mode, title: c.title, turns: c.turns, updatedAt: isoReq(c.updatedAt) };
}

export const aiModule = [
  implement(api.ai.status, async (_input, ctx) => {
    const a = requireActor(ctx);
    return {
      llm: llmConfigured(),
      embeddings: embeddingsConfigured(),
      model: llmConfigured() ? env().LLM_MODEL : null,
      remainingToday: Math.max(0, env().AI_DAILY_LIMIT_PER_USER - (await usedToday(ctx, a.id))),
    };
  }),

  implement(api.ai.chat, async (input, ctx) => {
    const a = requireActor(ctx);
    if ((await usedToday(ctx, a.id)) >= env().AI_DAILY_LIMIT_PER_USER) throw rateLimited("You've reached today's assistant limit. It resets at midnight.");
    let convo: typeof schema.aiConversations.$inferSelect | undefined;
    if (input.conversationId) {
      [convo] = await ctx.db
        .select()
        .from(schema.aiConversations)
        .where(and(eq(schema.aiConversations.id, input.conversationId), eq(schema.aiConversations.userId, a.id)))
        .limit(1);
      if (!convo) throw badRequest("That conversation no longer exists.");
    }
    const mode = convo?.mode ?? input.mode;
    const history = convo?.turns.slice(-8) ?? [];
    const passages = await retrieve(ctx.db, a, input.message, { k: 6, mode });
    const toolsUsed: string[] = [];
    let answer: string;
    let engine: ChatReply["engine"] = "search";

    if (llmConfigured()) {
      engine = "llm";
      const sources = () => passages.map((p, i) => `[${i + 1}] ${p.title}\n${p.snippet}`).join("\n\n");
      const messages: ChatMessage[] = [
        { role: "system", content: systemPrompt(a.name, mode, a.roles.some((g) => g.role === "student")) },
        ...history.map((t): ChatMessage => (t.role === "user" ? { role: "user", content: t.content } : { role: "assistant", content: t.content })),
        { role: "user", content: `${input.message}\n\n---\nSources:\n${sources() || "(none found)"}` },
      ];
      answer = "";
      try {
        for (let round = 0; round < 4; round++) {
          const res = await chatCompletion({ messages, tools: TOOLS });
          if (!res.toolCalls.length) {
            answer = res.content?.trim() || "I couldn't come up with an answer. Try rephrasing.";
            break;
          }
          messages.push({ role: "assistant", content: res.content, tool_calls: res.toolCalls });
          for (const tc of res.toolCalls) {
            toolsUsed.push(tc.function.name);
            let args: Record<string, unknown> = {};
            try {
              args = JSON.parse(tc.function.arguments || "{}");
            } catch {
              /* ignore malformed args */
            }
            let result: unknown;
            try {
              result = await runTool(tc.function.name, args, ctx, mode, passages);
            } catch (err) {
              result = { error: err instanceof Error ? err.message : "Tool failed" };
            }
            messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result).slice(0, 12000) });
          }
        }
        if (!answer) answer = "That took too many steps. Try asking something more specific.";
      } catch (err) {
        engine = "search";
        answer = searchOnlyAnswer(onTopic(input.message, passages));
        console.error("[ai] LLM error, falling back to search:", err instanceof Error ? err.message : err);
      }
    } else {
      answer = searchOnlyAnswer(onTopic(input.message, passages));
    }

    const cited = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]) - 1));
    const citations: Citation[] = (engine === "search" ? onTopic(input.message, passages) : passages.filter((_, i) => cited.has(i)))
      .slice(0, 6)
      .map(({ sourceId, title, url, snippet }) => ({ sourceId, title, url, snippet }));
    const now = new Date().toISOString();
    const turns = [...(convo?.turns ?? []), { role: "user" as const, content: input.message, at: now }, { role: "assistant" as const, content: answer, citations, at: now }];
    let conversationId = convo?.id;
    if (convo) {
      await ctx.db.update(schema.aiConversations).set({ turns, updatedAt: new Date() }).where(eq(schema.aiConversations.id, convo.id));
    } else {
      const [c] = await ctx.db.insert(schema.aiConversations).values({ userId: a.id, mode, title: input.message.slice(0, 80), turns }).returning();
      conversationId = must(c).id;
    }
    return { conversationId: must(conversationId), answer, citations, toolsUsed: [...new Set(toolsUsed)], mode, engine };
  }),

  implement(api.ai.conversations, async (_input, ctx) => {
    const a = requireActor(ctx);
    const rows = await ctx.db.select().from(schema.aiConversations).where(eq(schema.aiConversations.userId, a.id)).orderBy(sql`${schema.aiConversations.updatedAt} desc`).limit(50);
    return rows.map(conversationView);
  }),

  implement(api.ai.conversation, async (input, ctx) => {
    const a = requireActor(ctx);
    const [c] = await ctx.db.select().from(schema.aiConversations).where(and(eq(schema.aiConversations.id, input.id), eq(schema.aiConversations.userId, a.id))).limit(1);
    return conversationView(must(c, "Conversation"));
  }),

  implement(api.ai.deleteConversation, async (input, ctx) => {
    const a = requireActor(ctx);
    await ctx.db.delete(schema.aiConversations).where(and(eq(schema.aiConversations.id, input.id), eq(schema.aiConversations.userId, a.id)));
    return { ok: true };
  }),

  implement(api.ai.sources, async (_input, ctx) => {
    requireStaff(ctx);
    const rows = await ctx.db.execute<{ id: string; kind: string; ref_id: string | null; title: string; url: string | null; status: "pending" | "indexed" | "failed"; error: string | null; n: number; indexed_at: Date | null; created_at: Date }>(sql`
      select s.id, s.kind::text, s.ref_id, s.title, s.url, s.status, s.error, s.indexed_at, s.created_at,
             (select count(*) from ai_chunks c where c.source_id = s.id)::int as n
      from ai_sources s order by s.created_at desc limit 500`);
    return rows.map((r) => ({ id: r.id, kind: r.kind, refId: r.ref_id, title: r.title, url: r.url, status: r.status, error: r.error, chunkCount: r.n, indexedAt: r.indexed_at ? isoReq(r.indexed_at) : null, createdAt: isoReq(r.created_at) }));
  }),

  implement(api.ai.addSource, async (input, ctx) => {
    const a = requireStaff(ctx);
    if (!hasRole(a, ["super_admin", "dept_admin", "placement_coordinator"])) throw forbidden("Admins and the placement cell manage the assistant's knowledge.");
    const [s] = await ctx.db.transaction(async (tx) => {
      const r = await tx
        .insert(schema.aiSources)
        .values({
          kind: input.fileId ? "file" : input.kind,
          refId: input.fileId ?? null,
          title: input.title,
          url: input.url ?? null,
          content: input.text ?? null,
          audience: input.audience.map((x) => ({ scopeType: x.scopeType, scopeId: x.scopeId ?? null, scopeKey: x.scopeKey ?? null })),
        })
        .returning();
      await enqueue(tx, "ai.index", { sourceId: must(r[0]).id });
      await audit(tx, a, "ai.source.add", "ai_source", must(r[0]).id, { title: input.title });
      return r;
    });
    const src = must(s);
    return { id: src.id, kind: src.kind, refId: src.refId, title: src.title, url: src.url, status: src.status, error: null, chunkCount: 0, indexedAt: null, createdAt: isoReq(src.createdAt) };
  }),

  implement(api.ai.reindex, async (input, ctx) => {
    const a = requireStaff(ctx);
    await ctx.db.transaction(async (tx) => {
      await tx.update(schema.aiSources).set({ status: "pending", error: null }).where(eq(schema.aiSources.id, input.id));
      await enqueue(tx, "ai.index", { sourceId: input.id });
      await audit(tx, a, "ai.source.reindex", "ai_source", input.id);
    });
    return { ok: true };
  }),

  implement(api.ai.deleteSource, async (input, ctx) => {
    const a = requireStaff(ctx);
    if (!hasRole(a, ["super_admin", "dept_admin", "placement_coordinator"])) throw forbidden();
    await ctx.db.delete(schema.aiSources).where(eq(schema.aiSources.id, input.id));
    await audit(ctx.db, a, "ai.source.delete", "ai_source", input.id);
    return { ok: true };
  }),
];
