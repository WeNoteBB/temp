import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { z as zod } from "zod";
import type { Capture, CaptureResult } from "../../shared/types";
import {
  captureBoxesSchema,
  captureCreateSchema,
  pageExtractionSchema
} from "../../shared/schemas";
import { clampBbox } from "../../shared/geometry";
import type { Db } from "../db/client";
import { captures, jobs, subjects } from "../db/schema";
import type { StorageProvider } from "../providers/storage";
import type { OcrProvider } from "../providers/ocr";
import { enqueueJob, type JobHandlerContext } from "../jobs/worker";
import { AppError } from "../errors";
import { assertSubject } from "./questions";

export type CaptureCreateInput = z.infer<typeof captureCreateSchema>;
export type CaptureBoxesInput = z.infer<typeof captureBoxesSchema>;

function toCapture(row: typeof captures.$inferSelect): Capture {
  return {
    id: row.id,
    subjectId: row.subjectId,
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

function hasActiveJob(db: Db, captureId: string) {
  const rows = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.type, "capture_process"), inArray(jobs.status, ["pending", "running"])))
    .all();
  return rows.some(
    (row) => (row.payloadJson as { captureId?: string }).captureId === captureId
  );
}

export function getCapture(db: Db, userId: string, id: string): Capture {
  return toCapture(loadOwnedCapture(db, userId, id));
}

export function createCapture(db: Db, userId: string, input: CaptureCreateInput): Capture {
  assertSubject(db, input.subjectId);
  assertPageKey(userId, input.pageKey);
  const id = randomUUID();
  const now = Date.now();
  db.insert(captures)
    .values({
      id,
      userId,
      subjectId: input.subjectId,
      pageKey: input.pageKey,
      status: "uploaded",
      createdAt: now,
      updatedAt: now
    })
    .run();
  return getCapture(db, userId, id);
}

export function enqueueProcess(db: Db, userId: string, id: string): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status === "confirmed") {
    throw new AppError(409, "CAPTURE_CONFIRMED", "这页已经入库");
  }
  if (row.status === "review" || row.status === "processing") {
    return toCapture(row);
  }
  if (row.status === "failed") {
    throw new AppError(409, "CAPTURE_STATE", "拍题失败，请先重试或手动框选");
  }
  if (!hasActiveJob(db, id)) {
    enqueueJob(db, "capture_process", { captureId: id });
    db.update(captures).set({ updatedAt: Date.now() }).where(eq(captures.id, id)).run();
  }
  return getCapture(db, userId, id);
}

export function saveBoxes(db: Db, userId: string, id: string, input: CaptureBoxesInput): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status !== "review") {
    throw new AppError(409, "CAPTURE_STATE", "当前状态不能编辑框");
  }
  const existing = row.resultJson as CaptureResult | null;
  if (!existing) throw new AppError(409, "CAPTURE_STATE", "切题结果不存在");
  const questions = input.questions.map((question) => ({
    ...question,
    bbox: clampBbox(question.bbox)
  }));
  const result: CaptureResult = { ...existing, questions };
  db.update(captures)
    .set({ resultJson: result, updatedAt: Date.now() })
    .where(and(eq(captures.id, id), eq(captures.userId, userId), eq(captures.status, "review")))
    .run();
  return getCapture(db, userId, id);
}

export function retryCapture(db: Db, userId: string, id: string): Capture {
  const row = loadOwnedCapture(db, userId, id);
  if (row.status !== "failed") {
    throw new AppError(409, "CAPTURE_STATE", "只有失败的拍题可以重试");
  }
  db.update(captures)
    .set({
      status: "uploaded",
      error: null,
      resultJson: null,
      provider: null,
      updatedAt: Date.now()
    })
    .where(and(eq(captures.id, id), eq(captures.userId, userId)))
    .run();
  enqueueJob(db, "capture_process", { captureId: id });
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

const captureJobPayload = zod.object({ captureId: zod.string().min(1) });

export async function processCapture(
  deps: CaptureDeps,
  payload: unknown,
  ctx: JobHandlerContext
): Promise<void> {
  const parsed = captureJobPayload.safeParse(payload);
  if (!parsed.success) throw new Error("任务参数不合法");
  const { db, storage, ocr } = deps;
  const row = db.select().from(captures).where(eq(captures.id, parsed.data.captureId)).get();
  if (!row) throw new Error("拍题记录不存在");
  if (row.status === "review" || row.status === "confirmed") return;

  db.update(captures)
    .set({ status: "processing", updatedAt: Date.now() })
    .where(eq(captures.id, row.id))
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
      questions: parsedResult.data.questions.map((question) => ({
        ...question,
        bbox: clampBbox(question.bbox),
        clientId: randomUUID()
      })),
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
        .where(eq(captures.id, row.id))
        .run();
    }
    throw error;
  }
}
