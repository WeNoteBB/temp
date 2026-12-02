import { randomUUID } from "node:crypto";
import { and, eq, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import type { Tag, TagDimension } from "../../shared/types";
import type { tagCreateSchema, tagUpdateSchema } from "../../shared/schemas";
import type { Db } from "../db/client";
import { questionTags, tags } from "../db/schema";
import { AppError } from "../errors";

export function listTags(
  db: Db,
  userId: string,
  dimension?: TagDimension,
  includeInactive = false
): Tag[] {
  const conditions = [
    or(isNull(tags.userId), eq(tags.userId, userId)),
    dimension ? eq(tags.dimension, dimension) : undefined
  ];
  if (!includeInactive) conditions.push(eq(tags.active, true));
  return db
    .select()
    .from(tags)
    .where(and(...conditions))
    .orderBy(tags.dimension, tags.sort)
    .all() as Tag[];
}

export function createTag(db: Db, userId: string, input: z.infer<typeof tagCreateSchema>): Tag {
  if (input.parentId) {
    const parent = db.select().from(tags).where(eq(tags.id, input.parentId)).get();
    if (!parent || (parent.userId !== null && parent.userId !== userId)) {
      throw new AppError(400, "TAG_PARENT_INVALID", "父标签不存在");
    }
  }
  const id = randomUUID();
  db.insert(tags)
    .values({
      id,
      userId,
      dimension: input.dimension,
      name: input.name,
      parentId: input.parentId ?? null,
      color: input.color ?? null
    })
    .run();
  return db.select().from(tags).where(eq(tags.id, id)).get() as Tag;
}

export function updateTag(
  db: Db,
  userId: string,
  id: string,
  input: z.infer<typeof tagUpdateSchema>
): Tag {
  const existing = db.select().from(tags).where(eq(tags.id, id)).get();
  if (!existing || existing.userId !== userId) {
    throw new AppError(404, "TAG_NOT_FOUND", "标签不存在");
  }
  db.update(tags)
    .set({
      name: input.name ?? existing.name,
      parentId: input.parentId === undefined ? existing.parentId : input.parentId,
      color: input.color === undefined ? existing.color : input.color,
      active: input.active ?? existing.active,
      sort: input.sort ?? existing.sort
    })
    .where(and(eq(tags.id, id), eq(tags.userId, userId)))
    .run();
  return db.select().from(tags).where(eq(tags.id, id)).get() as Tag;
}

export function deleteTag(db: Db, userId: string, id: string) {
  const existing = db.select().from(tags).where(eq(tags.id, id)).get();
  if (!existing || existing.userId !== userId) {
    throw new AppError(404, "TAG_NOT_FOUND", "标签不存在");
  }
  db.transaction((tx) => {
    tx.delete(questionTags).where(eq(questionTags.tagId, id)).run();
    tx.delete(tags).where(and(eq(tags.id, id), eq(tags.userId, userId))).run();
  });
}
