import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { tutorSchema } from "../../shared/schemas";
import type { Db } from "../db/client";
import { aiUsage, questions, subjects } from "../db/schema";
import type { AiProvider } from "../providers/ai";
import { AppError } from "../errors";
import { getQuestion } from "./questions";

type TutorInput = z.infer<typeof tutorSchema>;

export async function tutorQuestion(
  deps: { db: Db; ai: AiProvider },
  userId: string,
  questionId: string,
  input: TutorInput
) {
  const { db, ai } = deps;
  const row = db
    .select()
    .from(questions)
    .where(eq(questions.id, questionId))
    .get();
  if (!row || row.userId !== userId) {
    throw new AppError(404, "QUESTION_NOT_FOUND", "题目不存在");
  }
  if (row.status !== "active") {
    throw new AppError(409, "QUESTION_ARCHIVED", "归档题目不能讲题");
  }
  const question = getQuestion(db, userId, questionId);
  const subject = db.select().from(subjects).where(eq(subjects.id, row.subjectId)).get();
  const result = await ai.tutor({
    question,
    subjectName: subject?.name ?? "综合",
    history: input.history,
    message: input.message
  });
  if (result.usage) {
    db.insert(aiUsage)
      .values({
        id: randomUUID(),
        userId,
        type: "tutor",
        model: result.usage.model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        costCents: 0,
        createdAt: Date.now()
      })
      .run();
  }
  return { reply: result.text, model: result.usage?.model ?? null };
}
