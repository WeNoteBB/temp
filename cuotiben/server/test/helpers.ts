import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app";
import { loadConfig } from "../config";
import { openDb } from "../db/client";
import { runMigrations } from "../db/migrate";
import { seed } from "../db/seed";
import { LocalStorageProvider } from "../providers/local-storage";

export function createTestDb() {
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-test-"));
  const { db, raw } = openDb(join(dir, "test.db"));
  runMigrations(db);
  seed(db, "FAMILY");
  return {
    db,
    raw,
    cleanup: () => {
      raw.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

export async function createTestApp() {
  const { db, cleanup } = createTestDb();
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-up-"));
  const app = await buildApp({
    db,
    config: { ...loadConfig(), uploadDir: dir },
    storage: new LocalStorageProvider(dir)
  });
  return {
    app,
    db,
    cleanup: async () => {
      await app.close();
      cleanup();
    }
  };
}

export async function login(
  app: FastifyInstance,
  phone = "13800138000",
  inviteCode = "FAMILY"
): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { phone, inviteCode }
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.body}`);
  return res.cookies[0].value;
}
