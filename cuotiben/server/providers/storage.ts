export interface PresignResult {
  key: string;
  url: string;
  method: "PUT";
  headers?: Record<string, string>;
  expiresAt: number;
}

export interface PresignInput {
  userId: string;
  purpose: string;
  contentType: string;
  size: number;
}

export interface StorageProvider {
  presignPut(input: PresignInput): Promise<PresignResult>;
  signedGetUrl(key: string, expiresSeconds?: number): Promise<string>;
  putObject(key: string, data: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
}
