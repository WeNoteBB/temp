import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";
import { LocalStorageProvider } from "../providers/local-storage";
import { OssStorageProvider } from "../providers/oss-storage";
import { createStorageProvider } from "../providers/storage-factory";

describe("storage factory", () => {
  it("本地模式返回 LocalStorageProvider", () => {
    const config = loadConfig();
    expect(createStorageProvider({ ...config, storageDriver: "local" })).toBeInstanceOf(
      LocalStorageProvider
    );
  });

  it("OSS 缺配置时报错，配置完整时返回 OSS Provider", () => {
    const config = loadConfig();
    expect(() =>
      createStorageProvider({
        ...config,
        storageDriver: "oss",
        ossBucket: "",
        ossAccessKeyId: "",
        ossAccessKeySecret: ""
      })
    ).toThrow("OSS 配置不完整");

    expect(
      createStorageProvider({
        ...config,
        storageDriver: "oss",
        ossBucket: "bucket",
        ossAccessKeyId: "id",
        ossAccessKeySecret: "secret"
      })
    ).toBeInstanceOf(OssStorageProvider);
  });
});
