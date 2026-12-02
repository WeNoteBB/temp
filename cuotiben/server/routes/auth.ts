import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { loginSchema } from "../../shared/schemas";
import { users } from "../db/schema";
import { COOKIE, createSession, destroySession, requireAuth, setSessionCookie } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";
import { hashPassword, verifyPassword } from "../auth/password";

export async function authRoutes(app: FastifyInstance) {
  app.post(
    "/api/auth/login",
    {
      preHandler: rateLimitPreHandler({
        limit: 10,
        windowMs: 60_000,
        key: (req) => `login:${req.ip}`
      })
    },
    async (req, reply) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
      }
      const { phone, password } = parsed.data;
      const now = Date.now();

      let user = app.db.select().from(users).where(eq(users.phone, phone)).get();
      if (!user) {
        user = {
          id: randomUUID(),
          phone,
          role: "student",
          status: "active",
          passwordHash: hashPassword(password),
          createdAt: now,
          updatedAt: now
        };
        app.db.insert(users).values(user).run();
      } else if (!user.passwordHash) {
        // 老账号第一次用密码登录时补设密码
        app.db
          .update(users)
          .set({ passwordHash: hashPassword(password), updatedAt: now })
          .where(eq(users.id, user.id))
          .run();
        user = { ...user, passwordHash: "updated" };
      } else if (!verifyPassword(password, user.passwordHash)) {
        return reply
          .code(401)
          .send({ ok: false, error: { code: "PASSWORD_INVALID", message: "手机号或密码不正确" } });
      }

      if (user.status !== "active") {
        return reply.code(403).send({ ok: false, error: { code: "USER_DISABLED", message: "账号已停用" } });
      }

      const sid = await createSession(app.db, user.id);
      setSessionCookie(app, reply, sid);
      return { ok: true, data: { id: user.id, phone: user.phone, role: user.role } };
    }
  );

  app.post("/api/auth/logout", { preHandler: requireAuth }, async (req, reply) => {
    const raw = req.cookies[COOKIE];
    const unsigned = raw ? req.unsignCookie(raw) : null;
    if (unsigned?.valid) await destroySession(app.db, unsigned.value);
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true, data: { ok: true } };
  });

  app.get("/api/me", { preHandler: requireAuth }, async (req) => ({ ok: true, data: req.user }));
}
