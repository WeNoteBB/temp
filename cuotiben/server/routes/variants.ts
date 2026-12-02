import type { FastifyInstance } from "fastify";
import {
  variantGenerateSchema,
  variantUpdateSchema
} from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";
import {
  convertVariantToQuestion,
  deleteVariant,
  generateVariants,
  getVariant,
  listVariants,
  updateVariant
} from "../services/variants";

export async function variantRoutes(app: FastifyInstance) {
  const aiLimit = rateLimitPreHandler({
    limit: 10,
    windowMs: 60_000,
    key: (req) => `ai:${req.user.id}`
  });

  app.get("/api/questions/:id/variants", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: listVariants(app.db, req.user.id, id) };
  });

  app.post(
    "/api/questions/:id/variants",
    { preHandler: [requireAuth, aiLimit] },
    async (req, reply) => {
      const parsed = variantGenerateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
      }
      const { id } = req.params as { id: string };
      return {
        ok: true,
        data: await generateVariants({ db: app.db, ai: app.ai }, req.user.id, id, parsed.data)
      };
    }
  );

  app.get("/api/variants/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: getVariant(app.db, req.user.id, id) };
  });

  app.patch("/api/variants/:id", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = variantUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return { ok: true, data: updateVariant(app.db, req.user.id, id, parsed.data) };
  });

  app.post("/api/variants/:id/convert", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: convertVariantToQuestion(app.db, req.user.id, id) };
  });

  app.delete("/api/variants/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteVariant(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });
}
