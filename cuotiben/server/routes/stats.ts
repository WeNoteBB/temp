import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth/session";
import { getStats } from "../services/stats";
import { getStorageUsage } from "../services/storage-usage";

export async function statsRoutes(app: FastifyInstance) {
  app.get("/api/stats", { preHandler: requireAuth }, async (req) => {
    const q = req.query as { subjectId?: string };
    const subjectId = q.subjectId ? Number(q.subjectId) : undefined;
    return { ok: true, data: getStats(app.db, req.user.id, subjectId) };
  });

  app.get("/api/stats/storage", { preHandler: requireAuth }, async (req) => {
    return { ok: true, data: await getStorageUsage(app.config.uploadDir, req.user.id) };
  });
}
