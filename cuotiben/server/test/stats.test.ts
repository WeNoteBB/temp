import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

describe("stats", () => {
  it("统计题数、订正数和正确率", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const math = app.db.select().from(subjects).all().find((s) => s.code === "math")!;
    const tag = await app.inject({
      method: "POST",
      url: "/api/tags",
      cookies: { cb_session: cookie },
      payload: { dimension: "unit", name: "分数" }
    });
    const tagId = tag.json().data.id;
    const question = await app.inject({
      method: "POST",
      url: "/api/questions",
      cookies: { cb_session: cookie },
      payload: { subjectId: math.id, stemMd: "1/2+1/3", tagIds: [tagId] }
    });
    const questionId = question.json().data.id;

    for (const [i, result] of ["correct", "wrong"].entries()) {
      await app.inject({
        method: "POST",
        url: "/api/attempts",
        cookies: { cb_session: cookie },
        payload: {
          targetType: "question",
          targetId: questionId,
          result,
          idempotencyKey: `stats-key-000${i}`
        }
      });
    }

    const res = await app.inject({
      method: "GET",
      url: "/api/stats",
      cookies: { cb_session: cookie }
    });
    const stats = res.json().data;
    expect(stats.totalQuestions).toBe(1);
    expect(stats.totalAttempts).toBe(2);
    expect(stats.correctRate).toBe(0.5);
    expect(stats.bySubject[0].name).toBe("数学");
    expect(stats.byTag[0].name).toBe("分数");
    expect(stats.trend).toHaveLength(30);
    expect(stats.streakDays).toBe(1);
    await cleanup();
  });

  it("按科目过滤统计", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const all = app.db.select().from(subjects).all();
    const math = all.find((s) => s.code === "math")!;
    const chinese = all.find((s) => s.code === "chinese")!;
    for (const subjectId of [math.id, chinese.id]) {
      await app.inject({
        method: "POST",
        url: "/api/questions",
        cookies: { cb_session: cookie },
        payload: { subjectId, stemMd: "测试题" }
      });
    }
    const res = await app.inject({
      method: "GET",
      url: `/api/stats?subjectId=${math.id}`,
      cookies: { cb_session: cookie }
    });
    expect(res.json().data.totalQuestions).toBe(1);
    await cleanup();
  });

  it("统计个人存储用量", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      cookies: { cb_session: cookie }
    });
    const userId = me.json().data.id as string;
    const dir = join(app.config.uploadDir, "u", userId, "capture");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "a.png"), Buffer.from("abc"));

    const res = await app.inject({
      method: "GET",
      url: "/api/stats/storage",
      cookies: { cb_session: cookie }
    });
    expect(res.json().data).toEqual({ files: 1, bytes: 3 });
    await cleanup();
  });
});
