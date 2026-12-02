import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { aiGradeSchema } from "../../shared/schemas";
import type { AiGrade } from "../../shared/types";
import type { Db } from "../db/client";
import { aiUsage, questions, subjects } from "../db/schema";
import type { AiProvider } from "../providers/ai";
import type { StorageProvider } from "../providers/storage";
import { getQuestion } from "./questions";
import { AppError } from "../errors";

function mimeOf(key: string) {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export async function gradeQuestion(
  deps: { db: Db; ai: AiProvider; storage: StorageProvider },
  userId: string,
  questionId: string,
  input: z.infer<typeof aiGradeSchema>
): Promise<AiGrade> {
  const { db, ai, storage } = deps;
  const question = getQuestion(db, userId, questionId);
  if (question.status !== "active") {
    throw new AppError(400, "QUESTION_ARCHIVED", "归档题目不能批改");
  }
  if (!input.answerText?.trim() && !input.imageKey) {
    throw new AppError(400, "ANSWER_REQUIRED", "请先输入答案或拍一张手写答案");
  }
  let image: { data: Buffer; mimeType: string } | undefined;
  if (input.imageKey) {
    if (!input.imageKey.startsWith(`u/${userId}/`)) {
      throw new AppError(404, "FILE_NOT_FOUND", "文件不存在");
    }
    image = { data: await storage.getObject(input.imageKey), mimeType: mimeOf(input.imageKey) };
  }
  const subject = db
    .select({ name: subjects.name })
    .from(subjects)
    .where(eq(subjects.id, question.subjectId))
    .get();
  const result = await ai.gradeAnswer({
    question,
    subjectName: subject?.name ?? "综合",
    answerText: input.answerText?.trim() || undefined,
    image
  });
  const grade: AiGrade = {
    result: result.result,
    feedback: result.feedback,
    model: result.usage?.model,
    createdAt: Date.now()
  };
  db.update(questions)
    .set({ lastAiGradeJson: grade, updatedAt: Date.now() })
    .where(and(eq(questions.id, questionId), eq(questions.userId, userId)))
    .run();
  if (result.usage) {
    db.insert(aiUsage)
      .values({
        id: randomUUID(),
        userId,
        type: "grade",
        model: result.usage.model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        createdAt: Date.now()
      })
      .run();
  }
  return grade;
}
