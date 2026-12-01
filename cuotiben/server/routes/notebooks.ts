import { and, asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  chapterCreateSchema,
  chapterUpdateSchema,
  notebookCreateSchema,
  notebookUpdateSchema
} from "../../shared/schemas";
import { curriculumEditions, curriculumNodes, curriculumVolumes, subjects } from "../db/schema";
import { requireAuth } from "../auth/session";
import {
  createChapter,
  createNotebook,
  deleteChapter,
  deleteNotebook,
  getNotebook,
  listChapters,
  listNotebooks,
  updateChapter,
  updateNotebook
} from "../services/notebooks";

export async function notebookRoutes(app: FastifyInstance) {
  app.get("/api/curriculum/editions", { preHandler: requireAuth }, async (req) => {
    const query = req.query as { stage?: string; subjectId?: string };
    const conditions = [];
    if (query.stage && ["primary", "junior", "senior"].includes(query.stage)) {
      conditions.push(eq(curriculumEditions.stage, query.stage as "primary" | "junior" | "senior"));
    }
    if (query.subjectId) {
      const subject = app.db
        .select()
        .from(subjects)
        .where(eq(subjects.id, Number(query.subjectId)))
        .get();
      if (subject) conditions.push(eq(curriculumEditions.subjectCode, subject.code));
    }
    const rows = app.db
      .select()
      .from(curriculumEditions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(curriculumEditions.sort), asc(curriculumEditions.name))
      .all();
    return { ok: true, data: rows };
  });

  app.get("/api/curriculum/volumes", { preHandler: requireAuth }, async (req) => {
    const query = req.query as { editionId?: string };
    if (!query.editionId) return { ok: true, data: [] };
    const rows = app.db
      .select()
      .from(curriculumVolumes)
      .where(eq(curriculumVolumes.editionId, query.editionId))
      .orderBy(asc(curriculumVolumes.grade), asc(curriculumVolumes.sort))
      .all();
    return { ok: true, data: rows };
  });

  app.get("/api/curriculum/volumes/:id/nodes", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const rows = app.db
      .select()
      .from(curriculumNodes)
      .where(eq(curriculumNodes.volumeId, id))
      .orderBy(asc(curriculumNodes.sort))
      .all();
    return { ok: true, data: rows };
  });

  app.get("/api/notebooks", { preHandler: requireAuth }, async (req) => {
    return { ok: true, data: listNotebooks(app.db, req.user.id) };
  });

  app.post("/api/notebooks", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = notebookCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createNotebook(app.db, req.user.id, parsed.data) };
  });

  app.get("/api/notebooks/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: getNotebook(app.db, req.user.id, id) };
  });

  app.patch("/api/notebooks/:id", { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = notebookUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: updateNotebook(app.db, req.user.id, id, parsed.data) };
  });

  app.delete("/api/notebooks/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteNotebook(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });

  app.get("/api/notebooks/:id/chapters", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { ok: true, data: listChapters(app.db, req.user.id, id) };
  });

  app.post("/api/notebooks/:id/chapters", { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = chapterCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createChapter(app.db, req.user.id, id, parsed.data) };
  });

  app.patch("/api/chapters/:id", { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = chapterUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: updateChapter(app.db, req.user.id, id, parsed.data) };
  });

  app.delete("/api/chapters/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteChapter(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });
}
