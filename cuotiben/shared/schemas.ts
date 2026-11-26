import { z } from "zod";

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
