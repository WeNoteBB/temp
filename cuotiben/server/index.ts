import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { openDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { seed } from "./db/seed";
import { LocalStorageProvider } from "./providers/local-storage";

const config = loadConfig();
mkdirSync(dirname(config.databasePath), { recursive: true });
mkdirSync(config.uploadDir, { recursive: true });

const { db } = openDb(config.databasePath);
runMigrations(db);
seed(db, config.devInviteCode);

const storage = new LocalStorageProvider(config.uploadDir);
const app = await buildApp({ db, config, storage });
await app.listen({ port: config.port, host: config.host });
console.log(`API http://localhost:${config.port}`);
