import { and, eq, inArray } from "drizzle-orm";
import type { Stats } from "../../shared/types";
import type { Db } from "../db/client";
import { attempts, questionTags, questions, subjects, tags } from "../db/schema";

function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function getStats(db: Db, userId: string, subjectId?: number): Stats {
  const subjectRows = db.select().from(subjects).orderBy(subjects.sort).all();
  const questionRows = db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.userId, userId),
        eq(questions.status, "active"),
        subjectId ? eq(questions.subjectId, subjectId) : undefined
      )
    )
    .all();
  const questionIds = questionRows.map((q) => q.id);
  const attemptRows = db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.targetType, "question")))
    .all()
    .filter((a) => questionIds.includes(a.targetId));

  const totalAttempts = attemptRows.length;
  const correct = attemptRows.filter((a) => a.result === "correct").length;
  const attemptsByQuestion = new Map<string, typeof attemptRows>();
  for (const a of attemptRows) {
    const list = attemptsByQuestion.get(a.targetId) ?? [];
    list.push(a);
    attemptsByQuestion.set(a.targetId, list);
  }

  const bySubject = subjectRows
    .map((s) => {
      const qs = questionRows.filter((q) => q.subjectId === s.id);
      const ids = new Set(qs.map((q) => q.id));
      const list = attemptRows.filter((a) => ids.has(a.targetId));
      const ok = list.filter((a) => a.result === "correct").length;
      return {
        subjectId: s.id,
        name: s.name,
        questions: qs.length,
        attempts: list.length,
        correctRate: list.length === 0 ? 0 : ok / list.length
      };
    })
    .filter((s) => s.questions > 0 || s.attempts > 0);

  const tagRows = questionIds.length
    ? db
        .select({ questionId: questionTags.questionId, tag: tags })
        .from(questionTags)
        .innerJoin(tags, eq(tags.id, questionTags.tagId))
        .where(inArray(questionTags.questionId, questionIds))
        .all()
    : [];
  const tagQuestionMap = new Map<string, Set<string>>();
  const tagNameMap = new Map<string, string>();
  for (const row of tagRows) {
    tagNameMap.set(row.tag.id, row.tag.name);
    const set = tagQuestionMap.get(row.tag.id) ?? new Set<string>();
    set.add(row.questionId);
    tagQuestionMap.set(row.tag.id, set);
  }
  const byTag = [...tagQuestionMap.entries()].map(([tagId, ids]) => {
    const list = attemptRows.filter((a) => ids.has(a.targetId));
    const ok = list.filter((a) => a.result === "correct").length;
    return {
      tagId,
      name: tagNameMap.get(tagId) ?? "",
      questions: ids.size,
      correctRate: list.length === 0 ? 0 : ok / list.length
    };
  });

  const days: string[] = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push(dayKey(d.getTime()));
  }
  const questionTrend = new Map<string, number>();
  for (const q of questionRows) {
    const key = dayKey(q.createdAt);
    questionTrend.set(key, (questionTrend.get(key) ?? 0) + 1);
  }
  const attemptTrend = new Map<string, number>();
  for (const a of attemptRows) {
    const key = dayKey(a.createdAt);
    attemptTrend.set(key, (attemptTrend.get(key) ?? 0) + 1);
  }
  const trend = days.map((date) => ({
    date,
    questions: questionTrend.get(date) ?? 0,
    attempts: attemptTrend.get(date) ?? 0
  }));

  const attemptDays = new Set(attemptRows.map((a) => dayKey(a.createdAt)));
  let streakDays = 0;
  const cursor = new Date();
  if (!attemptDays.has(dayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (attemptDays.has(dayKey(cursor.getTime()))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    totalQuestions: questionRows.length,
    totalAttempts,
    correctRate: totalAttempts === 0 ? 0 : correct / totalAttempts,
    streakDays,
    bySubject,
    byTag,
    trend
  };
}
