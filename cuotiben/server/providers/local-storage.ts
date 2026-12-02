import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { PresignInput, PresignResult, StorageProvider } from "./storage";

export function assertSafeKey(uploadDir: string, key: string) {
  if (!key || key.includes("..") || key.startsWith("/")) throw new Error("非法文件路径");
  const full = resolve(uploadDir, key);
  if (!full.startsWith(resolve(uploadDir) + "/")) throw new Error("非法文件路径");
  return full;
}

export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly uploadDir: string) {}

  async presignPut(input: PresignInput): Promise<PresignResult> {
    const ext =
      input.contentType === "image/png" ? "png" : input.contentType === "image/webp" ? "webp" : "jpg";
    const key = `u/${input.userId}/${input.purpose}/${randomUUID()}.${ext}`;
    return {
      key,
      url: `/api/uploads/local/${encodeURIComponent(key)}`,
      method: "PUT",
      headers: { "content-type": input.contentType },
      expiresAt: Date.now() + 10 * 60 * 1000
    };
  }

  async signedGetUrl(key: string): Promise<string> {
    return `/files/${key}`;
  }

  async putObject(key: string, data: Buffer, _contentType?: string): Promise<void> {
    const full = assertSafeKey(this.uploadDir, key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  async getObject(key: string): Promise<Buffer> {
    return readFile(assertSafeKey(this.uploadDir, key));
  }

  async deleteObject(key: string): Promise<void> {
    const full = assertSafeKey(this.uploadDir, key);
    await rm(full, { force: true });
  }

  pathFor(key: string): string {
    return join(this.uploadDir, key);
  }
}
