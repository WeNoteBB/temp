import type { AppConfig } from "../config";
import { LocalStorageProvider } from "./local-storage";
import { OssStorageProvider } from "./oss-storage";
import type { StorageProvider } from "./storage";

export function createStorageProvider(config: AppConfig): StorageProvider {
  if (config.storageDriver === "oss") {
    if (!config.ossBucket || !config.ossAccessKeyId || !config.ossAccessKeySecret) {
      throw new Error("OSS 配置不完整：需要 OSS_BUCKET / OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET");
    }
    return new OssStorageProvider({
      region: config.ossRegion,
      bucket: config.ossBucket,
      accessKeyId: config.ossAccessKeyId,
      accessKeySecret: config.ossAccessKeySecret,
      endpoint: config.ossEndpoint || undefined
    });
  }
  return new LocalStorageProvider(config.uploadDir);
}
