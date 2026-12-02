import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth/session";
import { listReviewQuestions } from "../services/review";

export async function reviewRoutes(app: FastifyInstance) {
  app.get("/api/review", { preHandler: requireAuth }, async (req) => {
    const query = req.query as { limit?: string };
    const limit = query.limit ? Number(query.limit) : 20;
    return { ok: true, data: listReviewQuestions(app.db, req.user.id, limit) };
  });
}
