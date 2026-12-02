import type { FastifyInstance } from "fastify";
import { tutorSchema } from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";
import { tutorQuestion } from "../services/tutor";

export async function tutorRoutes(app: FastifyInstance) {
  const aiLimit = rateLimitPreHandler({
    limit: 10,
    windowMs: 60_000,
    key: (req) => `ai:${req.user.id}`
  });

  app.post(
    "/api/questions/:id/tutor",
    { preHandler: [requireAuth, aiLimit] },
    async (req, reply) => {
      const parsed = tutorSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
      }
      const { id } = req.params as { id: string };
      return {
        ok: true,
        data: await tutorQuestion({ db: app.db, ai: app.ai }, req.user.id, id, parsed.data)
      };
    }
  );
}
