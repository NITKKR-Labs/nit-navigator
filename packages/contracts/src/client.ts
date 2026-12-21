import type { ApiErrorBody } from "./common";
import type { Endpoint, InputOf, OutputOf } from "./define";
import type { FileView } from "./models";
import { files } from "./endpoints/core";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ApiErrorBody["error"]["code"] | "network",
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type UploadMeta = {
  name: string;
  mime: string;
  size: number;
  purpose?: "attachment" | "note" | "avatar" | "resume" | "listing" | "cover" | "jd" | "ai_source" | "logo";
  visibility?: "private" | "public";
};

export type ClientOptions = {
  baseUrl: string;
  getToken?: () => string | null | undefined | Promise<string | null | undefined>;
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
  headers?: Record<string, string>;
};

export type ApiClient = {
  baseUrl: string;
  call<E extends Endpoint>(endpoint: E, ...input: keyof InputOf<E> extends never ? [InputOf<E>?] : [InputOf<E>]): Promise<OutputOf<E>>;
  /** Create an upload ticket, PUT the bytes, then confirm. Returns the ready file. */
  upload(meta: UploadMeta, body: Blob | ArrayBuffer | Uint8Array): Promise<FileView>;
};

function toQuery(data: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) for (const item of v) params.append(k, String(item));
    else params.append(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

/** Fill `:params` from input and return the remaining fields. */
export function buildPath(path: string, input: Record<string, unknown>): { path: string; rest: Record<string, unknown> } {
  const rest = { ...input };
  const filled = path.replace(/:([A-Za-z0-9_]+)/g, (_, key: string) => {
    const v = rest[key];
    if (v === undefined || v === null || v === "") throw new Error(`Missing path parameter "${key}" for ${path}`);
    delete rest[key];
    return encodeURIComponent(String(v));
  });
  return { path: filled, rest };
}

export function createClient(opts: ClientOptions): ApiClient {
  const doFetch = opts.fetch ?? fetch;
  const baseUrl = opts.baseUrl.replace(/\/+$/, "");

  async function call<E extends Endpoint>(ep: E, input?: InputOf<E>): Promise<OutputOf<E>> {
    const { path, rest } = buildPath(ep.path, (input ?? {}) as Record<string, unknown>);
    const hasBody = ep.method !== "GET" && ep.method !== "DELETE";
    const url = baseUrl + path + (hasBody ? "" : toQuery(rest));
    const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
    if (hasBody) headers["Content-Type"] = "application/json";
    const token = await opts.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await doFetch(url, { method: ep.method, headers, body: hasBody ? JSON.stringify(rest) : undefined });
    } catch (err) {
      throw new ApiError(0, "network", "Can't reach the server. Check your connection.", err);
    }
    if (res.status === 204) return undefined as OutputOf<E>;
    const text = await res.text();
    const json = text ? safeJson(text) : null;
    if (!res.ok) {
      if (res.status === 401) opts.onUnauthorized?.();
      const body = json as ApiErrorBody | null;
      throw new ApiError(
        res.status,
        body?.error?.code ?? (res.status >= 500 ? "internal" : "bad_request"),
        body?.error?.message ?? `Request failed (${res.status})`,
        body?.error?.details,
      );
    }
    return json as OutputOf<E>;
  }

  async function upload(meta: UploadMeta, body: Blob | ArrayBuffer | Uint8Array): Promise<FileView> {
    const ticket = await call(files.createUpload, {
      name: meta.name,
      mime: meta.mime,
      size: meta.size,
      purpose: meta.purpose ?? "attachment",
      visibility: meta.visibility ?? "private",
    });
    const headers: Record<string, string> = { ...ticket.headers };
    const token = await opts.getToken?.();
    // The local storage driver uploads through the API and needs the session; S3 URLs are pre-signed.
    if (token && ticket.uploadUrl.startsWith(baseUrl)) headers.Authorization = `Bearer ${token}`;
    const res = await doFetch(ticket.uploadUrl, { method: "PUT", headers, body: body as RequestInit["body"] });
    if (!res.ok) throw new ApiError(res.status, "bad_request", `Upload failed (${res.status})`);
    return call(files.complete, { id: ticket.fileId });
  }

  return { baseUrl, call: call as ApiClient["call"], upload };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { error: { code: "internal", message: text.slice(0, 200) } };
  }
}
