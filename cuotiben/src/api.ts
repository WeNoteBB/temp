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

const DEFAULT_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 60_000;

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    let json: ApiResult<T> | null = null;
    try {
      json = (await res.json()) as ApiResult<T>;
    } catch {
      json = null;
    }
    if (!json) {
      throw new ApiError(
        "BAD_RESPONSE",
        res.ok ? "服务器返回异常，请重试" : `请求失败（${res.status}）`
      );
    }
    if (!json.ok) throw new ApiError(json.error.code, json.error.message);
    return json.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if ((error as { name?: string }).name === "AbortError") {
      throw new ApiError("TIMEOUT", "请求超时，请重试");
    }
    throw new ApiError("NETWORK", "网络异常，请检查连接后重试");
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: <T>(path: string, timeoutMs?: number) =>
    request<T>("GET", path, undefined, timeoutMs),
  post: <T>(path: string, body?: unknown, timeoutMs?: number) =>
    request<T>("POST", path, body, timeoutMs),
  patch: <T>(path: string, body?: unknown, timeoutMs?: number) =>
    request<T>("PATCH", path, body, timeoutMs),
  del: <T>(path: string, timeoutMs?: number) =>
    request<T>("DELETE", path, undefined, timeoutMs)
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(presign.url, {
      method: "PUT",
      credentials: "include",
      headers: presign.headers,
      body: blob,
      signal: controller.signal
    });
    if (!res.ok) {
      let message = "图片上传失败";
      try {
        const payload = (await res.json()) as ApiResult<unknown>;
        if (!payload.ok) message = payload.error.message;
      } catch {
        // 非 JSON 响应（如 nginx 413 页面）保留默认提示
      }
      throw new ApiError("UPLOAD_FAILED", message);
    }
    return presign.key;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if ((error as { name?: string }).name === "AbortError") {
      throw new ApiError("TIMEOUT", "图片上传超时，请重试");
    }
    throw new ApiError("NETWORK", "图片上传失败，请检查网络");
  } finally {
    clearTimeout(timer);
  }
}
