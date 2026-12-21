/** Deterministic JSON: object keys sorted recursively. What gets hashed and signed. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .sort()
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .map((k) => [k, sortDeep((v as Record<string, unknown>)[k])]),
    );
  }
  if (v instanceof Date) return v.toISOString();
  return v;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * Split text into overlapping chunks for retrieval. Paragraph-aware: it packs whole paragraphs up to
 * `size` characters and only hard-splits a paragraph that is longer than `size` on its own.
 */
export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const paras = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const pieces: string[] = [];
  for (const p of paras) {
    if (p.length <= size) pieces.push(p);
    else for (let i = 0; i < p.length; i += size - overlap) pieces.push(p.slice(i, i + size));
  }
  const chunks: string[] = [];
  let cur = "";
  for (const piece of pieces) {
    if (cur && cur.length + piece.length + 2 > size) {
      chunks.push(cur);
      const tail = cur.slice(Math.max(0, cur.length - overlap));
      cur = tail.length + piece.length + 2 <= size ? `${tail}\n\n${piece}` : piece;
    } else {
      cur = cur ? `${cur}\n\n${piece}` : piece;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/** Strip Markdown syntax for previews, push notification bodies and search snippets. */
export function plainText(md: string, max = 280): string {
  const t = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const HONORIFIC = /^(dr|prof|mr|mrs|ms|shri|smt|er)\.?\s+/i;

/** "Dr. Ankit Sharma" -> "Ankit Sharma" (repeats, so "Prof. Dr. X" works too). */
export function stripHonorific(name: string): string {
  let n = name.trim();
  while (HONORIFIC.test(n)) n = n.replace(HONORIFIC, "");
  return n || name.trim();
}

/** The name to greet someone by: "Dr. Ankit Sharma" -> "Ankit". */
export function firstName(name: string): string {
  return stripHonorific(name).split(/\s+/)[0] ?? name;
}

export function initials(name: string): string {
  const parts = stripHonorific(name).split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}
