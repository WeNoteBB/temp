import type { FastifyInstance } from "fastify";
import { subjects } from "../db/schema";
import { requireAuth } from "../auth/session";

export async function subjectRoutes(app: FastifyInstance) {
  app.get("/api/subjects", { preHandler: requireAuth }, async () => {
    return { ok: true, data: app.db.select().from(subjects).orderBy(subjects.sort).all() };
  });
}
