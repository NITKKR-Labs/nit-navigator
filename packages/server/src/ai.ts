import { env } from "./env";

/** Minimal OpenAI-compatible client (works with Routstr, OpenRouter, Ollama, vLLM, OpenAI). */

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export type ToolDef = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export function llmConfigured(): boolean {
  const e = env();
  return Boolean(e.LLM_BASE_URL && e.LLM_MODEL);
}

export function embeddingsConfigured(): boolean {
  const e = env();
  return Boolean(e.EMBEDDING_BASE_URL && e.EMBEDDING_MODEL);
}

function url(base: string, p: string) {
  return `${base.replace(/\/+$/, "")}${p}`;
}

export async function chatCompletion(opts: {
  messages: ChatMessage[];
  tools?: ToolDef[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<{ content: string | null; toolCalls: ToolCall[] }> {
  const e = env();
  const res = await fetch(url(e.LLM_BASE_URL, "/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(e.LLM_API_KEY ? { Authorization: `Bearer ${e.LLM_API_KEY}` } : {}),
    },
    body: JSON.stringify({
      model: e.LLM_MODEL,
      messages: opts.messages,
      tools: opts.tools?.length ? opts.tools : undefined,
      temperature: opts.temperature ?? 0.2,
      max_tokens: opts.maxTokens ?? 900,
    }),
    signal: opts.signal ?? AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`LLM request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
  };
  const msg = json.choices?.[0]?.message;
  return { content: msg?.content ?? null, toolCalls: msg?.tool_calls ?? [] };
}

export async function embed(texts: string[]): Promise<number[][]> {
  const e = env();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32);
    const res = await fetch(url(e.EMBEDDING_BASE_URL, "/embeddings"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(e.EMBEDDING_API_KEY ? { Authorization: `Bearer ${e.EMBEDDING_API_KEY}` } : {}),
      },
      body: JSON.stringify({ model: e.EMBEDDING_MODEL, input: batch }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Embedding request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { data: { embedding: number[]; index: number }[] };
    const sorted = [...json.data].sort((a, b) => a.index - b.index);
    out.push(...sorted.map((d) => d.embedding));
  }
  return out;
}

/** pgvector literal for a query embedding. */
export function vectorLiteral(v: number[]): string {
  return `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(7) : "0")).join(",")}]`;
}
