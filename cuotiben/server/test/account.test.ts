import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp, login } from "./helpers";
import { subjects } from "../db/schema";

describe("account", () => {
  it("导出数据并注销账号", async () => {
    const { app, cleanup } = await createTestApp();
    const cookie = await login(app);
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      cookies: { cb_session: cookie }
    });
    const userId = me.json().data.id as string;
    const subjectId = app.db.select().from(subjects).all()[0].id;
    const created = await app.inject({
      method: "POST",
      url: "/api/questions",
      cookies: { cb_session: cookie },
      payload: { subjectId, stemMd: "导出的题" }
    });
    const questionId = created.json().data.id as string;
    await app.inject({
      method: "POST",
      url: "/api/attempts",
      cookies: { cb_session: cookie },
      payload: {
        targetType: "question",
        targetId: questionId,
        result: "correct",
        idempotencyKey: "account-key-0001"
      }
    });

    const fileDir = join(app.config.uploadDir, "u", userId, "capture");
    await mkdir(fileDir, { recursive: true });
    await writeFile(join(fileDir, "a.png"), Buffer.from("abc"));

    const exported = await app.inject({
      method: "GET",
      url: "/api/account/export",
      cookies: { cb_session: cookie }
    });
    expect(exported.statusCode).toBe(200);
    const data = exported.json().data;
    expect(data.user.phone).toBe("13800138000");
    expect(data.questions).toHaveLength(1);
    expect(data.attempts).toHaveLength(1);

    const deleted = await app.inject({
      method: "DELETE",
      url: "/api/account",
      cookies: { cb_session: cookie }
    });
    expect(deleted.statusCode).toBe(200);

    const meAfter = await app.inject({
      method: "GET",
      url: "/api/me",
      cookies: { cb_session: cookie }
    });
    expect(meAfter.statusCode).toBe(401);

    await expect(stat(join(app.config.uploadDir, "u", userId))).rejects.toThrow();

    const relogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { phone: "13800138000", inviteCode: "FAMILY" }
    });
    const newCookie = relogin.cookies[0].value;
    const list = await app.inject({
      method: "GET",
      url: "/api/questions",
      cookies: { cb_session: newCookie }
    });
    expect(list.json().data).toHaveLength(0);
    await cleanup();
  });
});
