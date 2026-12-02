import type { Db } from "./db/client";
import type { AppConfig } from "./config";
import type { StorageProvider } from "./providers/storage";
import type { OcrProvider } from "./providers/ocr";
import type { AiProvider } from "./providers/ai";
import type { User } from "../shared/types";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    config: AppConfig & { isProd: boolean };
    storage: StorageProvider;
    ocr: OcrProvider;
    ai: AiProvider;
  }

  interface FastifyRequest {
    user: User;
  }
}
