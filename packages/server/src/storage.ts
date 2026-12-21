import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";
import { hmac, safeEqual } from "./crypto";

export type StoredFile = { id: string; key: string; mime: string; size: number; visibility: "private" | "public"; name: string };

export interface Storage {
  driver: "local" | "s3";
  /** Where the client PUTs the bytes. */
  uploadTarget(file: StoredFile): Promise<{ url: string; headers: Record<string, string> }>;
  /** A URL the client can GET. Private files expire; public ones don't. */
  downloadUrl(file: StoredFile, ttlSeconds?: number): Promise<{ url: string; expiresAt: string | null }>;
  put(key: string, visibility: "private" | "public", body: Buffer, mime: string): Promise<void>;
  get(key: string, visibility: "private" | "public"): Promise<Buffer>;
  /** Move an object between the private and public stores (no-op for local disk). */
  setVisibility(key: string, from: "private" | "public", to: "private" | "public"): Promise<void>;
}

// ───────────── Local disk (dev, single-server installs) ─────────────

/** Signature for local blob URLs: `op:fileId:exp`, exp = 0 for non-expiring public links. */
export function blobSignature(op: "get" | "put", fileId: string, exp: number): string {
  return hmac(env().FILE_URL_SECRET, `${op}:${fileId}:${exp}`);
}

export function checkBlobSignature(op: "get" | "put", fileId: string, exp: number, sig: string): boolean {
  if (exp !== 0 && exp < Math.floor(Date.now() / 1000)) return false;
  return safeEqual(blobSignature(op, fileId, exp), sig);
}

class LocalStorage implements Storage {
  driver = "local" as const;
  private root = path.resolve(env().LOCAL_STORAGE_DIR);

  private pathFor(key: string) {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(this.root + path.sep)) throw new Error("Invalid storage key");
    return p;
  }

  async uploadTarget(file: StoredFile) {
    const exp = Math.floor(Date.now() / 1000) + 15 * 60;
    const sig = blobSignature("put", file.id, exp);
    return { url: `${env().PUBLIC_API_URL}/files/${file.id}/blob?exp=${exp}&sig=${sig}`, headers: { "Content-Type": file.mime } };
  }

  async downloadUrl(file: StoredFile, ttlSeconds = 3600) {
    const exp = file.visibility === "public" ? 0 : Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = blobSignature("get", file.id, exp);
    return {
      url: `${env().PUBLIC_API_URL}/files/${file.id}/blob?exp=${exp}&sig=${sig}`,
      expiresAt: exp === 0 ? null : new Date(exp * 1000).toISOString(),
    };
  }

  async put(key: string, _visibility: "private" | "public", body: Buffer) {
    const p = this.pathFor(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async get(key: string) {
    return readFile(this.pathFor(key));
  }

  async setVisibility() {}
}

// ───────────── S3-compatible (R2, MinIO, AWS) ─────────────

class S3Storage implements Storage {
  driver = "s3" as const;
  private client: S3Client;
  constructor() {
    const e = env();
    this.client = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT || undefined,
      forcePathStyle: true,
      credentials: e.S3_ACCESS_KEY_ID ? { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY ?? "" } : undefined,
    });
  }
  private bucket(v: "private" | "public") {
    return v === "public" ? env().S3_PUBLIC_BUCKET : env().S3_PRIVATE_BUCKET;
  }

  async uploadTarget(file: StoredFile) {
    const cmd = new PutObjectCommand({ Bucket: this.bucket(file.visibility), Key: file.key, ContentType: file.mime, ContentLength: file.size });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: 15 * 60 });
    return { url, headers: { "Content-Type": file.mime } };
  }

  async downloadUrl(file: StoredFile, ttlSeconds = 3600) {
    const base = env().S3_PUBLIC_BASE_URL;
    if (file.visibility === "public" && base) return { url: `${base.replace(/\/+$/, "")}/${file.key}`, expiresAt: null };
    const cmd = new GetObjectCommand({
      Bucket: this.bucket(file.visibility),
      Key: file.key,
      ResponseContentDisposition: `inline; filename="${file.name.replace(/"/g, "")}"`,
    });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: ttlSeconds });
    return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
  }

  async put(key: string, visibility: "private" | "public", body: Buffer, mime: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket(visibility), Key: key, Body: body, ContentType: mime }));
  }

  async get(key: string, visibility: "private" | "public") {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket(visibility), Key: key }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error("Empty object");
    return Buffer.from(bytes);
  }

  async setVisibility(key: string, from: "private" | "public", to: "private" | "public") {
    if (from === to) return;
    await this.client.send(new CopyObjectCommand({ Bucket: this.bucket(to), Key: key, CopySource: `${this.bucket(from)}/${encodeURIComponent(key)}` }));
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket(from), Key: key }));
  }
}

let instance: Storage | null = null;
export function storage(): Storage {
  if (!instance) instance = env().STORAGE_DRIVER === "s3" ? new S3Storage() : new LocalStorage();
  return instance;
}

/** Object key layout: <visibility>/<yyyy>/<mm>/<fileId>/<sanitised name> */
export function objectKey(fileId: string, name: string, visibility: "private" | "public"): string {
  const d = new Date();
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80) || "file";
  return `${visibility}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${fileId}/${safe}`;
}

export const ALLOWED_MIME = [
  /^image\/(png|jpe?g|webp|gif|heic|heif)$/,
  /^application\/pdf$/,
  /^text\/(plain|csv|markdown)$/,
  /^application\/(msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet)|vnd\.ms-(powerpoint|excel)|zip)$/,
];

export function mimeAllowed(mime: string): boolean {
  return ALLOWED_MIME.some((re) => re.test(mime));
}

/** Flip a file row's visibility, moving the object if the storage driver separates them. */
export async function makeFilePublic(file: { key: string; visibility: "private" | "public" }): Promise<void> {
  if (file.visibility === "public") return;
  await storage().setVisibility(file.key, "private", "public");
}
