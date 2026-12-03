import { mkdirSync } from "node:fs";
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import type { Db } from "./db/client";
import type { AppConfig } from "./config";
import type { StorageProvider } from "./providers/storage";
import { createOcrProvider, type OcrProvider } from "./providers/ocr";
import { createAiProvider, type AiProvider } from "./providers/ai";
import { authRoutes } from "./routes/auth";
import { subjectRoutes } from "./routes/subjects";
import { tagRoutes } from "./routes/tags";
import { questionRoutes } from "./routes/questions";
import { attemptRoutes } from "./routes/attempts";
import { statsRoutes } from "./routes/stats";
import { uploadRoutes } from "./routes/uploads";
import { captureRoutes } from "./routes/captures";
import { notebookRoutes } from "./routes/notebooks";
import { accountRoutes } from "./routes/account";
import { variantRoutes } from "./routes/variants";
import { reviewRoutes } from "./routes/review";
import { tutorRoutes } from "./routes/tutor";
import { AppError } from "./errors";

export interface AppDeps {
  db: Db;
  config: AppConfig;
  storage: StorageProvider;
  ocr?: OcrProvider;
  ai?: AiProvider;
  isProd?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  mkdirSync(deps.config.uploadDir, { recursive: true });

  app.decorate("db", deps.db);
  app.decorate("config", { ...deps.config, isProd: deps.isProd ?? process.env.NODE_ENV === "production" });
  app.decorate("storage", deps.storage);
  app.decorate("ocr", deps.ocr ?? createOcrProvider(deps.config));
  app.decorate("ai", deps.ai ?? createAiProvider(deps.config));

  await app.register(cookie, { secret: deps.config.sessionSecret });

  app.addContentTypeParser(/^image\//, { parseAs: "buffer" }, (_req, body, done) => {
    done(null, body);
  });
  app.addContentTypeParser(/^audio\//, { parseAs: "buffer" }, (_req, body, done) => {
    done(null, body);
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.status).send({ ok: false, error: { code: err.code, message: err.message } });
    }
    if ((err as { code?: string }).code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return reply
        .code(413)
        .send({ ok: false, error: { code: "PAYLOAD_TOO_LARGE", message: "图片太大，请压缩后重试" } });
    }
    app.log.error(err);
    return reply
      .code(500)
      .send({ ok: false, error: { code: "INTERNAL", message: "服务器内部错误" } });
  });

  await app.register(authRoutes);
  await app.register(subjectRoutes);
  await app.register(tagRoutes);
  await app.register(questionRoutes);
  await app.register(attemptRoutes);
  await app.register(statsRoutes);
  await app.register(captureRoutes);
  await app.register(notebookRoutes);
  await app.register(uploadRoutes);
  await app.register(accountRoutes);
  await app.register(variantRoutes);
  await app.register(reviewRoutes);
  await app.register(tutorRoutes);

  app.get("/healthz", async () => ({ ok: true, data: { status: "ok" } }));
  return app;
}
