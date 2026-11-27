import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

async function createQuestion(app: Awaited<ReturnType<typeof createTestApp>>["app"], cookie: string, extra = {}) {
  const subjectId = app.db.select().from(subjects).all()[0].id;
  return app.inject({
    method: "POST",
    url: "/api/questions",
    cookies: { cb_session: cookie },
    payload: { subjectId, stemMd: "1+1=?", ...extra }
  });
}

describe("questions", () => {
  it("创建、列表、详情、更新、删除", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const created = await createQuestion(app, cookie);
    expect(created.statusCode).toBe(200);
    const id = created.json().data.id;
    expect(created.json().data.stemPlain).toBe("1+1=?");

    const list = await app.inject({
      method: "GET",
      url: "/api/questions",
      cookies: { cb_session: cookie }
    });
    expect(list.json().data).toHaveLength(1);

    const detail = await app.inject({
      method: "GET",
      url: `/api/questions/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(detail.json().data.id).toBe(id);

    const updated = await app.inject({
      method: "PATCH",
      url: `/api/questions/${id}`,
      cookies: { cb_session: cookie },
      payload: { stemMd: "2+2=?" }
    });
    expect(updated.json().data.stemMd).toBe("2+2=?");

    const del = await app.inject({
      method: "DELETE",
      url: `/api/questions/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(del.statusCode).toBe(200);
    const gone = await app.inject({
      method: "GET",
      url: `/api/questions/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(gone.statusCode).toBe(404);
    await cleanup();
  });

  it("按科目、标签和关键词筛选", async () => {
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

    await app.inject({
      method: "POST",
      url: "/api/questions",
      cookies: { cb_session: cookie },
      payload: { subjectId: math.id, stemMd: "计算 1/2 + 1/3", tagIds: [tagId] }
    });
    await app.inject({
      method: "POST",
      url: "/api/questions",
      cookies: { cb_session: cookie },
      payload: { subjectId: math.id, stemMd: "解方程 x+1=2" }
    });

    const byTag = await app.inject({
      method: "GET",
      url: `/api/questions?tagIds=${tagId}`,
      cookies: { cb_session: cookie }
    });
    expect(byTag.json().data).toHaveLength(1);

    const byQ = await app.inject({
      method: "GET",
      url: `/api/questions?q=${encodeURIComponent("解方程")}`,
      cookies: { cb_session: cookie }
    });
    expect(byQ.json().data).toHaveLength(1);

    const bySubject = await app.inject({
      method: "GET",
      url: `/api/questions?subjectId=${math.id}`,
      cookies: { cb_session: cookie }
    });
    expect(bySubject.json().data).toHaveLength(2);
    await cleanup();
  });

  it("用户之间数据隔离", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");
    const created = await createQuestion(app, cookieA);
    const id = created.json().data.id;

    const listB = await app.inject({
      method: "GET",
      url: "/api/questions",
      cookies: { cb_session: cookieB }
    });
    expect(listB.json().data).toHaveLength(0);

    const detailB = await app.inject({
      method: "GET",
      url: `/api/questions/${id}`,
      cookies: { cb_session: cookieB }
    });
    expect(detailB.statusCode).toBe(404);
    await cleanup();
  });

  it("归档 / 恢复，并支持掌握状态与时间筛选", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const mastered = await createQuestion(app, cookie, { stemMd: "已掌握题" });
    const fresh = await createQuestion(app, cookie, { stemMd: "未订正题" });
    const masteredId = mastered.json().data.id;

    for (let i = 0; i < 2; i++) {
      await app.inject({
        method: "POST",
        url: "/api/attempts",
        cookies: { cb_session: cookie },
        payload: {
          targetType: "question",
          targetId: masteredId,
          result: "correct",
          idempotencyKey: `mastered-key-000${i}`
        }
      });
    }

    const archived = await app.inject({
      method: "POST",
      url: `/api/questions/${fresh.json().data.id}/archive`,
      cookies: { cb_session: cookie }
    });
    expect(archived.json().data.status).toBe("archived");

    const activeList = await app.inject({
      method: "GET",
      url: "/api/questions",
      cookies: { cb_session: cookie }
    });
    expect(activeList.json().data).toHaveLength(1);

    const archivedList = await app.inject({
      method: "GET",
      url: "/api/questions?status=archived",
      cookies: { cb_session: cookie }
    });
    expect(archivedList.json().data).toHaveLength(1);
    expect(archivedList.json().data[0].stemPlain).toBe("未订正题");

    const archivedDetail = await app.inject({
      method: "GET",
      url: `/api/questions/${fresh.json().data.id}`,
      cookies: { cb_session: cookie }
    });
    expect(archivedDetail.statusCode).toBe(200);

    const restored = await app.inject({
      method: "POST",
      url: `/api/questions/${fresh.json().data.id}/restore`,
      cookies: { cb_session: cookie }
    });
    expect(restored.json().data.status).toBe("active");

    const byMastery = await app.inject({
      method: "GET",
      url: "/api/questions?mastery=mastered",
      cookies: { cb_session: cookie }
    });
    expect(byMastery.json().data).toHaveLength(1);
    expect(byMastery.json().data[0].id).toBe(masteredId);

    const byNew = await app.inject({
      method: "GET",
      url: "/api/questions?mastery=new",
      cookies: { cb_session: cookie }
    });
    expect(byNew.json().data).toHaveLength(1);

    const future = await app.inject({
      method: "GET",
      url: `/api/questions?from=${Date.now() + 60_000}`,
      cookies: { cb_session: cookie }
    });
    expect(future.json().data).toHaveLength(0);
    await cleanup();
  });
});
