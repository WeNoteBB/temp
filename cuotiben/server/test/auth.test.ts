import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { loadConfig } from "../config";
import { LocalStorageProvider } from "../providers/local-storage";
import { createTestDb } from "./helpers";

async function makeApp() {
  const { db, cleanup } = createTestDb();
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-up-"));
  const app = await buildApp({
    db,
    config: { ...loadConfig(), uploadDir: dir },
    storage: new LocalStorageProvider(dir)
  });
  return { app, cleanup };
}

describe("auth", () => {
  it("手机号加密码登录成功并拿到 me", async () => {
    const { app, cleanup } = await makeApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { phone: "13800138000", password: "123456" }
    });
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies[0];
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      cookies: { cb_session: cookie.value }
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().data.phone).toBe("13800138000");
    cleanup();
  });

  it("错误密码被拒绝", async () => {
    const { app, cleanup } = await makeApp();
    const created = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { phone: "13800138000", password: "123456" }
    });
    expect(created.statusCode).toBe(200);
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { phone: "13800138000", password: "wrongpass" }
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("PASSWORD_INVALID");
    cleanup();
  });

  it("未登录访问 me 返回 401", async () => {
    const { app, cleanup } = await makeApp();
    const res = await app.inject({ method: "GET", url: "/api/me" });
    expect(res.statusCode).toBe(401);
    cleanup();
  });

  it("登录接口有频率限制", async () => {
    const { app, cleanup } = await makeApp();
    let last;
    for (let i = 0; i < 11; i++) {
      last = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { phone: "13800138000", password: "123456" }
      });
    }
    expect(last?.statusCode).toBe(429);
    expect(last?.json().error.code).toBe("RATE_LIMITED");
    cleanup();
  });
});
