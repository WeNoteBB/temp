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
    payload: { subjectId, stemMd: "原题：1+1=?" }
  });
  return res.json().data.id as string;
}

describe("variants", () => {
  it("生成、列出、更新、练习和删除变式题", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const questionId = await createQuestion(app, cookie);

    const generated = await app.inject({
      method: "POST",
      url: `/api/questions/${questionId}/variants`,
      cookies: { cb_session: cookie },
      payload: { count: 2, difficulty: 3 }
    });
    expect(generated.statusCode).toBe(200);
    const items = generated.json().data;
    expect(items).toHaveLength(2);
    expect(items[0].status).toBe("saved");
    expect(items[0].stemMd).toContain("变式");

    const list = await app.inject({
      method: "GET",
      url: `/api/questions/${questionId}/variants`,
      cookies: { cb_session: cookie }
    });
    expect(list.json().data).toHaveLength(2);

    const variantId = items[0].id as string;
    const updated = await app.inject({
      method: "PATCH",
      url: `/api/variants/${variantId}`,
      cookies: { cb_session: cookie },
      payload: { answerMd: "改过的答案" }
    });
    expect(updated.json().data.answerMd).toBe("改过的答案");

    const practice = await app.inject({
      method: "GET",
      url: `/api/variants/${variantId}`,
      cookies: { cb_session: cookie }
    });
    expect(practice.statusCode).toBe(200);

    const attempt = await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "variant",
        targetId: variantId,
        result: "correct",
        idempotencyKey: "variant-attempt-0001"
      }
    });
    expect(attempt.statusCode).toBe(200);

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/variants/${variantId}`,
      cookies: { cb_session: cookie }
    });
    expect(deleted.statusCode).toBe(200);
    const after = await app.inject({
      method: "GET",
      url: `/api/questions/${questionId}/variants`,
      cookies: { cb_session: cookie }
    });
    expect(after.json().data).toHaveLength(1);
    await cleanup();
  });

  it("变式题同样做用户隔离", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");
    const questionId = await createQuestion(app, cookieA);
    const generated = await app.inject({
      method: "POST",
      url: `/api/questions/${questionId}/variants`,
      cookies: { cb_session: cookieA },
      payload: { count: 1 }
    });
    const variantId = generated.json().data[0].id as string;

    const denied = await app.inject({
      method: "GET",
      url: `/api/variants/${variantId}`,
      cookies: { cb_session: cookieB }
    });
    expect(denied.statusCode).toBe(404);
    await cleanup();
  });
});
