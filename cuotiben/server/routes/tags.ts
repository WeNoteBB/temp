import type { FastifyInstance } from "fastify";
import { tagCreateSchema, tagUpdateSchema } from "../../shared/schemas";
import type { TagDimension } from "../../shared/types";
import { requireAuth } from "../auth/session";
import { createTag, deleteTag, listTags, updateTag } from "../services/tags";

const DIMENSIONS: TagDimension[] = ["grade", "unit", "type", "error_reason", "difficulty", "source"];

function parseDimension(value: unknown): TagDimension | undefined {
  return typeof value === "string" && DIMENSIONS.includes(value as TagDimension)
    ? (value as TagDimension)
    : undefined;
}

export async function tagRoutes(app: FastifyInstance) {
  app.get("/api/tags", { preHandler: requireAuth }, async (req) => {
    const query = req.query as { dimension?: string; includeInactive?: string };
    const dimension = parseDimension(query.dimension);
    return {
      ok: true,
      data: listTags(app.db, req.user.id, dimension, query.includeInactive === "1")
    };
  });

  app.post("/api/tags", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = tagCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    return { ok: true, data: createTag(app.db, req.user.id, parsed.data) };
  });

  app.patch("/api/tags/:id", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = tagUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { id } = req.params as { id: string };
    return { ok: true, data: updateTag(app.db, req.user.id, id, parsed.data) };
  });

  app.delete("/api/tags/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    deleteTag(app.db, req.user.id, id);
    return { ok: true, data: { ok: true } };
  });
}
