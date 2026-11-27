import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";

describe("tags", () => {
  it("列出预置标签并创建自定义标签", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);

    const preset = await app.inject({
      method: "GET",
      url: "/api/tags",
      cookies: { cb_session: cookie }
    });
    expect(preset.statusCode).toBe(200);
    expect(preset.json().data.length).toBeGreaterThan(10);

    const created = await app.inject({
      method: "POST",
      url: "/api/tags",
      cookies: { cb_session: cookie },
      payload: { dimension: "unit", name: "第一单元" }
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().data.name).toBe("第一单元");

    const list = await app.inject({
      method: "GET",
      url: "/api/tags?dimension=unit",
      cookies: { cb_session: cookie }
    });
    expect(list.json().data.some((t: { name: string }) => t.name === "第一单元")).toBe(true);
    await cleanup();
  });

  it("停用后的自定义标签默认不返回，管理接口可包含", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const created = await app.inject({
      method: "POST",
      url: "/api/tags",
      cookies: { cb_session: cookie },
      payload: { dimension: "unit", name: "待停用标签" }
    });
    const id = created.json().data.id as string;

    const disabled = await app.inject({
      method: "PATCH",
      url: `/api/tags/${id}`,
      cookies: { cb_session: cookie },
      payload: { active: false }
    });
    expect(disabled.statusCode).toBe(200);

    const normal = await app.inject({
      method: "GET",
      url: "/api/tags",
      cookies: { cb_session: cookie }
    });
    expect(normal.json().data.some((t: { id: string }) => t.id === id)).toBe(false);

    const managed = await app.inject({
      method: "GET",
      url: "/api/tags?includeInactive=1",
      cookies: { cb_session: cookie }
    });
    const item = managed.json().data.find((t: { id: string }) => t.id === id);
    expect(item.active).toBe(false);
    await cleanup();
  });

  it("只能修改自己的标签", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");

    const created = await app.inject({
      method: "POST",
      url: "/api/tags",
      cookies: { cb_session: cookieA },
      payload: { dimension: "unit", name: "A 的单元" }
    });
    const id = created.json().data.id;

    const denied = await app.inject({
      method: "PATCH",
      url: `/api/tags/${id}`,
      cookies: { cb_session: cookieB },
      payload: { name: "B 改名" }
    });
    expect(denied.statusCode).toBe(404);

    const ok = await app.inject({
      method: "PATCH",
      url: `/api/tags/${id}`,
      cookies: { cb_session: cookieA },
      payload: { name: "A 改名" }
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data.name).toBe("A 改名");
    await cleanup();
  });

  it("删除自定义标签", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const created = await app.inject({
      method: "POST",
      url: "/api/tags",
      cookies: { cb_session: cookie },
      payload: { dimension: "type", name: "临时标签" }
    });
    const id = created.json().data.id;
    const del = await app.inject({
      method: "DELETE",
      url: `/api/tags/${id}`,
      cookies: { cb_session: cookie }
    });
    expect(del.statusCode).toBe(200);
    const list = await app.inject({
      method: "GET",
      url: "/api/tags",
      cookies: { cb_session: cookie }
    });
    expect(list.json().data.some((t: { id: string }) => t.id === id)).toBe(false);
    await cleanup();
  });
});
