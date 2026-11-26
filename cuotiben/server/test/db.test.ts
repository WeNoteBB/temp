import { describe, expect, it } from "vitest";
import { createTestDb } from "./helpers";
import { invites, subjects, tags } from "../db/schema";

describe("db seed", () => {
  it("插入三个科目", () => {
    const { db, cleanup } = createTestDb();
    expect(db.select().from(subjects).all()).toHaveLength(3);
    cleanup();
  });

  it("插入预置标签和开发邀请码", () => {
    const { db, cleanup } = createTestDb();
    expect(db.select().from(tags).all().length).toBeGreaterThan(10);
    expect(db.select().from(invites).all()[0].code).toBe("FAMILY");
    cleanup();
  });
});
