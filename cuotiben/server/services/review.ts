import type { Question } from "../../shared/types";
import type { Db } from "../db/client";
import { listQuestions } from "./questions";

const DUE_MS = 3 * 24 * 3600 * 1000;

export function listReviewQuestions(db: Db, userId: string, limit = 20): Question[] {
  const questions = listQuestions(db, userId, { sort: "recentAttempt", limit: 200 });
  const now = Date.now();
  return questions
    .filter((question) => {
      if (!question.lastAttempt) return true;
      if (question.lastAttempt.result === "wrong") return true;
      return now - question.lastAttempt.createdAt >= DUE_MS;
    })
    .sort(
      (a, b) =>
        (a.lastAttempt?.createdAt ?? 0) - (b.lastAttempt?.createdAt ?? 0)
    )
    .slice(0, Math.min(limit, 50));
}
