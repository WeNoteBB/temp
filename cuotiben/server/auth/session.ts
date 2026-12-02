import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import type { User } from "../../shared/types";

export const COOKIE = "cb_session";
const TTL = 30 * 24 * 3600 * 1000;

export async function createSession(db: Db, userId: string) {
  const id = randomUUID();
  const now = Date.now();
  db.insert(sessions).values({ id, userId, expiresAt: now + TTL, createdAt: now }).run();
  return id;
}

export async function destroySession(db: Db, id: string) {
  db.delete(sessions).where(eq(sessions.id, id)).run();
}

export async function resolveUser(db: Db, sessionId: string | undefined): Promise<User | null> {
  if (!sessionId) return null;
  const row = db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, Date.now())))
    .get();
  if (!row || row.user.status !== "active") return null;
  return { id: row.user.id, phone: row.user.phone, role: row.user.role };
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const raw = req.cookies[COOKIE];
  const unsigned = raw ? req.unsignCookie(raw) : null;
  const user = unsigned?.valid ? await resolveUser(req.server.db, unsigned.value) : null;
  if (!user) {
    return reply.code(401).send({ ok: false, error: { code: "UNAUTHORIZED", message: "请先登录" } });
  }
  req.user = user;
}

export function setSessionCookie(app: FastifyInstance, reply: FastifyReply, id: string) {
  reply.setCookie(COOKIE, id, {
    signed: true,
    httpOnly: true,
    sameSite: "lax",
    secure: app.config.cookieSecure ?? app.config.isProd,
    path: "/",
    maxAge: TTL / 1000
  });
}
