import type { FastifyInstance } from "fastify";
import { attemptCreateSchema } from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { createAttempt, deleteAttempt, listAttempts, type AttemptFilters } from "../services/attempts";

export async function attemptRoutes(app: FastifyInstance) {
  app.post("/api/attempts", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = attemptCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createAttempt(app.db, req.user.id, parsed.data) };
  });

  app.get("/api/attempts", { preHandler: requireAuth }, async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const filters: AttemptFilters = {
      targetType:
        q.targetType === "question" || q.targetType === "variant" ? q.targetType : undefined,
      targetId: q.targetId || undefined,
      from: q.from ? Number(q.from) : undefined,
      to: q.to ? Number(q.to) : undefined,
      limit: q.limit ? Number(q.limit) : undefined
    };
    return { ok: true, data: listAttempts(app.db, req.user.id, filters) };
  });

  app.delete("/api/attempts/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteAttempt(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });
}
