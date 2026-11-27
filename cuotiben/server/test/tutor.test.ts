import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

async function createQuestion(
  app: Awaited<ReturnType<typeof createTestApp>>["app"],
  cookie: string
) {
  const subjectId = app.db.select().from(subjects).all()[0].id;
  const res = await app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId, stemMd: "1+1=?" }
  });
  return res.json().data.id as string;
}

describe("tutor", () => {
  it("AI 讲题返回回复并支持历史", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const questionId = await createQuestion(app, cookie);

    const res = await app.inject({
      method: "POST",
      url: `/api/questions/${questionId}/tutor`,
      cookies: { cb_session: cookie },
      payload: {
        message: "为什么等于 2？",
        history: [{ role: "assistant", content: "先想想 1 加 1。" }]
      }
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.reply).toContain("Mock 讲题");
    await cleanup();
  });

  it("别人的题不能讲", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");
    const questionId = await createQuestion(app, cookieA);

    const res = await app.inject({
      method: "POST",
      url: `/api/questions/${questionId}/tutor`,
      cookies: { cb_session: cookieB },
      payload: { message: "讲讲" }
    });
    expect(res.statusCode).toBe(404);
    await cleanup();
  });
});
