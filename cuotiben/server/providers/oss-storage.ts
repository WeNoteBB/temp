import { randomUUID } from "node:crypto";
import OSS from "ali-oss";
import type { PresignInput, PresignResult, StorageProvider } from "./storage";

export interface OssOptions {
  region: string;
  bucket: string;
  accessKeyId: string;
  accessKeySecret: string;
  endpoint?: string;
}

export class OssStorageProvider implements StorageProvider {
  private readonly client: OSS;

  constructor(options: OssOptions) {
    this.client = new OSS(options);
  }

  async presignPut(input: PresignInput): Promise<PresignResult> {
    const ext =
      input.contentType === "image/png" ? "png" : input.contentType === "image/webp" ? "webp" : "jpg";
    const key = `u/${input.userId}/${input.purpose}/${randomUUID()}.${ext}`;
    const url = this.client.signatureUrl(key, {
      method: "PUT",
      expires: 600,
      "Content-Type": input.contentType
    } as never);
    return {
      key,
      url,
      method: "PUT",
      headers: { "content-type": input.contentType },
      expiresAt: Date.now() + 10 * 60 * 1000
    };
  }

  async signedGetUrl(key: string, expiresSeconds = 900): Promise<string> {
    return this.client.signatureUrl(key, { expires: expiresSeconds });
  }

  async putObject(key: string, data: Buffer, contentType: string): Promise<void> {
    await this.client.put(key, data, { headers: { "Content-Type": contentType } });
  }

  async getObject(key: string): Promise<Buffer> {
    const result = await this.client.get(key);
    return result.content as Buffer;
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.delete(key);
  }
}
