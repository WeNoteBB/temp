import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { and, eq, inArray } from "drizzle-orm";
import {
  aiUsage,
  attempts,
  captures,
  questionAssets,
  questions,
  questionTags,
  sessions,
  tags,
  users,
  variants
} from "../db/schema";
import { COOKIE, requireAuth } from "../auth/session";

export async function accountRoutes(app: FastifyInstance) {
  app.get("/api/account/export", { preHandler: requireAuth }, async (req) => {
    const userId = req.user.id;
    const questionRows = app.db
      .select()
      .from(questions)
      .where(and(eq(questions.userId, userId), inArray(questions.status, ["active", "archived"])))
      .all();
    const questionIds = questionRows.map((question) => question.id);

    return {
      ok: true,
      data: {
        exportedAt: Date.now(),
        user: req.user,
        tags: app.db.select().from(tags).where(eq(tags.userId, userId)).all(),
        questions: questionRows,
        questionTags: questionIds.length
          ? app.db
              .select()
              .from(questionTags)
              .where(inArray(questionTags.questionId, questionIds))
              .all()
          : [],
        questionAssets: questionIds.length
          ? app.db
              .select()
              .from(questionAssets)
              .where(inArray(questionAssets.questionId, questionIds))
              .all()
          : [],
        attempts: app.db.select().from(attempts).where(eq(attempts.userId, userId)).all(),
        captures: app.db.select().from(captures).where(eq(captures.userId, userId)).all(),
        variants: app.db.select().from(variants).where(eq(variants.userId, userId)).all()
      }
    };
  });

  app.delete("/api/account", { preHandler: requireAuth }, async (req, reply) => {
    const userId = req.user.id;
    const questionRows = app.db
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.userId, userId))
      .all();
    const questionIds = questionRows.map((question) => question.id);

    app.db.transaction((tx) => {
      if (questionIds.length) {
        tx.delete(questionTags).where(inArray(questionTags.questionId, questionIds)).run();
        tx.delete(questionAssets).where(inArray(questionAssets.questionId, questionIds)).run();
      }
      tx.delete(attempts).where(eq(attempts.userId, userId)).run();
      tx.delete(variants).where(eq(variants.userId, userId)).run();
      tx.delete(captures).where(eq(captures.userId, userId)).run();
      tx.delete(questions).where(eq(questions.userId, userId)).run();
      tx.delete(tags).where(eq(tags.userId, userId)).run();
      tx.delete(aiUsage).where(eq(aiUsage.userId, userId)).run();
      tx.delete(sessions).where(eq(sessions.userId, userId)).run();
      tx.delete(users).where(eq(users.id, userId)).run();
    });

    await rm(join(app.config.uploadDir, "u", userId), { recursive: true, force: true });
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true, data: { ok: true } };
  });
}
