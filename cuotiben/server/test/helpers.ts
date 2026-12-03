import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app";
import { loadConfig } from "../config";
import { openDb } from "../db/client";
import { runMigrations } from "../db/migrate";
import { seed } from "../db/seed";
import { seedCurriculum } from "../db/seed-curriculum";
import { LocalStorageProvider } from "../providers/local-storage";

export async function createTestApp() {
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-test-"));
  const { db, raw } = openDb(join(dir, "test.db"));
  runMigrations(db);
  seed(db, "FAMILY");
  seedCurriculum(db);
  const uploadDir = join(dir, "uploads");
  const app = await buildApp({
    db,
    config: { ...loadConfig(), uploadDir },
    storage: new LocalStorageProvider(uploadDir)
  });
  return {
    app,
    db,
    cleanup: async () => {
      await app.close();
      raw.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

export async function login(
  app: FastifyInstance,
  phone = "13800138000",
  password = "test123456"
): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { phone, password }
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.body}`);
  return res.cookies[0].value;
}
