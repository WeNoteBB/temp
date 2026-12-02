import type { FastifyInstance } from "fastify";
import { captureBoxesSchema, captureConfirmSchema, captureCreateSchema } from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";
import {
  confirmCapture,
  createCapture,
  enqueueProcess,
  getCapture,
  listCaptures,
  manualReview,
  retryCapture,
  saveBoxes
} from "../services/captures";

export async function captureRoutes(app: FastifyInstance) {
  const captureLimit = rateLimitPreHandler({
    limit: 20,
    windowMs: 60_000,
    key: (req) => `capture:${req.user.id}`
  });

  app.post(
    "/api/captures",
    { preHandler: [requireAuth, captureLimit] },
    async (req, reply) => {
    const parsed = captureCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createCapture(app.db, req.user.id, parsed.data) };
  });

  app.get("/api/captures", { preHandler: requireAuth }, async (req) => {
    const query = req.query as { limit?: string };
    const limit = query.limit ? Number(query.limit) : 30;
    return { ok: true, data: listCaptures(app.db, req.user.id, limit) };
  });

  app.get("/api/captures/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: getCapture(app.db, req.user.id, id) };
  });

  app.post(
    "/api/captures/:id/process",
    { preHandler: [requireAuth, captureLimit] },
    async (req) => {
      const { id } = req.params as { id: string };
      return { ok: true, data: enqueueProcess(app.db, req.user.id, id) };
    }
  );

  app.patch("/api/captures/:id/boxes", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = captureBoxesSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return { ok: true, data: saveBoxes(app.db, req.user.id, id, parsed.data) };
  });

  app.post("/api/captures/:id/retry", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: retryCapture(app.db, req.user.id, id) };
  });

  app.post("/api/captures/:id/manual", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: manualReview(app.db, req.user.id, id) };
  });

  app.post(
    "/api/captures/:id/confirm",
    { preHandler: [requireAuth, captureLimit] },
    async (req, reply) => {
    const parsed = captureConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return {
      ok: true,
      data: await confirmCapture({ db: app.db, storage: app.storage }, req.user.id, id, parsed.data)
    };
  });
}
