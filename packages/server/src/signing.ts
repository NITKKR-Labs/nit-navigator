import { and, eq, isNull, schema, type DbOrTx } from "@nav/db";
import { canonicalJson } from "@nav/core";
import { env } from "./env";
import { ed25519Sign, ed25519Verify, generateEd25519, seal, sha256Hex, unseal } from "./crypto";

type IssuerType = (typeof schema.issuerTypeEnum.enumValues)[number];
type KeyRow = typeof schema.signingKeys.$inferSelect;

export async function createSigningKey(db: DbOrTx, issuerType: IssuerType, issuerId: string | null, label: string): Promise<KeyRow> {
  const kp = generateEd25519();
  const [row] = await db
    .insert(schema.signingKeys)
    .values({
      issuerType,
      issuerId,
      label,
      publicKey: kp.publicKeyB64,
      encryptedPrivateKey: seal(env().KEY_ENCRYPTION_SECRET, kp.privateKeyPkcs8),
    })
    .returning();
  return row as KeyRow;
}

/** The active key for an issuer, created on first use so every official item is always signed. */
export async function keyForIssuer(db: DbOrTx, issuerType: IssuerType, issuerId: string | null, label: string): Promise<KeyRow> {
  const existing = await db
    .select()
    .from(schema.signingKeys)
    .where(
      and(
        eq(schema.signingKeys.issuerType, issuerType),
        issuerId ? eq(schema.signingKeys.issuerId, issuerId) : isNull(schema.signingKeys.issuerId),
        isNull(schema.signingKeys.retiredAt),
      ),
    )
    .limit(1);
  if (existing[0]) return existing[0];
  return createSigningKey(db, issuerType, issuerId, label);
}

export type Signed = { contentHash: string; signature: string; keyId: string };

/** Sign the canonical JSON of `payload`. The hash is over the same bytes that are signed. */
export function signWith(key: KeyRow, payload: unknown): Signed {
  const message = canonicalJson(payload);
  const privateKey = unseal(env().KEY_ENCRYPTION_SECRET, key.encryptedPrivateKey);
  return { contentHash: sha256Hex(message), signature: ed25519Sign(privateKey, message), keyId: key.id };
}

export function verifyWith(publicKeyB64: string, payload: unknown, signature: string, contentHash: string): { valid: boolean; reason: string | null } {
  const message = canonicalJson(payload);
  if (sha256Hex(message) !== contentHash) return { valid: false, reason: "Content does not match what was signed" };
  if (!ed25519Verify(publicKeyB64, message, signature)) return { valid: false, reason: "Signature check failed" };
  return { valid: true, reason: null };
}

// ───────────── What exactly gets signed ─────────────

export function noticePayload(n: {
  id: string;
  title: string;
  body: string;
  category: string;
  issuerType: string;
  issuerId: string | null;
  issuerLabel: string;
  attachments: { fileId: string; name: string }[];
  publishedAt: Date | string;
}) {
  return {
    v: 1,
    type: "notice",
    id: n.id,
    title: n.title,
    body: n.body,
    category: n.category,
    issuer: { type: n.issuerType, id: n.issuerId, label: n.issuerLabel },
    attachments: n.attachments.map((a) => a.fileId),
    publishedAt: new Date(n.publishedAt).toISOString(),
  };
}

export function documentPayload(d: {
  id: string;
  kind: string;
  title: string;
  holderId: string;
  holderName: string;
  holderRollNo: string | null;
  issuedAt: Date | string;
  fileSha256: string | null;
}) {
  return {
    v: 1,
    type: "document",
    id: d.id,
    kind: d.kind,
    title: d.title,
    holder: { id: d.holderId, name: d.holderName, rollNo: d.holderRollNo },
    issuedAt: new Date(d.issuedAt).toISOString(),
    file: d.fileSha256,
  };
}

export function noticeVerifyUrl(id: string) {
  return `${env().PUBLIC_API_URL}/verify/notice/${id}`;
}
export function documentVerifyUrl(token: string) {
  return `${env().PUBLIC_API_URL}/verify/document/${token}`;
}
