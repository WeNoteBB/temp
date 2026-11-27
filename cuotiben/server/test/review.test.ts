import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { attempts, subjects } from "../db/schema";

async function createQuestion(
  app: Awaited<ReturnType<typeof createTestApp>>["app"],
  cookie: string
) {
  const subjectId = app.db.select().from(subjects).all()[0].id;
  const res = await app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId, stemMd: "复习题" }
  });
  return res.json().data.id as string;
}

describe("review queue", () => {
  it("未订正、答错和超过 3 天的题会进入复习", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const freshId = await createQuestion(app, cookie);
    const wrongId = await createQuestion(app, cookie);
    const oldId = await createQuestion(app, cookie);

    await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: wrongId,
        result: "wrong",
        idempotencyKey: "review-wrong-0001"
      }
    });
    await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: oldId,
        result: "correct",
        idempotencyKey: "review-old-0001"
      }
    });
    app.db
      .update(attempts)
      .set({ createdAt: Date.now() - 4 * 24 * 3600 * 1000 })
      .where(eq(attempts.targetId, oldId))
      .run();

    const res = await app.inject({
      method: "GET",
      url: "/api/review",
      cookies: { cb_session: cookie }
    });
    const ids = res.json().data.map((q: { id: string }) => q.id);
    expect(ids).toContain(freshId);
    expect(ids).toContain(wrongId);
    expect(ids).toContain(oldId);
    await cleanup();
  });

  it("最近答对的题不进入复习", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const id = await createQuestion(app, cookie);
    await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: id,
        result: "correct",
        idempotencyKey: "review-correct-0001"
      }
    });
    const res = await app.inject({
      method: "GET",
      url: "/api/review",
      cookies: { cb_session: cookie }
    });
    expect(res.json().data.map((q: { id: string }) => q.id)).not.toContain(id);
    await cleanup();
  });
});
