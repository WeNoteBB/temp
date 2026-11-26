import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { openDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { seed } from "./db/seed";
import { LocalStorageProvider } from "./providers/local-storage";
import { startWorker } from "./jobs/worker";
import { createOcrProvider } from "./providers/ocr";
import { processCapture } from "./services/captures";

const config = loadConfig();
mkdirSync(dirname(config.databasePath), { recursive: true });
mkdirSync(config.uploadDir, { recursive: true });

const { db } = openDb(config.databasePath);
runMigrations(db);
seed(db, config.devInviteCode);

const storage = new LocalStorageProvider(config.uploadDir);
const ocr = createOcrProvider(config);
const app = await buildApp({ db, config, storage, ocr });
startWorker({
  db,
  pollMs: 500,
  log: (message, error) => app.log.error({ err: error }, message),
  handlers: {
    capture_process: (payload, ctx) => processCapture({ db, storage, ocr }, payload, ctx)
  }
});
await app.listen({ port: config.port, host: config.host });
console.log(`API http://localhost:${config.port}`);
