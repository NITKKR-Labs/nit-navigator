import type { DocumentVerification, NoticeVerification } from "@nav/contracts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short" });

function layout(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · NIT Navigator</title>
<style>
:root{--brand:#2F4BE0;--ink:#0B1430;--muted:#5B6478;--bg:#F6F7FB;--surface:#fff;--border:#E4E7F0;--ok:#16A34A;--bad:#DC2626;--warn:#D97706}
@media (prefers-color-scheme:dark){:root{--ink:#E8ECF7;--muted:#93A0BD;--bg:#0A0F1E;--surface:#121A2E;--border:#222B45}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:560px;margin:0 auto;padding:32px 16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:650;margin-bottom:24px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:24px}
.status{display:flex;gap:12px;align-items:center;font-size:20px;font-weight:650;margin:0 0 6px}
.dot{width:14px;height:14px;border-radius:50%;flex:none}
.ok .dot{background:var(--ok)}.bad .dot{background:var(--bad)}
.reason{color:var(--muted);margin:0 0 20px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0}dt{color:var(--muted)}dd{margin:0;word-break:break-word}
code{font-size:12px;background:var(--bg);padding:2px 6px;border-radius:6px}
footer{color:var(--muted);font-size:13px;margin-top:20px}
</style></head><body><main>
<div class="brand"><svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="#2F4BE0" stroke-width="2.5"/><path d="M16 6l4 10-4 10-4-10z" fill="#2F4BE0"/><circle cx="16" cy="16" r="2" fill="#F5A524"/></svg>NIT Navigator · Verification</div>
${body}
<footer>Signatures use Ed25519. Public keys are listed at <a href="/verify/keys">/verify/keys</a>. Anyone can check them independently.</footer>
</main></body></html>`;
}

export function noticePage(v: NoticeVerification): string {
  const head = v.valid
    ? `<p class="status ok"><span class="dot"></span>Genuine notice</p><p class="reason">Issued through Navigator and unchanged since it was signed.</p>`
    : `<p class="status bad"><span class="dot"></span>Not verified</p><p class="reason">${esc(v.reason ?? "This notice could not be verified.")}</p>`;
  const rows = v.notice
    ? `<dl><dt>Title</dt><dd>${esc(v.notice.title)}</dd><dt>Issued by</dt><dd>${esc(v.notice.issuerLabel)}</dd><dt>Published</dt><dd>${fmt(v.notice.publishedAt)}</dd>
${v.notice.withdrawnAt ? `<dt>Withdrawn</dt><dd>${fmt(v.notice.withdrawnAt)}</dd>` : ""}
${v.key ? `<dt>Signing key</dt><dd>${esc(v.key.label)}<br><code>${esc(v.key.publicKey)}</code></dd>` : ""}
${v.contentHash ? `<dt>Content hash</dt><dd><code>${esc(v.contentHash)}</code></dd>` : ""}</dl>`
    : "";
  return layout("Notice verification", `<div class="card">${head}${rows}</div>`);
}

export function documentPage(v: DocumentVerification): string {
  const head = v.valid
    ? `<p class="status ok"><span class="dot"></span>Genuine document</p><p class="reason">Issued by NIT Kurukshetra through Navigator and unchanged since it was signed.</p>`
    : `<p class="status bad"><span class="dot"></span>Not verified</p><p class="reason">${esc(v.reason ?? "This document could not be verified.")}</p>`;
  const d = v.document;
  const rows = d
    ? `<dl><dt>Document</dt><dd>${esc(d.title)}</dd><dt>Issued to</dt><dd>${esc(d.holderName)}${d.holderRollNo ? ` (${esc(d.holderRollNo)})` : ""}</dd>
<dt>Issued on</dt><dd>${fmt(d.issuedAt)}</dd>${d.revokedAt ? `<dt>Revoked</dt><dd>${fmt(d.revokedAt)}</dd>` : ""}
${v.key ? `<dt>Signed by</dt><dd>${esc(v.key.label)}</dd>` : ""}</dl>`
    : "";
  return layout("Document verification", `<div class="card">${head}${rows}</div>`);
}

export function rssFeed(items: { id: string; title: string; preview: string; issuer: string; publishedAt: string; url: string }[], base: string): string {
  const x = (s: string) => esc(s);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>NIT Kurukshetra notices</title><link>${x(base)}/public/notices.rss</link><description>Public, signed notices issued through NIT Navigator</description>
${items
  .map((i) => `<item><title>${x(i.title)}</title><link>${x(i.url)}</link><guid isPermaLink="false">${i.id}</guid><pubDate>${new Date(i.publishedAt).toUTCString()}</pubDate><author>${x(i.issuer)}</author><description>${x(i.preview)}</description></item>`)
  .join("\n")}
</channel></rss>`;
}

export function icsFeed(events: { id: string; title: string; description: string; startsAt: Date; endsAt: Date; venue: string | null }[]): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => `\\${m}`);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NIT Navigator//Campus events//EN",
    "X-WR-CALNAME:NIT Kurukshetra events",
    "X-WR-TIMEZONE:Asia/Kolkata",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.id}@navigator`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(e.startsAt)}`,
      `DTEND:${stamp(e.endsAt)}`,
      `SUMMARY:${text(e.title)}`,
      ...(e.venue ? [`LOCATION:${text(e.venue)}`] : []),
      `DESCRIPTION:${text(e.description.slice(0, 1000))}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}
