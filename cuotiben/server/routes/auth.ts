import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { loginSchema } from "../../shared/schemas";
import { invites, users } from "../db/schema";
import { COOKIE, createSession, destroySession, requireAuth, setSessionCookie } from "../auth/session";
import { rateLimitPreHandler } from "../auth/rate-limit";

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
    const { phone, inviteCode } = parsed.data;
    const now = Date.now();
    const invite = app.db.select().from(invites).where(eq(invites.code, inviteCode)).get();
    if (!invite) {
      return reply.code(403).send({ ok: false, error: { code: "INVITE_INVALID", message: "邀请码无效" } });
    }
    if (invite.expiresAt && invite.expiresAt < now) {
      return reply.code(403).send({ ok: false, error: { code: "INVITE_EXPIRED", message: "邀请码已过期" } });
    }
    if (invite.maxUses != null && invite.usedCount >= invite.maxUses) {
      return reply.code(403).send({ ok: false, error: { code: "INVITE_USED", message: "邀请码已用完" } });
    }

    let user = app.db.select().from(users).where(eq(users.phone, phone)).get();
    if (!user) {
      user = {
        id: randomUUID(),
        phone,
        role: "student",
        status: "active",
        createdAt: now,
        updatedAt: now
      };
      app.db.insert(users).values(user).run();
    }
    if (user.status !== "active") {
      return reply.code(403).send({ ok: false, error: { code: "USER_DISABLED", message: "账号已停用" } });
    }

    app.db
      .update(invites)
      .set({ usedCount: invite.usedCount + 1, lastUsedAt: now })
      .where(eq(invites.code, inviteCode))
      .run();
    const sid = await createSession(app.db, user.id);
    setSessionCookie(app, reply, sid);
    return { ok: true, data: { id: user.id, phone: user.phone, role: user.role } };
  });

  app.post("/api/auth/logout", { preHandler: requireAuth }, async (req, reply) => {
    const raw = req.cookies[COOKIE];
    const unsigned = raw ? req.unsignCookie(raw) : null;
    if (unsigned?.valid) await destroySession(app.db, unsigned.value);
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true, data: { ok: true } };
  });

  app.get("/api/me", { preHandler: requireAuth }, async (req) => ({ ok: true, data: req.user }));
}
