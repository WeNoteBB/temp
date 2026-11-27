import { z } from "zod";
import { MAX_CAPTURE_QUESTIONS } from "./geometry";

export const phoneSchema = z.string().regex(/^1[3-9]\d{9}$/, "请输入 11 位手机号");

export const loginSchema = z.object({
  phone: phoneSchema,
  inviteCode: z.string().min(1, "请输入邀请码").max(64)
});

export const tagCreateSchema = z.object({
  dimension: z.enum(["grade", "unit", "type", "error_reason", "difficulty", "source"]),
  name: z.string().min(1).max(40),
  parentId: z.string().min(1).max(80).nullish(),
  color: z.string().max(20).nullish()
});

export const tagUpdateSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  parentId: z.string().min(1).max(80).nullish(),
  color: z.string().max(20).nullish(),
  active: z.boolean().optional(),
  sort: z.number().int().optional()
});

export const questionCreateSchema = z.object({
  subjectId: z.number().int().positive(),
  stemMd: z.string().min(1).max(20000),
  source: z.string().max(120).nullish(),
  tagIds: z.array(z.string().min(1).max(80)).max(30).default([])
});

export const questionUpdateSchema = questionCreateSchema.partial();

const variantOptionSchema = z.object({
  label: z.string().min(1).max(10),
  textMd: z.string().min(1).max(2000)
});

export const variantGenerateSchema = z.object({
  count: z.number().int().min(1).max(3).default(2),
  difficulty: z.number().int().min(1).max(5).optional()
});

export const variantDraftSchema = z.object({
  stemMd: z.string().min(1).max(20000),
  options: z.array(variantOptionSchema).max(10).optional(),
  answerMd: z.string().min(1).max(20000),
  explanationMd: z.string().min(1).max(20000),
  difficulty: z.number().int().min(1).max(5),
  knowledgePoints: z.array(z.string().min(1).max(40)).max(10).default([])
});

export const variantDraftListSchema = z.object({
  variants: z.array(variantDraftSchema).min(1).max(3)
});

export const variantUpdateSchema = z.object({
  stemMd: z.string().min(1).max(20000).optional(),
  options: z.array(variantOptionSchema).max(10).nullish(),
  answerMd: z.string().min(1).max(20000).optional(),
  explanationMd: z.string().min(1).max(20000).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  knowledgePoints: z.array(z.string().min(1).max(40)).max(10).optional()
});

export const tutorSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000)
      })
    )
    .max(20)
    .default([])
});

export const attemptCreateSchema = z.object({
  targetType: z.enum(["question", "variant"]),
  targetId: z.string().uuid(),
  result: z.enum(["correct", "wrong"]),
  durationMs: z.number().int().min(0).max(24 * 3600 * 1000).nullish(),
  imageKey: z.string().max(500).nullish(),
  note: z.string().max(2000).nullish(),
  idempotencyKey: z.string().min(8).max(80)
});

export const presignSchema = z.object({
  purpose: z.enum(["capture", "attempt", "asset"]),
  contentType: z.string().regex(/^image\/(png|jpeg|webp)$/),
  size: z.number().int().positive().max(10 * 1024 * 1024)
});

export const assetCreateSchema = z.object({
  kind: z.enum(["figure", "table", "page", "thumb"]),
  ossKey: z.string().min(1).max(500),
  width: z.number().int().positive().nullish(),
  height: z.number().int().positive().nullish(),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullish(),
  sort: z.number().int().default(0)
});

export const bboxSchema = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
  z.number().finite()
]);

const optionSchema = z.object({
  label: z.string().min(1).max(10),
  textMd: z.string().min(1).max(2000)
});

const subquestionSchema = z.object({
  no: z.string().min(1).max(20),
  stemMd: z.string().min(1).max(20000),
  bbox: bboxSchema.optional()
});

const figureSchema = z.object({
  bbox: bboxSchema,
  kind: z.enum(["figure", "table"])
});

export const captureQuestionSchema = z.object({
  clientId: z.string().min(1).max(80),
  no: z.string().max(20).optional(),
  bbox: bboxSchema,
  stemMd: z.string().max(20000),
  options: z.array(optionSchema).max(10).optional(),
  subquestions: z.array(subquestionSchema).max(20).optional(),
  figures: z.array(figureSchema).max(10).optional(),
  confidence: z.number().min(0).max(1)
});

export const captureCreateSchema = z.object({
  pageKey: z.string().min(1).max(500),
  subjectId: z.number().int().positive(),
  clientKey: z.string().min(8).max(80).optional()
});

export const captureBoxesSchema = z.object({
  questions: z.array(captureQuestionSchema).max(MAX_CAPTURE_QUESTIONS)
});

export const captureConfirmSchema = z.object({
  subjectId: z.number().int().positive(),
  tagIds: z.array(z.string().min(1).max(80)).max(30).default([]),
  questions: z.array(captureQuestionSchema).min(1).max(MAX_CAPTURE_QUESTIONS)
});

export const pageExtractionSchema = z.object({
  questions: z.array(captureQuestionSchema.omit({ clientId: true })).min(1).max(MAX_CAPTURE_QUESTIONS),
  provider: z.string().min(1).max(40),
  raw: z.unknown()
});
