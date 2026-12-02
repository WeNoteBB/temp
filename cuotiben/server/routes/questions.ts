import type { FastifyInstance } from "fastify";
import {
  aiGradeSchema,
  assetCreateSchema,
  questionCreateSchema,
  questionUpdateSchema
} from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";
import {
  addAsset,
  createQuestion,
  deleteAsset,
  deleteQuestion,
  getQuestion,
  listQuestions,
  setQuestionStatus,
  updateQuestion,
  type QuestionFilters
} from "../services/questions";
import { gradeQuestion } from "../services/grading";

export async function questionRoutes(app: FastifyInstance) {
  const aiLimit = rateLimitPreHandler({
    limit: 20,
    windowMs: 60_000,
    key: (req) => `grade:${req.user.id}`
  });

  app.post(
    "/api/questions/:id/ai-grade",
    { preHandler: [requireAuth, aiLimit] },
    async (req, reply) => {
      const parsed = aiGradeSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
      }
      const { id } = req.params as { id: string };
      return {
        ok: true,
        data: await gradeQuestion(
          { db: app.db, ai: app.ai, storage: app.storage },
          req.user.id,
          id,
          parsed.data
        )
      };
    }
  );

  app.get("/api/questions", { preHandler: requireAuth }, async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const filters: QuestionFilters = {
      subjectId: q.subjectId ? Number(q.subjectId) : undefined,
      tagIds: q.tagIds ? q.tagIds.split(",").filter(Boolean) : undefined,
      q: q.q || undefined,
      status: q.status === "archived" ? "archived" : "active",
      mastery:
        q.mastery === "new" || q.mastery === "learning" || q.mastery === "mastered"
          ? q.mastery
          : undefined,
      grade: q.grade ? Number(q.grade) : undefined,
      term: q.term ? Number(q.term) : undefined,
      unit: q.unit || undefined,
      from: q.from ? Number(q.from) : undefined,
      to: q.to ? Number(q.to) : undefined,
      sort:
        q.sort === "errors" || q.sort === "recentAttempt"
          ? q.sort
          : "recent",
      limit: q.limit ? Number(q.limit) : undefined,
      offset: q.offset ? Number(q.offset) : undefined
    };
    return { ok: true, data: listQuestions(app.db, req.user.id, filters) };
  });

  app.post("/api/questions", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = questionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createQuestion(app.db, req.user.id, parsed.data) };
  });

  app.get("/api/questions/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: getQuestion(app.db, req.user.id, id) };
  });

  app.patch("/api/questions/:id", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = questionUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return { ok: true, data: updateQuestion(app.db, req.user.id, id, parsed.data) };
  });

  app.delete("/api/questions/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteQuestion(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });

  app.post("/api/questions/:id/archive", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: setQuestionStatus(app.db, req.user.id, id, "archived") };
  });

  app.post("/api/questions/:id/restore", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: setQuestionStatus(app.db, req.user.id, id, "active") };
  });

  app.post("/api/questions/:id/assets", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = assetCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return { ok: true, data: addAsset(app.db, req.user.id, id, parsed.data) };
  });

  app.delete(
    "/api/questions/:id/assets/:assetId",
    { preHandler: requireAuth },
    async (req) => {
      const { id, assetId } = req.params as { id: string; assetId: string };
      const asset = deleteAsset(app.db, req.user.id, id, assetId);
      await app.storage.deleteObject(asset.ossKey);
      return { ok: true, data: { ok: true } };
    }
  );
}
