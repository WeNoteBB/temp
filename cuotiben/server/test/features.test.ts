import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

type App = Awaited<ReturnType<typeof createTestApp>>["app"];

async function subjectId(app: App, code: "chinese" | "math" | "english") {
  return app.db.select().from(subjects).all().find((item) => item.code === code)!.id;
}

async function createNotebook(app: App, cookie: string, extra: Record<string, unknown> = {}) {
  const id = await subjectId(app, "math");
  const res = await app.inject({
    method: "POST",
    url: "/api/notebooks",
    cookies: { cb_session: cookie },
    payload: { title: "数学错题本", subjectId: id, stage: "primary", grade: 1, ...extra }
  });
  return res.json().data;
}

async function createQuestion(app: App, cookie: string, payload: Record<string, unknown>) {
  const id = await subjectId(app, "math");
  const res = await app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId: id, stemMd: "1+1=?", tagIds: [], ...payload }
  });
  return res.json().data;
}

describe("教材章节与错题本", () => {
  it("创建人教版数学错题本会带入单元章节", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const mathId = await subjectId(app, "math");
    const editions = await app.inject({
      method: "GET",
      url: `/api/curriculum/editions?stage=primary&subjectId=${mathId}`,
      cookies: { cb_session: cookie }
    });
    const edition = editions.json().data.find((item: { name: string }) => item.name.includes("人教版"));
    expect(edition).toBeTruthy();

    const notebook = await createNotebook(app, cookie, { editionId: edition.id });
    const detail = await app.inject({
      method: "GET",
      url: `/api/notebooks/${notebook.id}`,
      cookies: { cb_session: cookie }
    });
    const names = detail.json().data.chapters.map((chapter: { name: string }) => chapter.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.join(" ")).toContain("认识平面图形");
    await cleanup();
  });

  it("错题本设置可修改科目和年级", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const notebook = await createNotebook(app, cookie);
    const chineseId = await subjectId(app, "chinese");
    const res = await app.inject({
      method: "PATCH",
      url: `/api/notebooks/${notebook.id}`,
      cookies: { cb_session: cookie },
      payload: { subjectId: chineseId, grade: 3 }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.subjectId).toBe(chineseId);
    expect(res.json().data.grade).toBe(3);
    await cleanup();
  });
});

describe("题型与批改", () => {
  it("选择题保存选项并自动判分", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, {
      questionType: "choice",
      options: [
        { label: "A", textMd: "1" },
        { label: "B", textMd: "2" }
      ],
      answerText: "B"
    });
    expect(question.questionType).toBe("choice");
    expect(question.options).toHaveLength(2);

    const attempt = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: question.id,
        result: "wrong",
        answerText: "B",
        idempotencyKey: "feature-choice-0001"
      }
    });
    expect(attempt.json().data.result).toBe("correct");
    expect(attempt.json().data.gradeSource).toBe("auto");
    await cleanup();
  });

  it("AI 批改写入题目", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, { questionType: "subjective" });
    const res = await app.inject({
      method: "POST",
      url: `/api/questions/${question.id}/ai-grade`,
      cookies: { cb_session: cookie },
      payload: { answerText: "我的答案" }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.feedback).toContain("Mock 批改");

    const detail = await app.inject({
      method: "GET",
      url: `/api/questions/${question.id}`,
      cookies: { cb_session: cookie }
    });
    expect(detail.json().data.aiGrade.result).toBe("partial");
    await cleanup();
  });

  it("支持音频预签名与复述字段", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const question = await createQuestion(app, cookie, {});

    const presign = await app.inject({
      method: "POST",
      url: "/api/uploads/presign",
      cookies: { cb_session: cookie },
      payload: { purpose: "audio", contentType: "audio/webm", size: 2048 }
    });
    expect(presign.statusCode).toBe(200);
    expect(presign.json().data.key).toMatch(/\.webm$/);

    const updated = await app.inject({
      method: "PATCH",
      url: `/api/questions/${question.id}`,
      cookies: { cb_session: cookie },
      payload: {
        retellMd: "先通分再相加",
        summaryMd: "注意分母",
        retellAudioKey: presign.json().data.key
      }
    });
    expect(updated.json().data.retellMd).toBe("先通分再相加");
    expect(updated.json().data.summaryMd).toBe("注意分母");
    await cleanup();
  });
});
