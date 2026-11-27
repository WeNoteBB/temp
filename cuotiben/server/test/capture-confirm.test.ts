import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { loadConfig } from "../config";
import { runWorkerOnce, type JobHandlerContext } from "../jobs/worker";
import { LocalStorageProvider } from "../providers/local-storage";
import { MockOcrProvider } from "../providers/mock-ocr";
import { processCapture } from "../services/captures";
import { createTestDb } from "./helpers";

async function makeReviewCapture() {
  const { db, cleanup } = createTestDb();
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-confirm-"));
  const storage = new LocalStorageProvider(dir);
  const ocr = new MockOcrProvider(0);
  const app = await buildApp({
    db,
    config: { ...loadConfig(), uploadDir: dir },
    storage,
    ocr
  });

  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { phone: "13800138000", inviteCode: "FAMILY" }
  });
  const cookie = login.cookies[0].value;
  const me = await app.inject({
    method: "GET",
    url: "/api/me",
    cookies: { cb_session: cookie }
  });
  const userId = me.json().data.id as string;

  const pageKey = `u/${userId}/capture/page.png`;
  await storage.putObject(
    pageKey,
    await sharp({ create: { width: 600, height: 800, channels: 3, background: "#ffffff" } })
      .png()
      .toBuffer(),
    "image/png"
  );
  const created = await app.inject({
    method: "POST",
    url: "/api/captures",
    cookies: { cb_session: cookie },
    payload: { pageKey, subjectId: 2 }
  });
  const captureId = created.json().data.id as string;
  await app.inject({
    method: "POST",
    url: `/api/captures/${captureId}/process`,
    cookies: { cb_session: cookie }
  });
  await runWorkerOnce({
    db,
    handlers: {
      capture_process: (payload: unknown, ctx: JobHandlerContext) =>
        processCapture({ db, storage, ocr }, payload, ctx)
    }
  });

  return {
    app,
    db,
    storage,
    cookie,
    captureId,
    cleanup: async () => {
      await app.close();
      cleanup();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

const questions = [
  {
    clientId: "a",
    bbox: [0.1, 0.1, 0.5, 0.2] as [number, number, number, number],
    stemMd: "第一题：计算 $1+1$",
    confidence: 0.9
  },
  {
    clientId: "b",
    bbox: [0.1, 0.4, 0.4, 0.2] as [number, number, number, number],
    stemMd: "第二题：填空",
    confidence: 0.8
  }
];

describe("capture confirm", () => {
  it("空题干被拒绝，合法请求批量建题并裁图", async () => {
    const { app, storage, cookie, captureId, cleanup } = await makeReviewCapture();

    const empty = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload: {
        subjectId: 2,
        tagIds: [],
        questions: [{ ...questions[0], stemMd: "   " }]
      }
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe("STEM_EMPTY");

    const res = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload: { subjectId: 2, tagIds: ["preset:type:1"], questions }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe("confirmed");

    const list = await app.inject({
      method: "GET",
      url: "/api/questions?subjectId=2",
      cookies: { cb_session: cookie }
    });
    const items = list.json().data;
    expect(items).toHaveLength(2);

    const first = items.find((item: { stemPlain: string }) => item.stemPlain.includes("第一题"));
    expect(first).toBeTruthy();

    const detail = await app.inject({
      method: "GET",
      url: `/api/questions/${first.id}`,
      cookies: { cb_session: cookie }
    });
    const question = detail.json().data;
    expect(question.captureId).toBe(captureId);
    expect(question.pageBbox).toEqual([0.1, 0.1, 0.5, 0.2]);
    expect(question.thumbKey).toContain("/thumb.webp");
    expect(question.tags.map((tag: { id: string }) => tag.id)).toContain("preset:type:1");
    expect(question.assets).toHaveLength(1);
    expect(question.assets[0].kind).toBe("page");
    expect(question.assets[0].width).toBe(300);
    expect(question.assets[0].height).toBe(160);

    const cropped = await storage.getObject(question.assets[0].ossKey);
    const meta = await sharp(cropped).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(300);
    expect(meta.height).toBe(160);

    const thumb = await storage.getObject(question.thumbKey);
    const thumbMeta = await sharp(thumb).metadata();
    expect(thumbMeta.format).toBe("webp");
    expect(thumbMeta.width).toBe(300);
    expect(thumbMeta.height).toBe(160);

    cleanup();
  });

  it("重复确认返回 409", async () => {
    const { app, cookie, captureId, cleanup } = await makeReviewCapture();
    const payload = { subjectId: 2, tagIds: [], questions };
    const first = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload
    });
    expect(first.statusCode).toBe(200);
    const second = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("CAPTURE_CONFIRMED");
    cleanup();
  });

  it("确认后同步 capture 的科目与最终题干，并拒绝再改框", async () => {
    const { app, cookie, captureId, cleanup } = await makeReviewCapture();    const finalQuestions = [{ ...questions[0], stemMd: "  最终题干  " }];
    const res = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload: { subjectId: 3, tagIds: [], questions: finalQuestions }
    });
    expect(res.statusCode).toBe(200);

    const capture = await app.inject({
      method: "GET",
      url: `/api/captures/${captureId}`,
      cookies: { cb_session: cookie }
    });
    const data = capture.json().data;
    expect(data.subjectId).toBe(3);
    expect(data.result.questions[0].stemMd).toBe("最终题干");
    expect(data.result.questions[0].bbox).toEqual([0.1, 0.1, 0.5, 0.2]);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/captures/${captureId}/boxes`,
      cookies: { cb_session: cookie },
      payload: { questions }
    });
    expect(patch.statusCode).toBe(409);
    expect(patch.json().error.code).toBe("CAPTURE_STATE");

    cleanup();
  });

  it("配图框会裁成独立资产", async () => {
    const { app, storage, cookie, captureId, cleanup } = await makeReviewCapture();
    const payload = {
      subjectId: 2,
      tagIds: [],
      questions: [
        {
          clientId: "with-figure",
          bbox: [0.1, 0.1, 0.5, 0.2] as [number, number, number, number],
          stemMd: "带配图的题",
          confidence: 0.9,
          figures: [
            {
              bbox: [0.1, 0.4, 0.3, 0.2] as [number, number, number, number],
              kind: "figure" as const
            }
          ]
        }
      ]
    };
    const res = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/confirm`,
      cookies: { cb_session: cookie },
      payload
    });
    expect(res.statusCode).toBe(200);
    const list = await app.inject({
      method: "GET",
      url: "/api/questions?subjectId=2",
      cookies: { cb_session: cookie }
    });
    const item = list.json().data[0];
    const detail = await app.inject({
      method: "GET",
      url: `/api/questions/${item.id}`,
      cookies: { cb_session: cookie }
    });
    const assets = detail.json().data.assets;
    expect(assets).toHaveLength(2);
    const figure = assets.find((asset: { kind: string }) => asset.kind === "figure");
    expect(figure).toBeTruthy();
    expect(figure.width).toBe(180);
    expect(figure.height).toBe(160);
    const data = await storage.getObject(figure.ossKey);
    expect((await sharp(data).metadata()).format).toBe("webp");
    cleanup();
  });

  it("manual 把 failed 转成空框 review，可继续补框", async () => {
    const failing = {
      extractPage: async () => {
        throw new Error("boom");
      }
    };
    const { db, cleanup } = createTestDb();
    const dir = mkdtempSync(join(tmpdir(), "cuotiben-manual-"));
    const storage = new LocalStorageProvider(dir);
    const app = await buildApp({
      db,
      config: { ...loadConfig(), uploadDir: dir },
      storage,
      ocr: failing
    });
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { phone: "13800138002", inviteCode: "FAMILY" }
    });
    const cookie = login.cookies[0].value;
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      cookies: { cb_session: cookie }
    });
    const userId = me.json().data.id as string;
    const pageKey = `u/${userId}/capture/page.png`;
    await storage.putObject(
      pageKey,
      await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } })
        .png()
        .toBuffer(),
      "image/png"
    );
    const created = await app.inject({
      method: "POST",
      url: "/api/captures",
      cookies: { cb_session: cookie },
      payload: { pageKey, subjectId: 2 }
    });
    const captureId = created.json().data.id as string;
    await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/process`,
      cookies: { cb_session: cookie }
    });
    const { jobs } = await import("../db/schema");
    for (let i = 0; i < 3; i++) {
      db.update(jobs).set({ runAfter: 0 }).run();
      await runWorkerOnce({
        db,
        handlers: {
          capture_process: (payload: unknown, ctx: JobHandlerContext) =>
            processCapture({ db, storage, ocr: failing }, payload, ctx)
        }
      });
    }

    const manual = await app.inject({
      method: "POST",
      url: `/api/captures/${captureId}/manual`,
      cookies: { cb_session: cookie }
    });
    expect(manual.statusCode).toBe(200);
    expect(manual.json().data.status).toBe("review");
    expect(manual.json().data.result.questions).toEqual([]);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/captures/${captureId}/boxes`,
      cookies: { cb_session: cookie },
      payload: { questions: [questions[0]] }
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().data.result.questions).toHaveLength(1);

    await app.close();
    cleanup();
    rmSync(dir, { recursive: true, force: true });
  });
});
