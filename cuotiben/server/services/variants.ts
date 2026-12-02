import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Variant } from "../../shared/types";
import type { variantGenerateSchema, variantUpdateSchema } from "../../shared/schemas";
import type { Db } from "../db/client";
import { aiUsage, questions, subjects, variants } from "../db/schema";
import type { AiProvider } from "../providers/ai";
import { AppError } from "../errors";
import { createQuestion } from "./questions";

type GenerateInput = z.infer<typeof variantGenerateSchema>;
type UpdateInput = z.infer<typeof variantUpdateSchema>;
type VariantRow = typeof variants.$inferSelect;

function toVariant(row: VariantRow): Variant {
  return {
    id: row.id,
    userId: row.userId,
    questionId: row.questionId,
    stemMd: row.stemMd,
    options: row.optionsJson,
    answerMd: row.answerMd,
    explanationMd: row.explanationMd,
    difficulty: row.difficulty,
    knowledgePoints: row.knowledgePoints,
    status: row.status,
    model: row.model,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function loadQuestion(db: Db, userId: string, questionId: string) {
  const row = db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.id, questionId),
        eq(questions.userId, userId),
        inArray(questions.status, ["active", "archived"])
      )
    )
    .get();
  if (!row) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  return row;
}

function loadVariant(db: Db, userId: string, id: string) {
  const row = db
    .select()
    .from(variants)
    .where(
      and(
        eq(variants.id, id),
        eq(variants.userId, userId),
        inArray(variants.status, ["draft", "saved"])
      )
    )
    .get();
  if (!row) throw new AppError(404, "VARIANT_NOT_FOUND", "变式题不存在");
  return row;
}

export function listVariants(db: Db, userId: string, questionId: string): Variant[] {
  loadQuestion(db, userId, questionId);
  return db
    .select()
    .from(variants)
    .where(
      and(
        eq(variants.userId, userId),
        eq(variants.questionId, questionId),
        inArray(variants.status, ["draft", "saved"])
      )
    )
    .orderBy(desc(variants.createdAt))
    .all()
    .map(toVariant);
}

export function getVariant(db: Db, userId: string, id: string): Variant {
  return toVariant(loadVariant(db, userId, id));
}

export async function generateVariants(
  deps: { db: Db; ai: AiProvider },
  userId: string,
  questionId: string,
  input: GenerateInput
): Promise<Variant[]> {
  const { db, ai } = deps;
  const questionRow = loadQuestion(db, userId, questionId);
  if (questionRow.status !== "active") {
    throw new AppError(409, "QUESTION_ARCHIVED", "归档题目不能生成变式题");
  }
  const subject = db.select().from(subjects).where(eq(subjects.id, questionRow.subjectId)).get();
  const question = {
    ...questionRow,
    tags: [],
    assets: [],
    attemptCount: 0,
    wrongCount: 0,
    lastAttempt: null,
    mastery: "new" as const
  };

  const generated = await ai.generateVariants({
    question,
    subjectName: subject?.name ?? "综合",
    count: input.count,
    difficulty: input.difficulty
  });

  const now = Date.now();
  db.transaction((tx) => {
    generated.variants.forEach((variant) => {
      tx.insert(variants)
        .values({
          id: randomUUID(),
          userId,
          questionId,
          stemMd: variant.stemMd,
          optionsJson: variant.options ?? null,
          answerMd: variant.answerMd,
          explanationMd: variant.explanationMd,
          difficulty: variant.difficulty,
          knowledgePoints: variant.knowledgePoints,
          status: "saved",
          model: generated.usage?.model ?? null,
          createdAt: now,
          updatedAt: now
        })
        .run();
    });
    if (generated.usage) {
      tx.insert(aiUsage)
        .values({
          id: randomUUID(),
          userId,
          type: "variant",
          model: generated.usage.model,
          inputTokens: generated.usage.inputTokens,
          outputTokens: generated.usage.outputTokens,
          costCents: 0,
          createdAt: now
        })
        .run();
    }
  });

  return listVariants(db, userId, questionId);
}

export function updateVariant(
  db: Db,
  userId: string,
  id: string,
  input: UpdateInput
): Variant {
  const existing = loadVariant(db, userId, id);
  db.update(variants)
    .set({
      stemMd: input.stemMd ?? existing.stemMd,
      optionsJson: input.options === undefined ? existing.optionsJson : input.options,
      answerMd: input.answerMd ?? existing.answerMd,
      explanationMd: input.explanationMd ?? existing.explanationMd,
      difficulty: input.difficulty ?? existing.difficulty,
      knowledgePoints: input.knowledgePoints ?? existing.knowledgePoints,
      status: "saved",
      updatedAt: Date.now()
    })
    .where(and(eq(variants.id, id), eq(variants.userId, userId)))
    .run();
  return getVariant(db, userId, id);
}

export function deleteVariant(db: Db, userId: string, id: string) {
  loadVariant(db, userId, id);
  db.update(variants)
    .set({ status: "deleted", updatedAt: Date.now() })
    .where(and(eq(variants.id, id), eq(variants.userId, userId)))
    .run();
}

export function convertVariantToQuestion(db: Db, userId: string, id: string) {
  const variant = loadVariant(db, userId, id);
  const original = loadQuestion(db, userId, variant.questionId);
  return createQuestion(db, userId, {
    subjectId: original.subjectId,
    notebookId: original.notebookId,
    chapterId: original.chapterId,
    stemMd: variant.stemMd,
    source: "AI变式",
    answerText: variant.answerMd,
    answerKey: null,
    tagIds: []
  });
}
