import type { Citation } from "@nav/contracts";
import { sql, type DbOrTx } from "@nav/db";
import { embed, embeddingsConfigured, vectorLiteral } from "@nav/server";
import type { SessionActor } from "../context";

export type Passage = Citation & { chunkId: number; score: number };

/** ai_sources visible to the actor: empty audience = everyone; otherwise any matching tag. */
export function sourceVisibleTo(a: SessionActor) {
  return sql`(
    jsonb_array_length(s.audience) = 0 or exists (
      select 1 from jsonb_array_elements(s.audience) t where
        t->>'scopeType' = 'institute'
        or (t->>'scopeType' = 'department' and t->>'scopeId' = ${a.departmentId ?? ""})
        or (t->>'scopeType' = 'program' and t->>'scopeId' = ${a.programId ?? ""})
        or (t->>'scopeType' = 'batch' and t->>'scopeId' = ${a.batchId ?? ""})
        or (t->>'scopeType' = 'section' and t->>'scopeId' = ${a.sectionId ?? ""})
        or (t->>'scopeType' = 'hostel' and t->>'scopeKey' = ${a.hostel ?? ""})
        or (t->>'scopeType' = 'club' and (t->>'scopeId')::uuid in (select club_id from club_members where user_id = ${a.id}))
        or (t->>'scopeType' = 'role' and t->>'scopeKey' in (select role::text from user_roles where user_id = ${a.id}))
    ))`;
}

/** Keywords OR-ed together, so natural questions still match (websearch syntax would AND them). */
function orQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.filter((w) => w.length > 2)
    .slice(0, 12);
  return words?.length ? [...new Set(words)].join(" | ") : null;
}

/**
 * Hybrid retrieval: full-text and (when configured) vector search, merged with reciprocal rank fusion.
 * Placement mode boosts placement-related sources.
 */
export async function retrieve(db: DbOrTx, a: SessionActor, query: string, opts: { k?: number; mode?: "academic" | "placement" } = {}): Promise<Passage[]> {
  const k = opts.k ?? 6;
  const tsq = orQuery(query);
  const visible = sourceVisibleTo(a);
  const ranked = new Map<number, { score: number; row: { id: number; content: string; source_id: string; title: string; url: string | null; kind: string } }>();
  const addRanks = (rows: { id: number; content: string; source_id: string; title: string; url: string | null; kind: string }[]) => {
    rows.forEach((row, i) => {
      const boost = opts.mode === "placement" && (row.kind === "drive" || row.kind === "experience") ? 1.3 : 1;
      const prev = ranked.get(row.id);
      const s = (1 / (60 + i)) * boost;
      ranked.set(row.id, { row, score: (prev?.score ?? 0) + s });
    });
  };

  if (tsq) {
    const rows = await db.execute<{ id: number; content: string; source_id: string; title: string; url: string | null; kind: string }>(sql`
      select c.id, c.content, s.id as source_id, s.title, s.url, s.kind::text
      from ai_chunks c join ai_sources s on s.id = c.source_id
      where s.status = 'indexed' and c.tsv @@ to_tsquery('english', ${tsq}) and ${visible}
      order by ts_rank_cd(c.tsv, to_tsquery('english', ${tsq})) desc limit 20`);
    addRanks(rows);
  }
  if (embeddingsConfigured()) {
    try {
      const [vec] = await embed([query]);
      if (vec) {
        const rows = await db.execute<{ id: number; content: string; source_id: string; title: string; url: string | null; kind: string }>(sql`
          select c.id, c.content, s.id as source_id, s.title, s.url, s.kind::text
          from ai_chunks c join ai_sources s on s.id = c.source_id
          where s.status = 'indexed' and c.embedding is not null and ${visible}
          order by c.embedding <=> ${vectorLiteral(vec)}::vector limit 20`);
        addRanks(rows);
      }
    } catch {
      // Embedding service down: full-text results still stand.
    }
  }
  return [...ranked.values()]
    .sort((x, y) => y.score - x.score)
    .slice(0, k)
    .map(({ row, score }) => ({
      chunkId: Number(row.id),
      sourceId: row.source_id,
      title: row.title,
      url: row.url,
      snippet: row.content.length > 600 ? `${row.content.slice(0, 600)}…` : row.content,
      score,
    }));
}
