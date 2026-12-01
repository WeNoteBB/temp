import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";

describe("uploads", () => {
  it("本地预签名、上传、读取", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);

    const presign = await app.inject({
      method: "POST",
      url: "/api/uploads/presign",
      cookies: { cb_session: cookie },
      payload: { purpose: "attempt", contentType: "image/png", size: 5 }
    });
    expect(presign.statusCode).toBe(200);
    const { key, url } = presign.json().data;
    expect(key).toMatch(/^u\/.+\/attempt\//);

    const put = await app.inject({
      method: "PUT",
      url,
      cookies: { cb_session: cookie },
      headers: { "content-type": "image/png" },
      payload: Buffer.from("hello")
    });
    expect(put.statusCode).toBe(200);

    const get = await app.inject({
      method: "GET",
      url: `/files/${key}`,
      cookies: { cb_session: cookie }
    });
    expect(get.statusCode).toBe(200);
    expect(get.body).toBe("hello");
    expect(get.headers["content-type"]).toContain("image/png");

    const sign = await app.inject({
      method: "GET",
      url: `/api/uploads/sign?key=${encodeURIComponent(key)}`,
      cookies: { cb_session: cookie }
    });
    expect(sign.json().data.url).toBe(`/files/${key}`);
    await cleanup();
  });

  it("本地 PUT 支持大于 1MB 的图片", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);

    const size = 2 * 1024 * 1024;
    const presign = await app.inject({
      method: "POST",
      url: "/api/uploads/presign",
      cookies: { cb_session: cookie },
      payload: { purpose: "capture", contentType: "image/jpeg", size }
    });
    expect(presign.statusCode).toBe(200);
    const { key, url } = presign.json().data;

    const put = await app.inject({
      method: "PUT",
      url,
      cookies: { cb_session: cookie },
      headers: { "content-type": "image/jpeg" },
      payload: Buffer.alloc(size, 1)
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().data.key).toBe(key);
    await cleanup();
  });

  it("不能读取别人的文件", async () => {
    const { app, cleanup } = await createTestApp();
    const cookieA = await login(app, "13800138000");
    const cookieB = await login(app, "13900139000");
    const presign = await app.inject({
      method: "POST",
      url: "/api/uploads/presign",
      cookies: { cb_session: cookieA },
      payload: { purpose: "attempt", contentType: "image/png", size: 5 }
    });
    const { key, url } = presign.json().data;
    await app.inject({
      method: "PUT",
      url,
      cookies: { cb_session: cookieA },
      headers: { "content-type": "image/png" },
      payload: Buffer.from("hello")
    });
    const res = await app.inject({
      method: "GET",
      url: `/files/${key}`,
      cookies: { cb_session: cookieB }
    });
    expect(res.statusCode).toBe(404);
    await cleanup();
  });
});
