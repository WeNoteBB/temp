import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import type { z } from "zod";
import type { Attempt } from "../../shared/types";
import type { attemptCreateSchema } from "../../shared/schemas";
import type { Db } from "../db/client";
import { attempts, questions, variants } from "../db/schema";
import { AppError } from "../errors";

function assertTarget(db: Db, userId: string, targetType: "question" | "variant", targetId: string) {
  if (targetType === "question") {
    const row = db
      .select()
      .from(questions)
      .where(and(eq(questions.id, targetId), eq(questions.userId, userId), eq(questions.status, "active")))
      .get();
    if (!row) throw new AppError(404, "TARGET_NOT_FOUND", "题目不存在");
    return row;
  }
  const row = db
    .select()
    .from(variants)
    .where(and(eq(variants.id, targetId), eq(variants.userId, userId), eq(variants.status, "saved")))
    .get();
  if (!row) throw new AppError(404, "TARGET_NOT_FOUND", "变式题不存在");
  return null;
}

function normalizeAnswer(value: string) {
  return value.replace(/\s+/g, "").toLowerCase();
}

function autoGrade(
  question: typeof questions.$inferSelect,
  answerText: string
): "correct" | "wrong" | null {
  if (!question.answerText) return null;
  if (question.questionType === "choice") {
    return normalizeAnswer(question.answerText) === normalizeAnswer(answerText) ? "correct" : "wrong";
  }
  if (question.questionType === "fill") {
    const expected = question.answerText.split("||").map(normalizeAnswer);
    const actual = answerText.split("||").map(normalizeAnswer);
    if (actual.length !== expected.length) return "wrong";
    return expected.every((value, index) => value === actual[index]) ? "correct" : "wrong";
  }
  return null;
}

export function createAttempt(
  db: Db,
  userId: string,
  input: z.infer<typeof attemptCreateSchema>
): Attempt {
  const target = assertTarget(db, userId, input.targetType, input.targetId);
  const existing = db.select().from(attempts).where(eq(attempts.idempotencyKey, input.idempotencyKey)).get();
  if (existing) {
    if (existing.userId !== userId) throw new AppError(409, "IDEMPOTENCY_CONFLICT", "提交冲突");
    return existing as Attempt;
  }
  const auto =
    input.targetType === "question" && input.answerText
      ? autoGrade(target as typeof questions.$inferSelect, input.answerText)
      : null;
  const id = randomUUID();
  db.insert(attempts)
    .values({
      id,
      userId,
      targetType: input.targetType,
      targetId: input.targetId,
      result: auto ?? input.result,
      durationMs: input.durationMs ?? null,
      imageKey: input.imageKey ?? null,
      mode: input.mode ?? null,
      note: input.note ?? null,
      answerText: input.answerText ?? null,
      audioKey: input.audioKey ?? null,
      transcript: input.transcript ?? null,
      gradeSource: auto ? "auto" : (input.gradeSource ?? "manual"),
      aiFeedback: input.aiFeedback ?? null,
      idempotencyKey: input.idempotencyKey,
      createdAt: Date.now()
    })
    .run();
  return db.select().from(attempts).where(eq(attempts.id, id)).get() as Attempt;
}

export interface AttemptFilters {
  targetType?: "question" | "variant";
  targetId?: string;
  from?: number;
  to?: number;
  limit?: number;
}

export function listAttempts(db: Db, userId: string, filters: AttemptFilters = {}): Attempt[] {
  const conditions = [eq(attempts.userId, userId)];
  if (filters.targetType) conditions.push(eq(attempts.targetType, filters.targetType));
  if (filters.targetId) conditions.push(eq(attempts.targetId, filters.targetId));
  if (filters.from) conditions.push(gte(attempts.createdAt, filters.from));
  if (filters.to) conditions.push(lte(attempts.createdAt, filters.to));
  return db
    .select()
    .from(attempts)
    .where(and(...conditions))
    .orderBy(desc(attempts.createdAt))
    .limit(Math.min(filters.limit ?? 100, 500))
    .all() as Attempt[];
}

export function deleteAttempt(db: Db, userId: string, id: string) {
  const row = db.select().from(attempts).where(eq(attempts.id, id)).get();
  if (!row || row.userId !== userId) throw new AppError(404, "ATTEMPT_NOT_FOUND", "订正记录不存在");
  db.delete(attempts).where(and(eq(attempts.id, id), eq(attempts.userId, userId))).run();
}
