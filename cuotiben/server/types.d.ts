import type { Db } from "./db/client";
import type { AppConfig } from "./config";
import type { StorageProvider } from "./providers/storage";
import type { User } from "../shared/types";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    config: AppConfig & { isProd: boolean };
    storage: StorageProvider;
  }

  interface FastifyRequest {
    user: User;
  }
}
