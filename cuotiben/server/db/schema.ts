import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { AiGrade, BBox, QuestionOption } from "../../shared/types";

const now = () => Date.now();

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  phone: text("phone").notNull().unique(),
  role: text("role", { enum: ["student", "parent", "admin"] }).notNull().default("student"),
  status: text("status", { enum: ["active", "disabled"] }).notNull().default("active"),
  passwordHash: text("password_hash"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now)
});

export const invites = sqliteTable("invites", {
  code: text("code").primaryKey(),
  createdBy: text("created_by"),
  note: text("note"),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  expiresAt: integer("expires_at"),
  lastUsedAt: integer("last_used_at"),
  createdAt: integer("created_at").notNull().$defaultFn(now)
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [index("sessions_user_idx").on(t.userId)]
);

export const subjects = sqliteTable("subjects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code", { enum: ["chinese", "math", "english"] }).notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0)
});

export const curriculumEditions = sqliteTable(
  "curriculum_editions",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    subjectCode: text("subject_code", { enum: ["chinese", "math", "english"] }).notNull(),
    stage: text("stage", { enum: ["primary", "junior", "senior"] }).notNull(),
    publisher: text("publisher"),
    source: text("source"),
    sort: integer("sort").notNull().default(0),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [index("curriculum_editions_lookup_idx").on(t.stage, t.subjectCode, t.sort)]
);

export const curriculumVolumes = sqliteTable(
  "curriculum_volumes",
  {
    id: text("id").primaryKey(),
    editionId: text("edition_id").notNull(),
    grade: integer("grade").notNull(),
    volume: text("volume", { enum: ["上册", "下册", "全一册"] }).notNull(),
    title: text("title").notNull(),
    sort: integer("sort").notNull().default(0)
  },
  (t) => [index("curriculum_volumes_edition_idx").on(t.editionId, t.grade, t.sort)]
);

export const curriculumNodes = sqliteTable(
  "curriculum_nodes",
  {
    id: text("id").primaryKey(),
    volumeId: text("volume_id").notNull(),
    parentId: text("parent_id"),
    kind: text("kind", { enum: ["unit", "lesson", "section"] }).notNull(),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0)
  },
  (t) => [index("curriculum_nodes_volume_idx").on(t.volumeId, t.parentId, t.sort)]
);

export const notebooks = sqliteTable(
  "notebooks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    title: text("title").notNull(),
    subjectId: integer("subject_id").notNull(),
    stage: text("stage", { enum: ["primary", "junior", "senior", "other"] }).notNull().default("other"),
    grade: integer("grade"),
    editionId: text("edition_id"),
    color: text("color").notNull().default("#2f6fed"),
    intro: text("intro"),
    sort: integer("sort").notNull().default(0),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now)
  },
  (t) => [index("notebooks_user_idx").on(t.userId, t.sort, t.createdAt)]
);

export const notebookChapters = sqliteTable(
  "notebook_chapters",
  {
    id: text("id").primaryKey(),
    notebookId: text("notebook_id").notNull(),
    parentId: text("parent_id"),
    curriculumNodeId: text("curriculum_node_id"),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [index("notebook_chapters_notebook_idx").on(t.notebookId, t.parentId, t.sort)]
);


export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    dimension: text("dimension", {
      enum: ["grade", "unit", "type", "error_reason", "difficulty", "source"]
    }).notNull(),
    name: text("name").notNull(),
    parentId: text("parent_id"),
    color: text("color"),
    sort: integer("sort").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [index("tags_user_dim_idx").on(t.userId, t.dimension, t.active)]
);

export const questions = sqliteTable(
  "questions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    subjectId: integer("subject_id").notNull(),
    notebookId: text("notebook_id"),
    chapterId: text("chapter_id"),
    stemMd: text("stem_md").notNull(),
    stemPlain: text("stem_plain").notNull(),
    source: text("source"),
    captureId: text("capture_id"),
    pageNo: integer("page_no"),
    pageBbox: text("page_bbox", { mode: "json" }).$type<BBox | null>(),
    thumbKey: text("thumb_key"),
    originalKey: text("original_key"),
    answerKey: text("answer_key"),
    answerText: text("answer_text"),
    questionType: text("question_type", { enum: ["choice", "fill", "subjective"] })
      .notNull()
      .default("subjective"),
    optionsJson: text("options_json", { mode: "json" }).$type<QuestionOption[] | null>(),
    blankCount: integer("blank_count").notNull().default(0),
    retellMd: text("retell_md"),
    summaryMd: text("summary_md"),
    retellAudioKey: text("retell_audio_key"),
    aiGradeJson: text("ai_grade_json", { mode: "json" }).$type<AiGrade | null>(),
    status: text("status", { enum: ["active", "archived", "deleted"] }).notNull().default("active"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now)
  },
  (t) => [
    index("questions_user_subject_idx").on(t.userId, t.subjectId, t.status, t.createdAt),
    index("questions_user_created_idx").on(t.userId, t.createdAt)
  ]
);

export const questionAssets = sqliteTable(
  "question_assets",
  {
    id: text("id").primaryKey(),
    questionId: text("question_id").notNull(),
    kind: text("kind", { enum: ["figure", "table", "page", "thumb"] }).notNull(),
    ossKey: text("oss_key").notNull(),
    width: integer("width"),
    height: integer("height"),
    bbox: text("bbox", { mode: "json" }).$type<BBox | null>(),
    sort: integer("sort").notNull().default(0)
  },
  (t) => [index("assets_question_idx").on(t.questionId, t.sort)]
);

export const questionTags = sqliteTable(
  "question_tags",
  {
    questionId: text("question_id").notNull(),
    tagId: text("tag_id").notNull()
  },
  (t) => [primaryKey({ columns: [t.questionId, t.tagId] }), index("question_tags_tag_idx").on(t.tagId, t.questionId)]
);

export const attempts = sqliteTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    targetType: text("target_type", { enum: ["question", "variant"] }).notNull(),
    targetId: text("target_id").notNull(),
    result: text("result", { enum: ["correct", "wrong"] }).notNull(),
    durationMs: integer("duration_ms"),
    imageKey: text("image_key"),
    mode: text("mode", { enum: ["original", "board"] }),
    note: text("note"),
    answerText: text("answer_text"),
    audioKey: text("audio_key"),
    transcript: text("transcript"),
    gradeSource: text("grade_source", { enum: ["manual", "auto", "ai"] })
      .notNull()
      .default("manual"),
    aiFeedback: text("ai_feedback"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [
    index("attempts_target_idx").on(t.targetType, t.targetId, t.createdAt),
    index("attempts_user_idx").on(t.userId, t.createdAt)
  ]
);

export const variants = sqliteTable(
  "variants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    questionId: text("question_id").notNull(),
    stemMd: text("stem_md").notNull(),
    optionsJson: text("options_json", { mode: "json" }).$type<Array<{ label: string; textMd: string }> | null>(),
    answerMd: text("answer_md").notNull(),
    explanationMd: text("explanation_md").notNull(),
    difficulty: integer("difficulty").notNull().default(3),
    knowledgePoints: text("knowledge_points", { mode: "json" }).$type<string[]>().notNull().default([]),
    status: text("status", { enum: ["draft", "saved", "deleted"] }).notNull().default("draft"),
    model: text("model"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now)
  },
  (t) => [index("variants_question_idx").on(t.questionId, t.status)]
);

export const captures = sqliteTable(
  "captures",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    subjectId: integer("subject_id").notNull(),
    notebookId: text("notebook_id"),
    chapterId: text("chapter_id"),
    pageKey: text("page_key").notNull(),
    status: text("status", { enum: ["uploaded", "processing", "review", "confirmed", "failed"] })
      .notNull()
      .default("uploaded"),
    clientKey: text("client_key"),
    provider: text("provider"),
    resultJson: text("result_json", { mode: "json" }),
    rawJsonKey: text("raw_json_key"),
    error: text("error"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now)
  },
  (t) => [
    index("captures_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("captures_user_client_idx").on(t.userId, t.clientKey)
  ]
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    payloadJson: text("payload_json", { mode: "json" }).notNull(),
    status: text("status", { enum: ["pending", "running", "done", "failed"] }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    runAfter: integer("run_after").notNull().default(0),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now)
  },
  (t) => [index("jobs_status_run_idx").on(t.status, t.runAfter)]
);

export const aiUsage = sqliteTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costCents: integer("cost_cents").notNull().default(0),
    createdAt: integer("created_at").notNull().$defaultFn(now)
  },
  (t) => [index("ai_usage_user_idx").on(t.userId, t.type, t.createdAt)]
);

export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull().$defaultFn(now)
});
