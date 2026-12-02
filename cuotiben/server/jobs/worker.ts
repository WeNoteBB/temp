import { randomUUID } from "node:crypto";
import { and, asc, eq, lte } from "drizzle-orm";
import type { Db } from "../db/client";
import { jobs } from "../db/schema";

export const MAX_JOB_ATTEMPTS = 3;

export interface JobHandlerContext {
  attempts: number;
  maxAttempts: number;
}

export type JobHandler = (payload: unknown, ctx: JobHandlerContext) => Promise<void>;

export interface WorkerDeps {
  db: Db;
  handlers: Record<string, JobHandler>;
  pollMs?: number;
  log?: (message: string, error?: unknown) => void;
}

type JobRow = typeof jobs.$inferSelect;

export function enqueueJob(
  db: Pick<Db, "insert">,
  type: string,
  payload: unknown,
  runAfter = Date.now()
): string {
  const id = randomUUID();
  const now = Date.now();
  db.insert(jobs)
    .values({
      id,
      type,
      payloadJson: payload,
      status: "pending",
      attempts: 0,
      runAfter,
      createdAt: now,
      updatedAt: now
    })
    .run();
  return id;
}

export function resetStaleJobs(db: Db) {
  db.update(jobs)
    .set({ status: "pending", updatedAt: Date.now() })
    .where(eq(jobs.status, "running"))
    .run();
}

function claimNextJob(db: Db): JobRow | null {
  const now = Date.now();
  return db.transaction((tx) => {
    const row = tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, "pending"), lte(jobs.runAfter, now)))
      .orderBy(asc(jobs.createdAt))
      .get();
    if (!row) return null;
    tx.update(jobs)
      .set({ status: "running", attempts: row.attempts + 1, updatedAt: now })
      .where(and(eq(jobs.id, row.id), eq(jobs.status, "pending")))
      .run();
    return { ...row, attempts: row.attempts + 1 };
  });
}

export async function runWorkerOnce(deps: WorkerDeps): Promise<boolean> {
  const job = claimNextJob(deps.db);
  if (!job) return false;

  try {
    const handler = deps.handlers[job.type];
    if (!handler) throw new Error(`未知任务类型：${job.type}`);
    await handler(job.payloadJson, {
      attempts: job.attempts,
      maxAttempts: MAX_JOB_ATTEMPTS
    });
    deps.db
      .update(jobs)
      .set({ status: "done", lastError: null, updatedAt: Date.now() })
      .where(eq(jobs.id, job.id))
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (job.attempts < MAX_JOB_ATTEMPTS) {
      deps.db
        .update(jobs)
        .set({
          status: "pending",
          lastError: message,
          runAfter: Date.now() + 2 ** job.attempts * 1000,
          updatedAt: Date.now()
        })
        .where(eq(jobs.id, job.id))
        .run();
    } else {
      deps.db
        .update(jobs)
        .set({ status: "failed", lastError: message, updatedAt: Date.now() })
        .where(eq(jobs.id, job.id))
        .run();
    }
    deps.log?.(`job ${job.id} failed`, error);
  }

  return true;
}

export function startWorker(deps: WorkerDeps): () => void {
  resetStaleJobs(deps.db);
  let running = false;
  let stopped = false;
  const timer = setInterval(async () => {
    if (running || stopped) return;
    running = true;
    try {
      await runWorkerOnce(deps);
    } catch (error) {
      deps.log?.("worker poll failed", error);
    } finally {
      running = false;
    }
  }, deps.pollMs ?? 500);
  timer.unref?.();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
