import "dotenv/config";

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  uploadDir: string;
  sessionSecret: string;
  devInviteCode: string;
  storageDriver: "local" | "oss";
  ossRegion: string;
  ossBucket: string;
  ossAccessKeyId: string;
  ossAccessKeySecret: string;
  ossEndpoint: string;
  ocrProvider: "mock" | "qwen";
  aiProvider: "mock" | "qwen";
  dashscopeApiKey: string;
  dashscopeBaseUrl: string;
  qwenOcrModel: string;
  qwenAiModel: string;
  cookieSecure?: boolean;
  publicBaseUrl: string;
}

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT ?? 8787),
    host: process.env.HOST ?? "0.0.0.0",
    databasePath: process.env.DATABASE_PATH ?? "./data/cuotiben.db",
    uploadDir: process.env.UPLOAD_DIR ?? "./data/uploads",
    sessionSecret: process.env.SESSION_SECRET ?? "dev-secret-change-me",
    devInviteCode: process.env.DEV_INVITE_CODE ?? "FAMILY",
    storageDriver: (process.env.STORAGE_DRIVER as AppConfig["storageDriver"]) ?? "local",
    ossRegion: process.env.OSS_REGION ?? "oss-cn-beijing",
    ossBucket: process.env.OSS_BUCKET ?? "",
    ossAccessKeyId: process.env.OSS_ACCESS_KEY_ID ?? "",
    ossAccessKeySecret: process.env.OSS_ACCESS_KEY_SECRET ?? "",
    ossEndpoint: process.env.OSS_ENDPOINT ?? "",
    ocrProvider: (process.env.OCR_PROVIDER as AppConfig["ocrProvider"]) ?? "mock",
    aiProvider: (process.env.AI_PROVIDER as AppConfig["aiProvider"]) ?? "mock",
    dashscopeApiKey: process.env.DASHSCOPE_API_KEY ?? "",
    dashscopeBaseUrl:
      process.env.DASHSCOPE_BASE_URL ?? "https://dashscope.aliyuncs.com/compatible-mode/v1",
    qwenOcrModel: process.env.QWEN_OCR_MODEL ?? "qwen3.5-ocr",
    qwenAiModel: process.env.QWEN_AI_MODEL ?? "qwen3.8-flash",
    cookieSecure:
      process.env.COOKIE_SECURE === undefined
        ? undefined
        : process.env.COOKIE_SECURE === "true",
    publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:5173"
  };
}
