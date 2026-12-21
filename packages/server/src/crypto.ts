import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign as edSign,
  timingSafeEqual,
  verify as edVerify,
} from "node:crypto";

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/** URL-safe random token. 32 bytes ≈ 43 chars. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Short human-friendly code (no 0/O/1/I), e.g. for grievance tracking and tickets. */
export function randomCode(length = 8): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[(bytes[i] as number) % alphabet.length];
  return out;
}

export function hmac(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ───────────── Sealing secrets at rest (AES-256-GCM) ─────────────

function keyFrom(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export function seal(secret: string, plaintext: Buffer | string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(".");
}

export function unseal(secret: string, sealed: string): Buffer {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Malformed sealed value");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64")), decipher.final()]);
}

// ───────────── Ed25519 ─────────────

export type Ed25519KeyPair = { publicKeyB64: string; privateKeyPkcs8: Buffer };

export function generateEd25519(): Ed25519KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  // The raw 32-byte key is the last 32 bytes of the SPKI DER encoding.
  const raw = spki.subarray(spki.length - 32);
  return {
    publicKeyB64: raw.toString("base64"),
    privateKeyPkcs8: privateKey.export({ format: "der", type: "pkcs8" }),
  };
}

export function ed25519Sign(privateKeyPkcs8: Buffer, message: string): string {
  const key = createPrivateKey({ key: privateKeyPkcs8, format: "der", type: "pkcs8" });
  return edSign(null, Buffer.from(message, "utf8"), key).toString("base64");
}

const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function ed25519Verify(publicKeyB64: string, message: string, signatureB64: string): boolean {
  try {
    const raw = Buffer.from(publicKeyB64, "base64");
    if (raw.length !== 32) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
    return edVerify(null, Buffer.from(message, "utf8"), key, Buffer.from(signatureB64, "base64"));
  } catch {
    return false;
  }
}
