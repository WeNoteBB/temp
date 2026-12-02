import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import type { FastifyInstance } from "fastify";
import { presignSchema } from "../../shared/schemas";
import { requireAuth } from "../auth/session";
import { AppError } from "../errors";
import { assertSafeKey, LocalStorageProvider } from "../providers/local-storage";

function contentTypeOf(key: string) {
  const ext = extname(key);
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function localKey(req: { user: { id: string } }, raw: string) {
  const key = decodeURIComponent(raw);
  if (!key.startsWith(`u/${req.user.id}/`)) throw new AppError(404, "FILE_NOT_FOUND", "文件不存在");
  return key;
}

export async function uploadRoutes(app: FastifyInstance) {
  app.post("/api/uploads/presign", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const result = await app.storage.presignPut({ userId: req.user.id, ...parsed.data });
    return { ok: true, data: result };
  });

  app.put(
    "/api/uploads/local/*",
    { preHandler: requireAuth, bodyLimit: 11 * 1024 * 1024 },
    async (req, reply) => {
      const key = localKey(req, (req.params as { "*": string })["*"]);
      if (!(app.storage instanceof LocalStorageProvider)) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_STORAGE", message: "当前不是本地存储" } });
      }
      assertSafeKey(app.config.uploadDir, key);
      const body = req.body;
      if (!Buffer.isBuffer(body)) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_BODY", message: "缺少图片内容" } });
      }
      await app.storage.putObject(key, body, String(req.headers["content-type"] ?? "image/jpeg"));
      return { ok: true, data: { key } };
    }
  );

  app.get("/api/uploads/sign", { preHandler: requireAuth }, async (req) => {
    const key = localKey(req, String((req.query as { key?: string }).key ?? ""));
    return { ok: true, data: { url: await app.storage.signedGetUrl(key) } };
  });

  app.get("/files/*", { preHandler: requireAuth }, async (req, reply) => {
    const key = localKey(req, (req.params as { "*": string })["*"]);
    if (!(app.storage instanceof LocalStorageProvider)) {
      return reply.code(404).send({ ok: false, error: { code: "FILE_NOT_FOUND", message: "文件不存在" } });
    }
    const full = assertSafeKey(app.config.uploadDir, key);
    try {
      await stat(full);
    } catch {
      return reply.code(404).send({ ok: false, error: { code: "FILE_NOT_FOUND", message: "文件不存在" } });
    }
    return reply.type(contentTypeOf(key)).send(createReadStream(full));
  });
}
