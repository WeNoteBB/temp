import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Notebook, NotebookChapter } from "../../shared/types";
import type {
  chapterCreateSchema,
  chapterUpdateSchema,
  notebookCreateSchema,
  notebookUpdateSchema
} from "../../shared/schemas";
import type { Db } from "../db/client";
import {
  curriculumEditions,
  curriculumNodes,
  curriculumVolumes,
  notebookChapters,
  notebooks,
  questions,
  subjects
} from "../db/schema";
import { AppError } from "../errors";

export type NotebookCreateInput = z.infer<typeof notebookCreateSchema>;
export type NotebookUpdateInput = z.infer<typeof notebookUpdateSchema>;
export type ChapterCreateInput = z.infer<typeof chapterCreateSchema>;
export type ChapterUpdateInput = z.infer<typeof chapterUpdateSchema>;

export interface NotebookDetail extends Notebook {
  chapters: NotebookChapter[];
}

function toNotebook(row: typeof notebooks.$inferSelect, questionCount = 0): Notebook {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    subjectId: row.subjectId,
    stage: row.stage,
    grade: row.grade,
    editionId: row.editionId,
    color: row.color,
    intro: row.intro,
    sort: row.sort,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    questionCount
  };
}

function ownedNotebook(db: Db, userId: string, id: string) {
  const row = db
    .select()
    .from(notebooks)
    .where(and(eq(notebooks.id, id), eq(notebooks.userId, userId)))
    .get();
  if (!row) throw new AppError(404, "NOTEBOOK_NOT_FOUND", "错题本不存在");
  return row;
}

export function listNotebooks(db: Db, userId: string): Notebook[] {
  const rows = db
    .select()
    .from(notebooks)
    .where(eq(notebooks.userId, userId))
    .orderBy(asc(notebooks.sort), asc(notebooks.createdAt))
    .all();
  const counts = db
    .select({ notebookId: questions.notebookId, count: sql<number>`count(*)` })
    .from(questions)
    .where(
      and(
        eq(questions.userId, userId),
        eq(questions.status, "active"),
        isNotNull(questions.notebookId)
      )
    )
    .groupBy(questions.notebookId)
    .all();
  const countMap = new Map(counts.map((row) => [row.notebookId, Number(row.count)]));
  return rows.map((row) => toNotebook(row, countMap.get(row.id) ?? 0));
}

export function getNotebook(db: Db, userId: string, id: string): NotebookDetail {
  const row = ownedNotebook(db, userId, id);
  const chapters = db
    .select()
    .from(notebookChapters)
    .where(eq(notebookChapters.notebookId, id))
    .orderBy(asc(notebookChapters.sort), asc(notebookChapters.createdAt))
    .all();
  const count = db
    .select({ count: sql<number>`count(*)` })
    .from(questions)
    .where(
      and(
        eq(questions.userId, userId),
        eq(questions.notebookId, id),
        eq(questions.status, "active")
      )
    )
    .get();
  return {
    ...toNotebook(row, Number(count?.count ?? 0)),
    chapters: chapters.map((chapter) => ({
      id: chapter.id,
      notebookId: chapter.notebookId,
      parentId: chapter.parentId,
      curriculumNodeId: chapter.curriculumNodeId,
      name: chapter.name,
      sort: chapter.sort
    }))
  };
}

function copyCurriculum(
  db: Db,
  notebookId: string,
  input: NotebookCreateInput
) {
  if (!input.editionId || input.stage === "other") return;
  const subject = db.select().from(subjects).where(eq(subjects.id, input.subjectId)).get();
  const edition = db
    .select()
    .from(curriculumEditions)
    .where(eq(curriculumEditions.id, input.editionId))
    .get();
  if (!edition || !subject) return;
  if (edition.stage !== input.stage || edition.subjectCode !== subject.code) {
    throw new AppError(400, "EDITION_INVALID", "教材版本与科目/学段不匹配");
  }

  const volumes = db
    .select()
    .from(curriculumVolumes)
    .where(eq(curriculumVolumes.editionId, input.editionId))
    .orderBy(asc(curriculumVolumes.grade), asc(curriculumVolumes.sort))
    .all()
    .filter((volume) => !input.grade || volume.grade === input.grade);
  if (volumes.length === 0) return;

  const now = Date.now();
  const volumeIds = volumes.map((volume) => volume.id);
  const nodes = db
    .select()
    .from(curriculumNodes)
    .where(inArray(curriculumNodes.volumeId, volumeIds))
    .orderBy(asc(curriculumNodes.sort))
    .all();
  const nodesByVolume = new Map<string, typeof nodes>();
  for (const node of nodes) {
    const list = nodesByVolume.get(node.volumeId) ?? [];
    list.push(node);
    nodesByVolume.set(node.volumeId, list);
  }

  db.transaction((tx) => {
    volumes.forEach((volume, volumeIndex) => {
      const volumeChapterId = randomUUID();
      tx.insert(notebookChapters)
        .values({
          id: volumeChapterId,
          notebookId,
          parentId: null,
          curriculumNodeId: null,
          name: `${volume.grade}年级${volume.volume}`,
          sort: volumeIndex,
          createdAt: now
        })
        .run();

      const map = new Map<string, string>();
      const volumeNodes = nodesByVolume.get(volume.id) ?? [];
      const tops = volumeNodes.filter((node) => !node.parentId && node.kind === "unit");
      tops.forEach((unit, unitIndex) => {
        const unitId = randomUUID();
        map.set(unit.id, unitId);
        tx.insert(notebookChapters)
          .values({
            id: unitId,
            notebookId,
            parentId: volumeChapterId,
            curriculumNodeId: unit.id,
            name: unit.name,
            sort: unitIndex,
            createdAt: now
          })
          .run();
      });
      volumeNodes
        .filter((node) => node.kind === "lesson")
        .forEach((lesson, lessonIndex) => {
          const parentId = lesson.parentId ? map.get(lesson.parentId) : null;
          if (!parentId) return;
          const lessonId = randomUUID();
          map.set(lesson.id, lessonId);
          tx.insert(notebookChapters)
            .values({
              id: lessonId,
              notebookId,
              parentId,
              curriculumNodeId: lesson.id,
              name: lesson.name,
              sort: lessonIndex,
              createdAt: now
            })
            .run();
        });
      volumeNodes
        .filter((node) => node.kind === "section")
        .forEach((section, sectionIndex) => {
          const parentId = section.parentId ? map.get(section.parentId) : null;
          if (!parentId) return;
          tx.insert(notebookChapters)
            .values({
              id: randomUUID(),
              notebookId,
              parentId,
              curriculumNodeId: section.id,
              name: section.name,
              sort: sectionIndex,
              createdAt: now
            })
            .run();
        });
    });
  });
}

export function createNotebook(
  db: Db,
  userId: string,
  input: NotebookCreateInput
): NotebookDetail {
  const subject = db.select().from(subjects).where(eq(subjects.id, input.subjectId)).get();
  if (!subject) throw new AppError(400, "SUBJECT_INVALID", "科目不存在");

  const id = randomUUID();
  const now = Date.now();
  db.insert(notebooks)
    .values({
      id,
      userId,
      title: input.title.trim(),
      subjectId: input.subjectId,
      stage: input.stage,
      grade: input.grade ?? null,
      editionId: input.editionId ?? null,
      color: input.color,
      intro: input.intro ?? null,
      createdAt: now,
      updatedAt: now
    })
    .run();

  copyCurriculum(db, id, input);
  return getNotebook(db, userId, id);
}

export function updateNotebook(
  db: Db,
  userId: string,
  id: string,
  input: NotebookUpdateInput
): NotebookDetail {
  ownedNotebook(db, userId, id);
  if (input.subjectId) {
    const subject = db.select().from(subjects).where(eq(subjects.id, input.subjectId)).get();
    if (!subject) throw new AppError(400, "SUBJECT_INVALID", "科目不存在");
  }
  db.update(notebooks)
    .set({
      title: input.title?.trim() ?? undefined,
      subjectId: input.subjectId ?? undefined,
      stage: input.stage ?? undefined,
      color: input.color ?? undefined,
      intro: input.intro === undefined ? undefined : input.intro,
      grade: input.grade === undefined ? undefined : input.grade,
      editionId: input.editionId === undefined ? undefined : input.editionId,
      sort: input.sort ?? undefined,
      updatedAt: Date.now()
    })
    .where(and(eq(notebooks.id, id), eq(notebooks.userId, userId)))
    .run();
  return getNotebook(db, userId, id);
}

export function listChapters(db: Db, userId: string, notebookId: string): NotebookChapter[] {
  ownedNotebook(db, userId, notebookId);
  return db
    .select()
    .from(notebookChapters)
    .where(eq(notebookChapters.notebookId, notebookId))
    .orderBy(asc(notebookChapters.sort), asc(notebookChapters.createdAt))
    .all()
    .map((chapter) => ({
      id: chapter.id,
      notebookId: chapter.notebookId,
      parentId: chapter.parentId,
      curriculumNodeId: chapter.curriculumNodeId,
      name: chapter.name,
      sort: chapter.sort
    }));
}

export function createChapter(
  db: Db,
  userId: string,
  notebookId: string,
  input: ChapterCreateInput
): NotebookChapter {
  ownedNotebook(db, userId, notebookId);
  if (input.parentId) {
    const parent = db
      .select()
      .from(notebookChapters)
      .where(
        and(
          eq(notebookChapters.id, input.parentId),
          eq(notebookChapters.notebookId, notebookId)
        )
      )
      .get();
    if (!parent) throw new AppError(400, "PARENT_INVALID", "上级章节不存在");
  }
  const id = randomUUID();
  db.insert(notebookChapters)
    .values({
      id,
      notebookId,
      parentId: input.parentId ?? null,
      curriculumNodeId: input.curriculumNodeId ?? null,
      name: input.name.trim(),
      sort: 9999,
      createdAt: Date.now()
    })
    .run();
  return db.select().from(notebookChapters).where(eq(notebookChapters.id, id)).get() as NotebookChapter;
}

function ownedChapter(db: Db, userId: string, id: string) {
  const row = db
    .select({ chapter: notebookChapters, notebook: notebooks })
    .from(notebookChapters)
    .innerJoin(notebooks, eq(notebooks.id, notebookChapters.notebookId))
    .where(and(eq(notebookChapters.id, id), eq(notebooks.userId, userId)))
    .get();
  if (!row) throw new AppError(404, "CHAPTER_NOT_FOUND", "章节不存在");
  return row;
}

export function updateChapter(
  db: Db,
  userId: string,
  id: string,
  input: ChapterUpdateInput
): NotebookChapter {
  ownedChapter(db, userId, id);
  db.update(notebookChapters)
    .set({
      name: input.name?.trim() ?? undefined,
      sort: input.sort ?? undefined
    })
    .where(eq(notebookChapters.id, id))
    .run();
  return db.select().from(notebookChapters).where(eq(notebookChapters.id, id)).get() as NotebookChapter;
}

export function deleteChapter(db: Db, userId: string, id: string) {
  const { chapter } = ownedChapter(db, userId, id);
  const all = db
    .select()
    .from(notebookChapters)
    .where(eq(notebookChapters.notebookId, chapter.notebookId))
    .all();
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of all) {
      if (row.parentId && ids.has(row.parentId) && !ids.has(row.id)) {
        ids.add(row.id);
        changed = true;
      }
    }
  }
  db.transaction((tx) => {
    tx.update(questions)
      .set({ chapterId: null })
      .where(inArray(questions.chapterId, [...ids]))
      .run();
    tx.delete(notebookChapters).where(inArray(notebookChapters.id, [...ids])).run();
  });
}

export function deleteNotebook(db: Db, userId: string, id: string) {
  ownedNotebook(db, userId, id);
  db.transaction((tx) => {
    tx.update(questions)
      .set({ notebookId: null, chapterId: null })
      .where(and(eq(questions.userId, userId), eq(questions.notebookId, id)))
      .run();
    tx.delete(notebookChapters).where(eq(notebookChapters.notebookId, id)).run();
    tx.delete(notebooks).where(and(eq(notebooks.id, id), eq(notebooks.userId, userId))).run();
  });
}

export function ensureDefaultNotebook(db: Db, userId: string, subjectId: number): string {
  const existing = db
    .select()
    .from(notebooks)
    .where(and(eq(notebooks.userId, userId), eq(notebooks.subjectId, subjectId)))
    .orderBy(asc(notebooks.sort), asc(notebooks.createdAt))
    .get();
  if (existing) return existing.id;
  const subject = db.select().from(subjects).where(eq(subjects.id, subjectId)).get();
  const id = randomUUID();
  const now = Date.now();
  db.insert(notebooks)
    .values({
      id,
      userId,
      title: `未分类${subject ? `·${subject.name}` : ""}`,
      subjectId,
      stage: "other",
      grade: null,
      editionId: null,
      color: "#94a3b8",
      createdAt: now,
      updatedAt: now
    })
    .run();
  return id;
}
