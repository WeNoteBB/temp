import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { z as zod } from "zod";
import sharp from "sharp";
import type { BBox, Capture, CaptureQuestion, CaptureResult } from "../../shared/types";
import {
  captureBoxesSchema,
  captureConfirmSchema,
  captureCreateSchema,
  pageExtractionSchema
} from "../../shared/schemas";
import { clampBbox } from "../../shared/geometry";
import type { Db } from "../db/client";
import {
  captures,
  jobs,
  notebooks,
  questionAssets,
  questions,
  questionTags,
  subjects
} from "../db/schema";
import type { StorageProvider } from "../providers/storage";
import type { OcrProvider } from "../providers/ocr";
import { enqueueJob, type JobHandlerContext } from "../jobs/worker";
import { AppError } from "../errors";
import { assertSubject, assertTags, stripMarkdown } from "./questions";
import { ensureDefaultNotebook } from "./notebooks";

export type CaptureCreateInput = z.infer<typeof captureCreateSchema>;
export type CaptureBoxesInput = z.infer<typeof captureBoxesSchema>;
export type CaptureConfirmInput = z.infer<typeof captureConfirmSchema>;

function toCapture(row: typeof captures.$inferSelect): Capture {
  return {
    id: row.id,
    subjectId: row.subjectId,
    notebookId: row.notebookId,
    chapterId: row.chapterId,
    pageKey: row.pageKey,
    status: row.status,
    provider: row.provider,
    result: (row.resultJson as CaptureResult | null) ?? null,
    error: row.error,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function loadOwnedCapture(db: Db, userId: string, id: string) {
  const row = db
    .select()
    .from(captures)
    .where(and(eq(captures.id, id), eq(captures.userId, userId)))
    .get();
  if (!row) throw new AppError(404, "CAPTURE_NOT_FOUND", "拍题记录不存在");
  return row;
}

function assertPageKey(userId: string, pageKey: string) {
  const prefix = `u/${userId}/capture/`;
  if (!pageKey.startsWith(prefix) || pageKey.includes("..") || pageKey.startsWith("/")) {
    throw new AppError(400, "PAGE_KEY_INVALID", "图片地址无效");
  }
}

function hasActiveJob(db: Pick<Db, "select">, captureId: string) {
  const rows = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.type, "capture_process"), inArray(jobs.status, ["pending", "running"])))
    .all();
  return rows.some(
    (row) => (row.payloadJson as { captureId?: string }).captureId === captureId
  );
}

function inferQuestionType(question: CaptureQuestion): {
  questionType: "choice" | "fill" | "subjective";
  blankCount: number;
} {
  if (question.questionType) {
    return {
      questionType: question.questionType,
      blankCount: question.questionType === "fill" ? Math.max(1, question.blankCount ?? 1) : 0
    };
  }
  if (question.options?.length) return { questionType: "choice", blankCount: 0 };
  const blanks = question.stemMd.match(/_{2,}|（\s*）|\(\s*\)/g)?.length ?? 0;
  if (blanks > 0) return { questionType: "fill", blankCount: Math.min(20, blanks) };
  return { questionType: "subjective", blankCount: 0 };
}

function clampQuestion(question: CaptureQuestion): CaptureQuestion {
  return {
    ...question,
    bbox: clampBbox(question.bbox),
    subquestions: question.subquestions?.map((subquestion) =>
      subquestion.bbox ? { ...subquestion, bbox: clampBbox(subquestion.bbox) } : subquestion
    ),
    figures: question.figures?.map((figure) => ({
      ...figure,
      bbox: clampBbox(figure.bbox)
    }))
  };
}

export function getCapture(db: Db, userId: string, id: string): Capture {
  return toCapture(loadOwnedCapture(db, userId, id));
}

export function listCaptures(db: Db, userId: string, limit = 30): Capture[] {
  return db
    .select()
    .from(captures)
    .where(eq(captures.userId, userId))
    .orderBy(desc(captures.createdAt))
    .limit(Math.min(limit, 100))
    .all()
    .map(toCapture);
}

export function createCapture(db: Db, userId: string, input: CaptureCreateInput): Capture {
  assertSubject(db, input.subjectId);
  assertPageKey(userId, input.pageKey);
  let notebookId = input.notebookId ?? null;
  if (notebookId) {
    const notebook = db
      .select()
      .from(notebooks)
      .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, userId)))
      .get();
    if (!notebook) throw new AppError(400, "NOTEBOOK_INVALID", "错题本不存在");
  } else {
    notebookId = ensureDefaultNotebook(db, userId, input.subjectId);
  }
  if (input.clientKey) {
    const existing = db
      .select()
      .from(captures)
      .where(and(eq(captures.userId, userId), eq(captures.clientKey, input.clientKey)))
      .get();
    if (existing) return toCapture(existing);
  }
  const id = randomUUID();
  const now = Date.now();
  db.transaction((tx) => {
    tx.insert(captures)
      .values({
        id,
        userId,
        subjectId: input.subjectId,
        notebookId,
        chapterId: input.chapterId ?? null,
        pageKey: input.pageKey,
        status: "uploaded",
        clientKey: input.clientKey ?? null,
        createdAt: now,
        updatedAt: now
      })
      .run();
    enqueueJob(tx, "capture_process", { captureId: id, userId });
  });
  return getCapture(db, userId, id);
}

export function enqueueProcess(db: Db, userId: string, id: string): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status === "confirmed") {
    throw new AppError(409, "CAPTURE_CONFIRMED", "这页已经入库");
  }
  if (row.status === "review") {
    return toCapture(row);
  }
  if (row.status === "failed") {
    throw new AppError(409, "CAPTURE_STATE", "拍题失败，请先重试或手动框选");
  }
  if (row.status === "processing" && hasActiveJob(db, id)) {
    return toCapture(row);
  }
  db.transaction((tx) => {
    if (hasActiveJob(tx, id)) return;
    enqueueJob(tx, "capture_process", { captureId: id, userId });
    tx.update(captures).set({ updatedAt: Date.now() }).where(eq(captures.id, id)).run();
  });
  return getCapture(db, userId, id);
}

export function saveBoxes(db: Db, userId: string, id: string, input: CaptureBoxesInput): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status !== "review") {
    throw new AppError(409, "CAPTURE_STATE", "当前状态不能编辑框");
  }
  const existing = row.resultJson as CaptureResult | null;
  if (!existing) throw new AppError(409, "CAPTURE_STATE", "切题结果不存在");
  const questions = input.questions.map(clampQuestion);
  const result: CaptureResult = { ...existing, questions };
  const updated = db
    .update(captures)
    .set({ resultJson: result, updatedAt: Date.now() })
    .where(and(eq(captures.id, id), eq(captures.userId, userId), eq(captures.status, "review")))
    .run();
  if (updated.changes === 0) {
    throw new AppError(409, "CAPTURE_STATE", "当前状态不能编辑框");
  }
  return getCapture(db, userId, id);
}

export function retryCapture(db: Db, userId: string, id: string): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status !== "failed") {
    throw new AppError(409, "CAPTURE_STATE", "只有失败的拍题可以重试");
  }
  db.transaction((tx) => {
    const updated = tx
      .update(captures)
      .set({
        status: "uploaded",
        error: null,
        resultJson: null,
        provider: null,
        updatedAt: Date.now()
      })
      .where(and(eq(captures.id, id), eq(captures.userId, userId), eq(captures.status, "failed")))
      .run();
    if (updated.changes === 0) {
      throw new AppError(409, "CAPTURE_STATE", "只有失败的拍题可以重试");
    }
    if (!hasActiveJob(tx, id)) {
      enqueueJob(tx, "capture_process", { captureId: id, userId });
    }
  });
  return getCapture(db, userId, id);
}

export function manualReview(db: Db, userId: string, id: string): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status !== "failed") {
    throw new AppError(409, "CAPTURE_STATE", "只有失败的拍题可以手动框选");
  }
  db.update(captures)
    .set({
      status: "review",
      provider: "manual",
      error: null,
      resultJson: { questions: [], provider: "manual", raw: { manual: true } },
      updatedAt: Date.now()
    })
    .where(and(eq(captures.id, id), eq(captures.userId, userId)))
    .run();
  return getCapture(db, userId, id);
}

interface PreparedPage {
  upright: Buffer;
  width: number;
  height: number;
}

async function preparePage(page: Buffer): Promise<PreparedPage> {
  const upright = await sharp(page).rotate().toBuffer();
  const meta = await sharp(upright).metadata();
  if (!meta.width || !meta.height) throw new Error("图片读取失败");
  return { upright, width: meta.width, height: meta.height };
}

async function cropQuestion(page: PreparedPage, bbox: BBox) {
  const { upright, width, height } = page;
  const left = Math.max(0, Math.min(width - 1, Math.round(bbox[0] * width)));
  const top = Math.max(0, Math.min(height - 1, Math.round(bbox[1] * height)));
  const cropWidth = Math.max(1, Math.min(width - left, Math.round(bbox[2] * width)));
  const cropHeight = Math.max(1, Math.min(height - top, Math.round(bbox[3] * height)));
  const base = sharp(upright).extract({ left, top, width: cropWidth, height: cropHeight });
  const full = await base.clone().webp({ quality: 85 }).toBuffer();
  const thumb = await base
    .clone()
    .resize({ width: 480, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  return { full, thumb, width: cropWidth, height: cropHeight };
}

export async function confirmCapture(
  deps: { db: Db; storage: StorageProvider },
  userId: string,
  id: string,
  input: CaptureConfirmInput
): Promise<Capture> {
  const { db, storage } = deps;
  const row = loadOwnedCapture(db, userId, id);
  if (row.status === "confirmed") {
    throw new AppError(409, "CAPTURE_CONFIRMED", "这页已经入库");
  }
  if (row.status !== "review") {
    throw new AppError(409, "CAPTURE_STATE", "当前状态不能入库");
  }
  assertSubject(db, input.subjectId);
  assertTags(db, userId, input.tagIds);

  const prepared = input.questions.map((question) => {
    const clamped = clampQuestion(question);
    return { ...clamped, stemMd: clamped.stemMd.trim() };
  });
  if (prepared.some((question) => !question.stemMd)) {
    throw new AppError(400, "STEM_EMPTY", "每道题的题干都要填写");
  }

  const existingResult = row.resultJson as CaptureResult | null;
  const finalResult: CaptureResult = {
    questions: prepared,
    provider: existingResult?.provider ?? row.provider ?? "manual",
    raw: existingResult?.raw ?? { manual: true }
  };
  const page = await preparePage(await storage.getObject(row.pageKey));
  const now = Date.now();
  const created: Array<{
    questionId: string;
    fullKey: string;
    thumbKey: string;
    width: number;
    height: number;
    figures: Array<{
      key: string;
      width: number;
      height: number;
      kind: "figure" | "table";
    }>;
  }> = [];
  const writtenKeys: string[] = [];

  try {
    for (const question of prepared) {
      const questionId = randomUUID();
      const cropped = await cropQuestion(page, question.bbox);
      const fullKey = `u/${userId}/questions/${questionId}/page.webp`;
      const thumbKey = `u/${userId}/questions/${questionId}/thumb.webp`;
      await storage.putObject(fullKey, cropped.full, "image/webp");
      writtenKeys.push(fullKey);
      await storage.putObject(thumbKey, cropped.thumb, "image/webp");
      writtenKeys.push(thumbKey);

      const figures: Array<{
        key: string;
        width: number;
        height: number;
        kind: "figure" | "table";
      }> = [];
      for (const [figureIndex, figure] of (question.figures ?? []).entries()) {
        const figureCropped = await cropQuestion(page, figure.bbox);
        const key = `u/${userId}/questions/${questionId}/figure-${figureIndex}.webp`;
        await storage.putObject(key, figureCropped.full, "image/webp");
        writtenKeys.push(key);
        figures.push({
          key,
          width: figureCropped.width,
          height: figureCropped.height,
          kind: figure.kind
        });
      }

      created.push({
        questionId,
        fullKey,
        thumbKey,
        width: cropped.width,
        height: cropped.height,
        figures
      });
    }

    db.transaction((tx) => {
      const updated = tx
        .update(captures)
        .set({
          status: "confirmed",
          subjectId: input.subjectId,
          resultJson: finalResult,
          updatedAt: now
        })
        .where(
          and(eq(captures.id, id), eq(captures.userId, userId), eq(captures.status, "review"))
        )
        .run();
      if (updated.changes === 0) {
        throw new AppError(409, "CAPTURE_CONFIRMED", "这页已经入库");
      }

      prepared.forEach((question, index) => {
        const item = created[index];
        const inferred = inferQuestionType(question);
        tx.insert(questions)
          .values({
            id: item.questionId,
            userId,
            subjectId: input.subjectId,
            notebookId: row.notebookId,
            chapterId: row.chapterId,
            stemMd: question.stemMd,
            stemPlain: stripMarkdown(question.stemMd),
            source: "拍题",
            captureId: id,
            pageBbox: question.bbox,
            thumbKey: item.thumbKey,
            questionType: inferred.questionType,
            optionsJson: question.options?.length ? question.options : null,
            blankCount: inferred.blankCount,
            answerText: question.answerText?.trim() || null,
            createdAt: now,
            updatedAt: now
          })
          .run();
        for (const tagId of [...new Set(input.tagIds)]) {
          tx.insert(questionTags)
            .values({ questionId: item.questionId, tagId })
            .onConflictDoNothing()
            .run();
        }
        tx.insert(questionAssets)
          .values({
            id: randomUUID(),
            questionId: item.questionId,
            kind: "page",
            ossKey: item.fullKey,
            width: item.width,
            height: item.height,
            bbox: null,
            sort: 0
          })
          .run();
        item.figures.forEach((figure, figureIndex) => {
          tx.insert(questionAssets)
            .values({
              id: randomUUID(),
              questionId: item.questionId,
              kind: figure.kind,
              ossKey: figure.key,
              width: figure.width,
              height: figure.height,
              bbox: null,
              sort: figureIndex + 1
            })
            .run();
        });
      });
    });
  } catch (error) {
    await Promise.allSettled(writtenKeys.map((key) => storage.deleteObject(key)));
    throw error;
  }

  return getCapture(db, userId, id);
}

export interface CaptureDeps {
  db: Db;
  storage: StorageProvider;
  ocr: OcrProvider;
}

function mimeOfKey(key: string) {
  if (key.endsWith(".webp")) return "image/webp";
  if (key.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

const captureJobPayload = zod.object({
  captureId: zod.string().min(1),
  userId: zod.string().min(1)
});

export async function processCapture(
  deps: CaptureDeps,
  payload: unknown,
  ctx: JobHandlerContext
): Promise<void> {
  const parsed = captureJobPayload.safeParse(payload);
  if (!parsed.success) throw new Error("任务参数不合法");
  const { db, storage, ocr } = deps;
  const row = db
    .select()
    .from(captures)
    .where(
      and(eq(captures.id, parsed.data.captureId), eq(captures.userId, parsed.data.userId))
    )
    .get();
  if (!row) throw new Error("拍题记录不存在");
  if (row.status === "review" || row.status === "confirmed") return;

  db.update(captures)
    .set({ status: "processing", updatedAt: Date.now() })
    .where(and(eq(captures.id, row.id), eq(captures.userId, row.userId)))
    .run();

  try {
    const subject = db.select().from(subjects).where(eq(subjects.id, row.subjectId)).get();
    if (!subject) throw new Error("科目不存在");
    const image = await storage.getObject(row.pageKey);
    const extraction = await ocr.extractPage({
      image,
      mimeType: mimeOfKey(row.pageKey),
      subjectCode: subject.code
    });
    const parsedResult = pageExtractionSchema.safeParse(extraction);
    if (!parsedResult.success) throw new Error("OCR 结果格式不合法");
    const result: CaptureResult = {
      questions: parsedResult.data.questions.map((question) =>
        clampQuestion({ ...question, clientId: randomUUID() })
      ),
      provider: parsedResult.data.provider,
      raw: parsedResult.data.raw
    };
    db.update(captures)
      .set({
        status: "review",
        provider: result.provider,
        resultJson: result,
        error: null,
        updatedAt: Date.now()
      })
      .where(and(eq(captures.id, row.id), eq(captures.status, "processing")))
      .run();
  } catch (error) {
    if (ctx.attempts >= ctx.maxAttempts) {
      db.update(captures)
        .set({
          status: "failed",
          error: "切题失败，请重试或手动框选",
          updatedAt: Date.now()
        })
        .where(and(eq(captures.id, row.id), eq(captures.userId, row.userId)))
        .run();
    }
    throw error;
  }
}
