import "dotenv/config";

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  uploadDir: string;
  sessionSecret: string;
  devInviteCode: string;
  storageDriver: "local" | "oss";
  ocrProvider: "mock" | "qwen";
  aiProvider: "mock" | "qwen";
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
    ocrProvider: (process.env.OCR_PROVIDER as AppConfig["ocrProvider"]) ?? "mock",
    aiProvider: (process.env.AI_PROVIDER as AppConfig["aiProvider"]) ?? "mock",
    publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:5173"
  };
}
