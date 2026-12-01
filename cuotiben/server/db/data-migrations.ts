import { eq, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { captures, questions } from "./schema";
import { ensureDefaultNotebook } from "../services/notebooks";

/**
 * 把升级前没有 notebookId 的题目/拍题记录归入“未分类”错题本。
 * 幂等：只处理 notebookId 为空的行。
 */
export function migrateNotebookAssignments(db: Db) {
  const questionRows = db
    .select()
    .from(questions)
    .where(isNull(questions.notebookId))
    .all();
  for (const row of questionRows) {
    const notebookId = ensureDefaultNotebook(db, row.userId, row.subjectId);
    db.update(questions)
      .set({ notebookId })
      .where(eq(questions.id, row.id))
      .run();
  }

  const captureRows = db
    .select()
    .from(captures)
    .where(isNull(captures.notebookId))
    .all();
  for (const row of captureRows) {
    const notebookId = ensureDefaultNotebook(db, row.userId, row.subjectId);
    db.update(captures)
      .set({ notebookId })
      .where(eq(captures.id, row.id))
      .run();
  }
}
