import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb } from "./client";
import { seed } from "./seed";
import { loadConfig } from "../config";

export function runMigrations(db: ReturnType<typeof openDb>["db"]) {
  migrate(db, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  const config = loadConfig();
  mkdirSync(dirname(config.databasePath), { recursive: true });
  const { db } = openDb(config.databasePath);
  runMigrations(db);
  seed(db, config.devInviteCode);
  console.log("migrated + seeded");
}
