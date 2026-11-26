import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

async function seedQuestion(app: Awaited<ReturnType<typeof createTestApp>>["app"], cookie: string) {
  const subjectId = app.db.select().from(subjects).all()[0].id;
  const res = await app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId, stemMd: "1+1=?" }
  });
  return res.json().data.id as string;
}

describe("attempts", () => {
  it("创建订正并幂等去重", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const questionId = await seedQuestion(app, cookie);

    const first = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: questionId,
        result: "correct",
        idempotencyKey: "test-key-0001"
      }
    });
    expect(first.statusCode).toBe(200);
    const id = first.json().data.id;

    const dup = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: questionId,
        result: "wrong",
        idempotencyKey: "test-key-0001"
      }
    });
    expect(dup.json().data.id).toBe(id);

    const list = await app.inject({
      method: "GET",
      url: `/api/attempts?targetType=question&targetId=${questionId}`,
      cookies: { cb_session: cookie }
    });
    expect(list.json().data).toHaveLength(1);
    await cleanup();
  });

  it("不能给别人的题创建订正", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");
    const questionId = await seedQuestion(app, cookieA);

    const res = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookieB },
      payload: {
        targetType: "question",
        targetId: questionId,
        result: "correct",
        idempotencyKey: "test-key-0002"
      }
    });
    expect(res.statusCode).toBe(404);
    await cleanup();
  });
});
