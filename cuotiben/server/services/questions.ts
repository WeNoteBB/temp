import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, like, lte, or } from "drizzle-orm";
import type { z } from "zod";
import type {
  Attempt,
  BBox,
  Mastery,
  Question,
  QuestionAsset,
  Tag
} from "../../shared/types";
import type {
  assetCreateSchema,
  questionCreateSchema,
  questionUpdateSchema
} from "../../shared/schemas";
import type { Db } from "../db/client";
import {
  attempts,
  notebookChapters,
  notebooks,
  questionAssets,
  questionTags,
  questions,
  subjects,
  tags
} from "../db/schema";
import { AppError } from "../errors";

export function stripMarkdown(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~\-]/g, " ")
    .replace(/\$([^$]*)\$/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function masteryOf(list: Attempt[]): Mastery {
  if (list.length === 0) return "new";
  if (list.length >= 2 && list[0].result === "correct" && list[1].result === "correct") {
    return "mastered";
  }
  return "learning";
}

export function assertTags(db: Db, userId: string, tagIds: string[]) {
  const unique = [...new Set(tagIds)];
  if (unique.length === 0) return;
  const found = db
    .select()
    .from(tags)
    .where(
      and(
        inArray(tags.id, unique),
        eq(tags.active, true),
        or(isNull(tags.userId), eq(tags.userId, userId))
      )
    )
    .all();
  if (found.length !== unique.length) {
    throw new AppError(400, "TAG_INVALID", "标签不存在或无权使用");
  }
}

export function assertSubject(db: Db, subjectId: number) {
  const subject = db.select().from(subjects).where(eq(subjects.id, subjectId)).get();
  if (!subject) throw new AppError(400, "SUBJECT_INVALID", "科目不存在");
}

function assertNotebook(db: Db, userId: string, notebookId: string | null | undefined) {
  if (!notebookId) return;
  const row = db
    .select()
    .from(notebooks)
    .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, userId)))
    .get();
  if (!row) throw new AppError(400, "NOTEBOOK_INVALID", "错题本不存在");
}

function hydrate(db: Db, userId: string, rows: Array<typeof questions.$inferSelect>): Question[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const tagRows = db
    .select({ questionId: questionTags.questionId, tag: tags })
    .from(questionTags)
    .innerJoin(tags, eq(tags.id, questionTags.tagId))
    .where(inArray(questionTags.questionId, ids))
    .all();
  const assetRows = db
    .select()
    .from(questionAssets)
    .where(inArray(questionAssets.questionId, ids))
    .orderBy(questionAssets.sort)
    .all();
  const attemptRows = db
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        eq(attempts.targetType, "question"),
        inArray(attempts.targetId, ids)
      )
    )
    .orderBy(desc(attempts.createdAt))
    .all();

  const tagMap = new Map<string, Tag[]>();
  for (const row of tagRows) {
    const list = tagMap.get(row.questionId) ?? [];
    list.push(row.tag as Tag);
    tagMap.set(row.questionId, list);
  }
  const assetMap = new Map<string, QuestionAsset[]>();
  for (const row of assetRows) {
    const list = assetMap.get(row.questionId) ?? [];
    list.push({
      id: row.id,
      questionId: row.questionId,
      kind: row.kind,
      ossKey: row.ossKey,
      width: row.width,
      height: row.height,
      bbox: row.bbox as BBox | null,
      sort: row.sort
    });
    assetMap.set(row.questionId, list);
  }
  const attemptMap = new Map<string, Attempt[]>();
  for (const row of attemptRows) {
    const list = attemptMap.get(row.targetId) ?? [];
    list.push(row as Attempt);
    attemptMap.set(row.targetId, list);
  }

  return rows.map((row) => {
    const list = attemptMap.get(row.id) ?? [];
    return {
      ...row,
      pageBbox: row.pageBbox as BBox | null,
      options: row.optionsJson ?? null,
      aiGrade: row.aiGradeJson ?? null,
      tags: tagMap.get(row.id) ?? [],
      assets: assetMap.get(row.id) ?? [],
      attemptCount: list.length,
      wrongCount: list.filter((a) => a.result === "wrong").length,
      lastAttempt: list[0] ?? null,
      mastery: masteryOf(list)
    } as Question;
  });
}

export interface QuestionFilters {
  subjectId?: number;
  notebookId?: string;
  chapterId?: string;
  tagIds?: string[];
  q?: string;
  status?: "active" | "archived";
  mastery?: Mastery;
  from?: number;
  to?: number;
  sort?: "recent" | "errors" | "recentAttempt";
  limit?: number;
  offset?: number;
}

export function listQuestions(db: Db, userId: string, filters: QuestionFilters = {}): Question[] {
  const conditions = [
    eq(questions.userId, userId),
    eq(questions.status, filters.status ?? "active")
  ];
  if (filters.subjectId) conditions.push(eq(questions.subjectId, filters.subjectId));
  if (filters.notebookId) conditions.push(eq(questions.notebookId, filters.notebookId));
  if (filters.chapterId) conditions.push(eq(questions.chapterId, filters.chapterId));
  if (filters.q) conditions.push(like(questions.stemPlain, `%${filters.q}%`));
  if (filters.from) conditions.push(gte(questions.createdAt, filters.from));
  if (filters.to) conditions.push(lte(questions.createdAt, filters.to));

  if (filters.tagIds && filters.tagIds.length > 0) {
    const tagged = db
      .select({ questionId: questionTags.questionId })
      .from(questionTags)
      .where(inArray(questionTags.tagId, filters.tagIds))
      .all();
    const ids = [...new Set(tagged.map((r) => r.questionId))];
    if (ids.length === 0) return [];
    conditions.push(inArray(questions.id, ids));
  }

  const rows = db
    .select()
    .from(questions)
    .where(and(...conditions))
    .orderBy(desc(questions.createdAt))
    .all();
  let result = hydrate(db, userId, rows);

  if (filters.mastery) {
    result = result.filter((question) => question.mastery === filters.mastery);
  }

  if (filters.sort === "errors") {
    result = result.sort((a, b) => b.wrongCount - a.wrongCount);
  } else if (filters.sort === "recentAttempt") {
    result = result.sort((a, b) => (b.lastAttempt?.createdAt ?? 0) - (a.lastAttempt?.createdAt ?? 0));
  }

  const offset = filters.offset ?? 0;
  const limit = Math.min(filters.limit ?? 50, 200);
  return result.slice(offset, offset + limit);
}

export function getQuestion(db: Db, userId: string, id: string): Question {
  const row = db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.id, id),
        eq(questions.userId, userId),
        inArray(questions.status, ["active", "archived"])
      )
    )
    .get();
  if (!row) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  return hydrate(db, userId, [row])[0];
}

export function setQuestionStatus(
  db: Db,
  userId: string,
  id: string,
  status: "active" | "archived"
): Question {
  const existing = db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.id, id),
        eq(questions.userId, userId),
        inArray(questions.status, ["active", "archived"])
      )
    )
    .get();
  if (!existing) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  db.update(questions)
    .set({ status, updatedAt: Date.now() })
    .where(and(eq(questions.id, id), eq(questions.userId, userId)))
    .run();
  return getQuestion(db, userId, id);
}

export function createQuestion(
  db: Db,
  userId: string,
  input: z.infer<typeof questionCreateSchema>
): Question {
  assertSubject(db, input.subjectId);
  assertNotebook(db, userId, input.notebookId);
  assertTags(db, userId, input.tagIds);
  const id = randomUUID();
  const now = Date.now();
  db.transaction((tx) => {
    tx.insert(questions)
      .values({
        id,
        userId,
        subjectId: input.subjectId,
        notebookId: input.notebookId ?? null,
        chapterId: input.chapterId ?? null,
        stemMd: input.stemMd,
        stemPlain: stripMarkdown(input.stemMd),
        source: input.source ?? null,
        answerText: input.answerText ?? null,
        answerKey: input.answerKey ?? null,
        questionType: input.questionType ?? "subjective",
        optionsJson: input.options ?? null,
        blankCount: input.blankCount ?? 0,
        retellMd: input.retellMd ?? null,
        summaryMd: input.summaryMd ?? null,
        retellAudioKey: input.retellAudioKey ?? null,
        createdAt: now,
        updatedAt: now
      })
      .run();
    for (const tagId of [...new Set(input.tagIds)]) {
      tx.insert(questionTags).values({ questionId: id, tagId }).onConflictDoNothing().run();
    }
  });
  return getQuestion(db, userId, id);
}

export function updateQuestion(
  db: Db,
  userId: string,
  id: string,
  input: z.infer<typeof questionUpdateSchema>
): Question {
  const existing = db
    .select()
    .from(questions)
    .where(and(eq(questions.id, id), eq(questions.userId, userId), eq(questions.status, "active")))
    .get();
  if (!existing) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  if (input.subjectId) assertSubject(db, input.subjectId);
  if (input.notebookId !== undefined) assertNotebook(db, userId, input.notebookId);
  if (input.tagIds) assertTags(db, userId, input.tagIds);

  const now = Date.now();
  db.transaction((tx) => {
    tx.update(questions)
      .set({
        subjectId: input.subjectId ?? existing.subjectId,
        notebookId: input.notebookId === undefined ? existing.notebookId : input.notebookId,
        chapterId: input.chapterId === undefined ? existing.chapterId : input.chapterId,
        stemMd: input.stemMd ?? existing.stemMd,
        stemPlain: input.stemMd ? stripMarkdown(input.stemMd) : existing.stemPlain,
        source: input.source === undefined ? existing.source : input.source,
        answerText: input.answerText === undefined ? existing.answerText : input.answerText,
        answerKey: input.answerKey === undefined ? existing.answerKey : input.answerKey,
        questionType: input.questionType ?? existing.questionType,
        optionsJson: input.options === undefined ? existing.optionsJson : input.options,
        blankCount: input.blankCount ?? existing.blankCount,
        retellMd: input.retellMd === undefined ? existing.retellMd : input.retellMd,
        summaryMd: input.summaryMd === undefined ? existing.summaryMd : input.summaryMd,
        retellAudioKey:
          input.retellAudioKey === undefined ? existing.retellAudioKey : input.retellAudioKey,
        updatedAt: now
      })
      .where(and(eq(questions.id, id), eq(questions.userId, userId)))
      .run();
    if (input.tagIds) {
      tx.delete(questionTags).where(eq(questionTags.questionId, id)).run();
      for (const tagId of [...new Set(input.tagIds)]) {
        tx.insert(questionTags).values({ questionId: id, tagId }).onConflictDoNothing().run();
      }
    }
  });
  return getQuestion(db, userId, id);
}

export function deleteQuestion(db: Db, userId: string, id: string) {
  const existing = db
    .select()
    .from(questions)
    .where(and(eq(questions.id, id), eq(questions.userId, userId), eq(questions.status, "active")))
    .get();
  if (!existing) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  db.update(questions)
    .set({ status: "deleted", updatedAt: Date.now() })
    .where(and(eq(questions.id, id), eq(questions.userId, userId)))
    .run();
}

export function addAsset(
  db: Db,
  userId: string,
  questionId: string,
  input: z.infer<typeof assetCreateSchema>
): QuestionAsset {
  const question = db
    .select()
    .from(questions)
    .where(and(eq(questions.id, questionId), eq(questions.userId, userId), eq(questions.status, "active")))
    .get();
  if (!question) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  const id = randomUUID();
  db.insert(questionAssets)
    .values({
      id,
      questionId,
      kind: input.kind,
      ossKey: input.ossKey,
      width: input.width ?? null,
      height: input.height ?? null,
      bbox: (input.bbox as BBox | null | undefined) ?? null,
      sort: input.sort ?? 0
    })
    .run();
  return db.select().from(questionAssets).where(eq(questionAssets.id, id)).get() as QuestionAsset;
}

export function deleteAsset(
  db: Db,
  userId: string,
  questionId: string,
  assetId: string
): QuestionAsset {
  const question = db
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
  if (!question) throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  const asset = db
    .select()
    .from(questionAssets)
    .where(and(eq(questionAssets.id, assetId), eq(questionAssets.questionId, questionId)))
    .get();
  if (!asset) throw new AppError(404, "ASSET_NOT_FOUND", "配图不存在");
  db.delete(questionAssets).where(eq(questionAssets.id, assetId)).run();
  return asset as QuestionAsset;
}
