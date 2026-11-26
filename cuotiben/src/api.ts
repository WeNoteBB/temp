import type { ApiResult } from "@shared/types";

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = (await res.json()) as ApiResult<T>;
  if (!json.ok) throw new ApiError(json.error.code, json.error.message);
  return json.data;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  del: <T>(path: string) => request<T>("DELETE", path)
};

export interface PresignResult {
  key: string;
  url: string;
  method: "PUT";
  headers?: Record<string, string>;
  expiresAt: number;
}

export async function uploadImage(blob: Blob, purpose: "capture" | "attempt" | "asset") {
  const contentType = blob.type || "image/webp";
  const presign = await api.post<PresignResult>("/uploads/presign", {
    purpose,
    contentType,
    size: blob.size
  });
  const res = await fetch(presign.url, {
    method: "PUT",
    credentials: "include",
    headers: presign.headers,
    body: blob
  });
  if (!res.ok) throw new Error("图片上传失败");
  return presign.key;
}
