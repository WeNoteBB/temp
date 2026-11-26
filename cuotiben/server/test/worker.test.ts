import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { jobs } from "../db/schema";
import { enqueueJob, resetStaleJobs, runWorkerOnce } from "../jobs/worker";
import { createTestDb } from "./helpers";

describe("job worker", () => {
  it("成功任务置 done，并带 attempts 上下文", async () => {
    const { db, cleanup } = createTestDb();
    const id = enqueueJob(db, "demo", { value: 1 });
    const handler = vi.fn(async () => {});
    const ran = await runWorkerOnce({ db, handlers: { demo: handler } });
    expect(ran).toBe(true);
    expect(handler).toHaveBeenCalledWith({ value: 1 }, { attempts: 1, maxAttempts: 3 });
    expect(db.select().from(jobs).where(eq(jobs.id, id)).get()?.status).toBe("done");
    cleanup();
  });

  it("失败任务退避重试，3 次后 failed，并记录日志", async () => {
    const { db, cleanup } = createTestDb();
    const id = enqueueJob(db, "demo", {});
    const handler = vi.fn(async () => {
      throw new Error("boom");
    });
    const log = vi.fn();
    for (let i = 0; i < 3; i++) {
      db.update(jobs).set({ runAfter: 0 }).where(eq(jobs.id, id)).run();
      await runWorkerOnce({ db, handlers: { demo: handler }, log });
    }
    const row = db.select().from(jobs).where(eq(jobs.id, id)).get()!;
    expect(row.status).toBe("failed");
    expect(row.attempts).toBe(3);
    expect(row.lastError).toBe("boom");
    expect(handler).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledTimes(3);
    expect(log.mock.calls[0][0]).toContain("failed");
    cleanup();
  });

  it("resetStaleJobs 把 running 复位为 pending", () => {
    const { db, cleanup } = createTestDb();
    const id = enqueueJob(db, "demo", {});
    db.update(jobs).set({ status: "running" }).where(eq(jobs.id, id)).run();
    resetStaleJobs(db);
    expect(db.select().from(jobs).where(eq(jobs.id, id)).get()?.status).toBe("pending");
    cleanup();
  });
});
