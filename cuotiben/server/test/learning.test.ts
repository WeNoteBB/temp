import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";
import { listUnits } from "../../shared/curriculum";

async function createQuestion(
  app: Awaited<ReturnType<typeof createTestApp>>["app"],
  cookie: string,
  payload: Record<string, unknown>
) {
  const subjectId = app.db.select().from(subjects).all().find((item) => item.code === "math")!.id;
  const res = await app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId, stemMd: "1+1=?", ...payload }
  });
  return res.json().data;
}

describe("教材章节", () => {
  it("人教版数学 1-6 年级上下册都有单元", () => {
    for (let grade = 1; grade <= 6; grade++) {
      for (const term of [1, 2] as const) {
        expect(listUnits("math", grade, term).length).toBeGreaterThan(0);
      }
    }
    expect(listUnits("math", 1, 1)).toContain("第一单元 准备课");
    expect(listUnits("chinese", 3, 1)).toContain("第一单元 学校生活");
    expect(listUnits("math", null, 1)).toEqual([]);
  });
});

describe("题型与自动判分", () => {
  it("选择题按标准答案自动判分", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, {
      questionType: "choice",
      options: [
        { label: "A", textMd: "1" },
        { label: "B", textMd: "2" }
      ],
      answerKey: "B"
    });

    const attempt = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: question.id,
        result: "wrong",
        answerText: "B",
        idempotencyKey: "choice-key-0001"
      }
    });
    expect(attempt.json().data.result).toBe("correct");
    expect(attempt.json().data.gradeSource).toBe("auto");
    await cleanup();
  });

  it("填空题按 || 分隔逐空判分", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, {
      questionType: "fill",
      blankCount: 2,
      stemMd: "1+1=____，2+2=____",
      answerKey: "2||4"
    });

    const attempt = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: question.id,
        result: "wrong",
        answerText: "2||5",
        idempotencyKey: "fill-key-0001"
      }
    });
    expect(attempt.json().data.result).toBe("wrong");
    await cleanup();
  });
});

describe("章节筛选与 AI 批改", () => {
  it("按年级/学期/单元筛选", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const unit = listUnits("math", 1, 1)[0];
    await createQuestion(app, cookie, { grade: 1, term: 1, unitName: unit });
    await createQuestion(app, cookie, { grade: 2, term: 1, unitName: "第二单元 位置" });

    const res = await app.inject({
      method: "GET",
      url: `/api/questions?grade=1&term=1&unit=${encodeURIComponent(unit)}`,
      cookies: { cb_session: cookie }
    });
    expect(res.json().data).toHaveLength(1);
    await cleanup();
  });

  it("AI 批改返回结果并写入题目", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, { questionType: "subjective" });

    const grade = await app.inject({
      method: "POST",
      url: `/api/questions/${question.id}/ai-grade`,
      cookies: { cb_session: cookie },
      payload: { answerText: "我的思路是..." }
    });
    expect(grade.statusCode).toBe(200);
    expect(grade.json().data.result).toBe("partial");

    const detail = await app.inject({
      method: "GET",
      url: `/api/questions/${question.id}`,
      cookies: { cb_session: cookie }
    });
    expect(detail.json().data.aiGrade.feedback).toContain("Mock 批改");
    await cleanup();
  });

  it("音频预签名支持 webm", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/uploads/presign",
      cookies: { cb_session: cookie },
      payload: { purpose: "audio", contentType: "audio/webm", size: 2048 }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.key).toMatch(/\.webm$/);
    await cleanup();
  });
});
