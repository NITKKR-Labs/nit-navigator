import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Drives the assistant against a fake OpenAI-compatible server: the "model" first asks for the
 * my_attendance tool, then answers using the tool result and a cited source.
 */
let server: Server;
const seen: { tools: string[]; toolResult: string | null } = { tools: [], toolResult: null };

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = JSON.parse(body) as { messages: { role: string; content: string | null; tool_call_id?: string }[]; tools?: { function: { name: string } }[] };
      seen.tools = (json.tools ?? []).map((t) => t.function.name);
      const toolMsg = json.messages.find((m) => m.role === "tool");
      res.setHeader("content-type", "application/json");
      if (!toolMsg) {
        res.end(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "my_attendance", arguments: "{}" } }] } }] }));
      } else {
        seen.toolResult = toolMsg.content;
        res.end(JSON.stringify({ choices: [{ message: { content: "You're below 75% in HS-401. Condonation is possible down to 65% for medical reasons [1]." } }] }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(4077, r));
  process.env.LLM_BASE_URL = "http://localhost:4077/v1";
  process.env.LLM_MODEL = "fake-model";
});

afterAll(() => {
  server.close();
});

describe("assistant with a model", () => {
  it("calls user-scoped tools and cites sources", async () => {
    const { resetEnvCache } = await import("@nav/server");
    resetEnvCache();
    const { createApp } = await import("../src/app");
    const { createDb } = await import("@nav/db");
    const { api, createClient } = await import("@nav/contracts");
    const { db, client: pg } = createDb(process.env.DATABASE_URL, { max: 3 });
    const { app } = createApp({ db });
    const appFetch = ((input: string | URL | Request, init?: RequestInit) => app.request(String(input), init)) as typeof fetch;
    const anon = createClient({ baseUrl: "http://localhost:4000", fetch: appFetch });
    const { token } = await anon.call(api.auth.dev, { email: "aarav@nitkkr.ac.in", client: "mobile" });
    const c = createClient({ baseUrl: "http://localhost:4000", fetch: appFetch, getToken: () => token });

    const reply = await c.call(api.ai.chat, { message: "Am I safe in attendance? Can it be condoned?" });
    expect(reply.engine).toBe("llm");
    expect(reply.toolsUsed).toEqual(["my_attendance"]);
    expect(seen.tools).toContain("search_knowledge");
    expect(seen.toolResult).toContain("HS-401"); // the tool ran as Aarav and saw his own courses
    expect(reply.answer).toMatch(/\[1\]/);
    expect(reply.citations.length).toBe(1);
    const status = await c.call(api.ai.status);
    expect(status.llm).toBe(true);
    await pg.end();
  });
});
