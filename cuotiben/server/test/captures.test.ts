import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { loadConfig } from "../config";
import { jobs } from "../db/schema";
import { runWorkerOnce, type JobHandlerContext } from "../jobs/worker";
import { LocalStorageProvider } from "../providers/local-storage";
import { MockOcrProvider } from "../providers/mock-ocr";
import type { OcrProvider } from "../providers/ocr";
import { processCapture } from "../services/captures";
import { createTestDb } from "./helpers";

async function makeApp(ocr: OcrProvider = new MockOcrProvider(0)) {
  const { db, cleanup } = createTestDb();
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-cap-"));
  const storage = new LocalStorageProvider(dir);
  const app = await buildApp({
    db,
    config: { ...loadConfig(), uploadDir: dir },
    storage,
    ocr
  });
  return {
    app,
    db,
    storage,
    ocr,
    cleanup: async () => {
      await app.close();
      cleanup();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

async function loginAs(app: Awaited<ReturnType<typeof makeApp>>["app"], phone = "13800138000") {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { phone, inviteCode: "FAMILY" }
  });
  const cookie = res.cookies[0].value;
  const me = await app.inject({
    method: "GET",
    url: "/api/me",
    cookies: { cb_session: cookie }
  });
  return { cookie, userId: me.json().data.id as string };
}

async function putPage(storage: LocalStorageProvider, userId: string) {
  const key = `u/${userId}/capture/page.png`;
  const png = await sharp({
    create: { width: 600, height: 800, channels: 3, background: "#ffffff" }
  })
    .png()
    .toBuffer();
  await storage.putObject(key, png, "image/png");
  return key;
}

function worker(deps: {
  db: ReturnType<typeof createTestDb>["db"];
  storage: LocalStorageProvider;
  ocr: OcrProvider;
}) {
  return {
    db: deps.db,
    handlers: {
      capture_process: (payload: unknown, ctx: JobHandlerContext) =>
        processCapture(deps, payload, ctx)
    }
  };
}

async function createCapture(
  app: Awaited<ReturnType<typeof makeApp>>["app"],
  cookie: string,
  pageKey: string
) {
  const res = await app.inject({
    method: "POST",
    url: "/api/captures",
    cookies: { cb_session: cookie },
    payload: { pageKey, subjectId: 2 }
  });
  expect(res.statusCode).toBe(200);
  return res.json().data.id as string;
}

describe("captures", () => {
  it("拍题列表按用户隔离", async () => {
    const { app, storage, cleanup } = await makeApp();
    const owner = await loginAs(app, "13800138000");
    const other = await loginAs(app, "13800138001");
    const id = await createCapture(app, owner.cookie, await putPage(storage, owner.userId));

    const ownerList = await app.inject({
      method: "GET",
      url: "/api/captures",
      cookies: { cb_session: owner.cookie }
    });
    expect(ownerList.json().data).toHaveLength(1);
    expect(ownerList.json().data[0].id).toBe(id);

    const otherList = await app.inject({
      method: "GET",
      url: "/api/captures",
      cookies: { cb_session: other.cookie }
    });
    expect(otherList.json().data).toHaveLength(0);
    cleanup();
  });

  it("同一 clientKey 重复创建只生成一条记录", async () => {
    const { app, db, storage, cleanup } = await makeApp();
    const { cookie, userId } = await loginAs(app);
    const pageKey = await putPage(storage, userId);
    const payload = { pageKey, subjectId: 2, clientKey: "client-key-0001" };
    const first = await app.inject({
      method: "POST",
      url: "/api/captures",
      cookies: { cb_session: cookie },
      payload
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/captures",
      cookies: { cb_session: cookie },
      payload
    });
    expect(first.json().data.id).toBe(second.json().data.id);
    const count = db
      .select()
      .from(jobs)
      .where(eq(jobs.type, "capture_process"))
      .all()
      .filter((job) => (job.payloadJson as { captureId?: string }).captureId === first.json().data.id);
    expect(count).toHaveLength(1);
    cleanup();
  });

  it("创建即入队，任务带 userId，worker 拒绝不匹配的用户", async () => {
    const { app, db, storage, ocr, cleanup } = await makeApp();
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));

    const job = db.select().from(jobs).where(eq(jobs.type, "capture_process")).get();
    expect(job?.status).toBe("pending");
    expect(job?.payloadJson).toEqual({ captureId: id, userId });

    await expect(
      processCapture(
        { db, storage, ocr },
        { captureId: id, userId: "not-the-owner" },
        { attempts: 1, maxAttempts: 3 }
      )
    ).rejects.toThrow("拍题记录不存在");

    const res = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(res.json().data.status).toBe("uploaded");
    cleanup();
  });

  it("嵌套 bbox 也会 clamp", async () => {
    const custom: OcrProvider = {
      extractPage: async () => ({
        questions: [
          {
            bbox: [1.2, -0.2, 0.5, 0.5],
            stemMd: "外层题",
            confidence: 0.9,
            subquestions: [
              { no: "1", stemMd: "小问", bbox: [1.2, -0.2, 0.5, 0.5] }
            ],
            figures: [{ bbox: [-0.1, 0.9, 0.3, 0.3], kind: "figure" }]
          }
        ],
        provider: "custom",
        raw: {}
      })
    };
    const { app, db, storage, ocr, cleanup } = await makeApp(custom);
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));
    await runWorkerOnce(worker({ db, storage, ocr }));

    const res = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    const question = res.json().data.result.questions[0];
    expect(question.bbox).toEqual([0.5, 0, 0.5, 0.5]);
    expect(question.subquestions[0].bbox).toEqual([0.5, 0, 0.5, 0.5]);
    expect(question.figures[0].bbox).toEqual([0, 0.7, 0.3, 0.3]);
    cleanup();
  });

  it("创建 → 入队 → worker 处理后进入 review", async () => {
    const { app, db, storage, ocr, cleanup } = await makeApp();
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));

    const proc = await app.inject({
      method: "POST",
      url: `/api/captures/${id}/process`,
      cookies: { cb_session: cookie }
    });
    expect(proc.statusCode).toBe(200);

    await runWorkerOnce(worker({ db, storage, ocr }));
    const res = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    const capture = res.json().data;
    expect(capture.status).toBe("review");
    expect(capture.provider).toBe("mock");
    expect(capture.result.questions).toHaveLength(3);
    expect(capture.result.questions[2].confidence).toBe(0.45);
    cleanup();
  });

  it("process 重复调用只入队一次", async () => {
    const { app, db, storage, cleanup } = await makeApp();
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));
    for (let i = 0; i < 2; i++) {
      await app.inject({
        method: "POST",
        url: `/api/captures/${id}/process`,
        cookies: { cb_session: cookie }
      });
    }
    const pending = db
      .select()
      .from(jobs)
      .where(eq(jobs.type, "capture_process"))
      .all()
      .filter((row) => (row.payloadJson as { captureId?: string }).captureId === id);
    expect(pending).toHaveLength(1);
    cleanup();
  });

  it("PATCH boxes 持久化框与题干", async () => {
    const { app, db, storage, ocr, cleanup } = await makeApp();
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));
    await app.inject({
      method: "POST",
      url: `/api/captures/${id}/process`,
      cookies: { cb_session: cookie }
    });
    await runWorkerOnce(worker({ db, storage, ocr }));

    const before = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    const questions = before.json().data.result.questions;
    questions[0].stemMd = "改过的题干";
    questions[0].bbox = [0.2, 0.2, 0.3, 0.3];
    questions[0].subquestions = [{ no: "1", stemMd: "小问", bbox: [1.2, -0.2, 0.5, 0.5] }];

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/captures/${id}/boxes`,
      cookies: { cb_session: cookie },
      payload: { questions }
    });
    expect(patch.statusCode).toBe(200);

    const after = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(after.json().data.result.questions[0].stemMd).toBe("改过的题干");
    expect(after.json().data.result.questions[0].bbox).toEqual([0.2, 0.2, 0.3, 0.3]);
    expect(after.json().data.result.questions[0].subquestions[0].bbox).toEqual([
      0.5, 0, 0.5, 0.5
    ]);
    cleanup();
  });

  it("越权访问他人拍题返回 404（读写接口）", async () => {
    const { app, storage, cleanup } = await makeApp();
    const owner = await loginAs(app, "13800138000");
    const other = await loginAs(app, "13800138001");
    const id = await createCapture(app, owner.cookie, await putPage(storage, owner.userId));
    const res = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: other.cookie }
    });
    expect(res.statusCode).toBe(404);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/captures/${id}/boxes`,
      cookies: { cb_session: other.cookie },
      payload: { questions: [] }
    });
    expect(patch.statusCode).toBe(404);

    const confirm = await app.inject({
      method: "POST",
      url: `/api/captures/${id}/confirm`,
      cookies: { cb_session: other.cookie },
      payload: {
        subjectId: 2,
        tagIds: [],
        questions: [
          {
            clientId: "x",
            bbox: [0.1, 0.1, 0.5, 0.2],
            stemMd: "题干",
            confidence: 0.9
          }
        ]
      }
    });
    expect(confirm.statusCode).toBe(404);
    cleanup();
  });

  it("OCR 连续失败 3 次后 failed，retry 回到 uploaded，uploaded 状态不能 manual", async () => {
    const failing: OcrProvider = {
      extractPage: async () => {
        throw new Error("ocr boom");
      }
    };
    const { app, db, storage, ocr, cleanup } = await makeApp(failing);
    const { cookie, userId } = await loginAs(app);
    const id = await createCapture(app, cookie, await putPage(storage, userId));
    await app.inject({
      method: "POST",
      url: `/api/captures/${id}/process`,
      cookies: { cb_session: cookie }
    });

    for (let i = 0; i < 3; i++) {
      db.update(jobs).set({ runAfter: 0 }).run();
      await runWorkerOnce(worker({ db, storage, ocr }));
    }

    const failed = await app.inject({
      method: "GET",
      url: `/api/captures/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(failed.json().data.status).toBe("failed");
    expect(failed.json().data.error).toContain("切题失败");

    const retry = await app.inject({
      method: "POST",
      url: `/api/captures/${id}/retry`,
      cookies: { cb_session: cookie }
    });
    expect(retry.json().data.status).toBe("uploaded");
    expect(retry.json().data.result).toBeNull();

    const manual = await app.inject({
      method: "POST",
      url: `/api/captures/${id}/manual`,
      cookies: { cb_session: cookie }
    });
    expect(manual.statusCode).toBe(409);
    expect(manual.json().error.code).toBe("CAPTURE_STATE");
    cleanup();
  });
});
