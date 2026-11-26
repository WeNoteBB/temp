import type { FastifyInstance } from "fastify";
import { captureBoxesSchema, captureConfirmSchema, captureCreateSchema } from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import {
  confirmCapture,
  createCapture,
  enqueueProcess,
  getCapture,
  manualReview,
  retryCapture,
  saveBoxes
} from "../services/captures";

export async function captureRoutes(app: FastifyInstance) {
  app.post("/api/captures", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = captureCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createCapture(app.db, req.user.id, parsed.data) };
  });

  app.get("/api/captures/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: getCapture(app.db, req.user.id, id) };
  });

  app.post("/api/captures/:id/process", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: enqueueProcess(app.db, req.user.id, id) };
  });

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

  app.post("/api/captures/:id/confirm", { preHandler: requireAuth }, async (req, reply) => {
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
