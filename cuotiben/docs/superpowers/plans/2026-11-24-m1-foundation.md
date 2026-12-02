# 错题本 M1 · 基础骨架 Implementation Plan

> **执行状态（2026-11-26）：Task 1–8 全部完成。** `npm run typecheck` ✓ / `npm test` 23 条 ✓ / `npm run build` ✓ / `npm run test:e2e` 1 条 ✓。README 已补；vitest 已排除 `e2e/`。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个能登录、手动建错题、打标签、手写订正、看基础统计的 Pad 优先 PWA 骨架。

**Architecture:** 单仓库单包：Vue 3 前端 + Fastify/SQLite 后端。OCR、AI、存储都走 Provider 接口，M1 只实现本地存储和 Mock Provider，M2/M3 再接真实服务。所有 API 前缀 `/api`，响应统一 `{ok,data}` / `{ok,error}`。

**Tech Stack:** Vue 3 + Vite + TypeScript + Pinia + Vue Router；Fastify + Drizzle ORM + SQLite（better-sqlite3）；Vitest + Playwright；PWA 用 vite-plugin-pwa。

## Global Constraints

- 所有时间字段用 Unix 毫秒整数；成本用整数分。
- 所有业务查询必须带 `user_id`；越权统一返回 404。
- 中文文案、中文注释；代码注释只在必要处写。
- 不自动提交 git；每个任务结束只跑测试和类型检查。
- M1 不接真实 OCR、AI、OSS；Provider 用 Mock/本地实现，接口与真实实现保持一致。
- Node.js >= 22；包管理器 npm。

---

## 文件地图

```
cuotiben/
├── package.json / tsconfig.json / vite.config.ts / index.html
├── .env.example / .gitignore / README.md
├── shared/
│   ├── types.ts                 # 前后端共用 DTO
│   └── schemas.ts               # zod 请求校验
├── server/
│   ├── index.ts                 # 启动
│   ├── app.ts                   # buildApp（测试可注入依赖）
│   ├── config.ts                # 环境变量
│   ├── db/
│   │   ├── schema.ts            # Drizzle 表定义
│   │   ├── client.ts            # SQLite 连接
│   │   ├── migrate.ts           # 迁移
│   │   └── seed.ts              # 科目/预置标签/开发邀请码
│   ├── auth/session.ts          # 会话与 requireAuth
│   ├── routes/                  # auth/tags/questions/attempts/stats/uploads
│   ├── services/                # 业务逻辑，路由只做校验和编排
│   ├── providers/               # storage/ocr/ai 接口与实现
│   └── test/                    # Vitest + app.inject
├── src/                         # Vue 前端
│   ├── main.ts / App.vue / router.ts / api.ts
│   ├── stores/                  # auth/questions
│   ├── pages/                   # Login/List/New/Detail/Stats/Settings
│   ├── components/              # HandwritingCanvas/MarkdownView/TagPicker 等
│   ├── composables/             # useHandwriting
│   ├── lib/                     # strokes/idb
│   └── styles/main.css
├── e2e/                         # Playwright
└── data/                        # SQLite 与本地图片，gitignore
```

---

### Task 1: 项目脚手架与共享契约

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, `index.html`, `.env.example`, `.gitignore`
- Create: `shared/types.ts`, `shared/schemas.ts`
- Test: `shared/schemas.test.ts`

**Interfaces:**
- Produces: `User`, `Subject`, `Tag`, `Question`, `Attempt`, `Stats`, `PageExtraction`, `Variant` 类型；`loginSchema`、`questionCreateSchema`、`attemptCreateSchema`、`tagCreateSchema`。

- [x] **Step 1: 写 package.json 与配置**

```json
{
  "name": "cuotiben",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "concurrently -k \"npm:dev:server\" \"npm:dev:web\"",
    "dev:server": "tsx watch server/index.ts",
    "dev:web": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "typecheck": "tsc -p tsconfig.server.json --noEmit && vue-tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "tsx server/db/migrate.ts",
    "seed": "tsx server/db/seed.ts"
  }
}
```

依赖安装命令：

```bash
npm install fastify @fastify/cookie @fastify/static better-sqlite3 drizzle-orm zod sharp openai ali-oss vue vue-router pinia markdown-it katex dompurify perfect-freehand idb-keyval
npm install -D typescript tsx vite @vitejs/plugin-vue vue-tsc vitest @vue/test-utils jsdom @playwright/test drizzle-kit vite-plugin-pwa concurrently @types/node @types/better-sqlite3 @types/markdown-it
```

- [x] **Step 2: 写 tsconfig 与 Vite 配置**

`tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "jsx": "preserve",
    "resolveJsonModule": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["vite/client"],
    "baseUrl": ".",
    "paths": { "@/*": ["src/*"], "@shared/*": ["shared/*"] }
  },
  "include": ["src/**/*.ts", "src/**/*.vue", "shared/**/*.ts", "e2e/**/*.ts"]
}
```

`tsconfig.server.json`：

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["server/**/*.ts", "shared/**/*.ts"]
}
```

`vite.config.ts`：

```ts
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "错题本",
        short_name: "错题本",
        display: "standalone",
        background_color: "#f6f7fb",
        theme_color: "#2f6fed",
        icons: []
      }
    })
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@shared": fileURLToPath(new URL("./shared", import.meta.url))
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8787",
      "/files": "http://localhost:8787"
    }
  }
});
```

- [x] **Step 3: 写共享类型**

`shared/types.ts`：

```ts
export type SubjectCode = "chinese" | "math" | "english";
export type TagDimension = "grade" | "unit" | "type" | "error_reason" | "difficulty" | "source";
export type AttemptResult = "correct" | "wrong";
export type TargetType = "question" | "variant";
export type BBox = [number, number, number, number];

export interface User {
  id: string;
  phone: string;
  role: "student" | "parent" | "admin";
}

export interface Subject {
  id: number;
  code: SubjectCode;
  name: string;
  sort: number;
}

export interface Tag {
  id: string;
  userId: string | null;
  dimension: TagDimension;
  name: string;
  parentId: string | null;
  color: string | null;
  sort: number;
  active: boolean;
}

export interface QuestionAsset {
  id: string;
  questionId: string;
  kind: "figure" | "table" | "page" | "thumb";
  ossKey: string;
  width: number | null;
  height: number | null;
  bbox: BBox | null;
  sort: number;
}

export interface Attempt {
  id: string;
  userId: string;
  targetType: TargetType;
  targetId: string;
  result: AttemptResult;
  durationMs: number | null;
  imageKey: string | null;
  note: string | null;
  createdAt: number;
}

export type Mastery = "new" | "learning" | "mastered";

export interface Question {
  id: string;
  userId: string;
  subjectId: number;
  stemMd: string;
  stemPlain: string;
  source: string | null;
  captureId: string | null;
  pageNo: number | null;
  pageBbox: BBox | null;
  thumbKey: string | null;
  status: "active" | "archived" | "deleted";
  createdAt: number;
  updatedAt: number;
  tags: Tag[];
  assets: QuestionAsset[];
  attemptCount: number;
  wrongCount: number;
  lastAttempt: Attempt | null;
  mastery: Mastery;
}

export interface Variant {
  id: string;
  userId: string;
  questionId: string;
  stemMd: string;
  options: Array<{ label: string; textMd: string }> | null;
  answerMd: string;
  explanationMd: string;
  difficulty: number;
  knowledgePoints: string[];
  status: "draft" | "saved" | "deleted";
  model: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Stats {
  totalQuestions: number;
  totalAttempts: number;
  correctRate: number;
  bySubject: Array<{ subjectId: number; name: string; questions: number; attempts: number; correctRate: number }>;
  byTag: Array<{ tagId: string; name: string; questions: number; correctRate: number }>;
  trend: Array<{ date: string; questions: number; attempts: number }>;
}

export interface PageExtraction {
  questions: Array<{
    no?: string;
    bbox: BBox;
    stemMd: string;
    options?: Array<{ label: string; textMd: string }>;
    subquestions?: Array<{ no: string; stemMd: string; bbox?: BBox }>;
    figures?: Array<{ bbox: BBox; kind: "figure" | "table" }>;
    confidence: number;
  }>;
  provider: string;
  raw: unknown;
}

export interface ApiOk<T> { ok: true; data: T }
export interface ApiErr { ok: false; error: { code: string; message: string } }
export type ApiResult<T> = ApiOk<T> | ApiErr;
```

- [x] **Step 4: 写 zod 校验**

`shared/schemas.ts`：

```ts
import { z } from "zod";

export const phoneSchema = z.string().regex(/^1[3-9]\d{9}$/, "请输入 11 位手机号");

export const loginSchema = z.object({
  phone: phoneSchema,
  inviteCode: z.string().min(1, "请输入邀请码").max(64)
});

export const tagCreateSchema = z.object({
  dimension: z.enum(["grade", "unit", "type", "error_reason", "difficulty", "source"]),
  name: z.string().min(1).max(40),
  parentId: z.string().uuid().nullish(),
  color: z.string().max(20).nullish()
});

export const tagUpdateSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  parentId: z.string().uuid().nullish(),
  color: z.string().max(20).nullish(),
  active: z.boolean().optional(),
  sort: z.number().int().optional()
});

export const questionCreateSchema = z.object({
  subjectId: z.number().int().positive(),
  stemMd: z.string().min(1).max(20000),
  source: z.string().max(120).nullish(),
  tagIds: z.array(z.string().uuid()).max(30).default([])
});

export const questionUpdateSchema = questionCreateSchema.partial();

export const attemptCreateSchema = z.object({
  targetType: z.enum(["question", "variant"]),
  targetId: z.string().uuid(),
  result: z.enum(["correct", "wrong"]),
  durationMs: z.number().int().min(0).max(24 * 3600 * 1000).nullish(),
  imageKey: z.string().max(500).nullish(),
  note: z.string().max(2000).nullish(),
  idempotencyKey: z.string().min(8).max(80)
});

export const presignSchema = z.object({
  purpose: z.enum(["capture", "attempt", "asset"]),
  contentType: z.string().regex(/^image\/(png|jpeg|webp)$/),
  size: z.number().int().positive().max(10 * 1024 * 1024)
});
```

- [x] **Step 5: 写一个最小测试并跑通**

`shared/schemas.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { loginSchema, questionCreateSchema } from "./schemas";

describe("shared schemas", () => {
  it("接受合法手机号", () => {
    expect(loginSchema.parse({ phone: "13800138000", inviteCode: "FAMILY" }).phone).toBe("13800138000");
  });

  it("拒绝非法手机号", () => {
    expect(() => loginSchema.parse({ phone: "123", inviteCode: "FAMILY" })).toThrow();
  });

  it("题目默认空标签", () => {
    const v = questionCreateSchema.parse({ subjectId: 1, stemMd: "1+1=?" });
    expect(v.tagIds).toEqual([]);
  });
});
```

Run: `npm test -- shared/schemas.test.ts`
Expected: 3 passed.

- [x] **Step 6: 写 .env.example 与 .gitignore**

`.env.example`：

```bash
PORT=8787
HOST=0.0.0.0
DATABASE_PATH=./data/cuotiben.db
UPLOAD_DIR=./data/uploads
SESSION_SECRET=dev-secret-change-me
DEV_INVITE_CODE=FAMILY
STORAGE_DRIVER=local
OCR_PROVIDER=mock
AI_PROVIDER=mock
PUBLIC_BASE_URL=http://localhost:5173
```

`.gitignore`：

```
node_modules/
dist/
data/
.env
.DS_Store
playwright-report/
test-results/
```

---

### Task 2: 数据库、迁移与种子

**Files:**
- Create: `server/db/schema.ts`, `server/db/client.ts`, `server/db/migrate.ts`, `server/db/seed.ts`, `drizzle.config.ts`
- Test: `server/test/db.test.ts`, `server/test/helpers.ts`

**Interfaces:**
- Produces: `openDb(path)`, `migrate(db)`, `seed(db)`；所有表对象从 `server/db/schema.ts` 导出。

- [x] **Step 1: 写 Drizzle 表定义**

`server/db/schema.ts`（完整字段）：

```ts
import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";
import type { BBox } from "../../shared/types";

const now = () => Date.now();

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  phone: text("phone").notNull().unique(),
  role: text("role", { enum: ["student", "parent", "admin"] }).notNull().default("student"),
  status: text("status", { enum: ["active", "disabled"] }).notNull().default("active"),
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

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull().$defaultFn(now)
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const subjects = sqliteTable("subjects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code", { enum: ["chinese", "math", "english"] }).notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0)
});

export const tags = sqliteTable("tags", {
  id: text("id").primaryKey(),
  userId: text("user_id"),
  dimension: text("dimension", { enum: ["grade", "unit", "type", "error_reason", "difficulty", "source"] }).notNull(),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  color: text("color"),
  sort: integer("sort").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull().$defaultFn(now)
}, (t) => [index("tags_user_dim_idx").on(t.userId, t.dimension, t.active)]);

export const questions = sqliteTable("questions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  subjectId: integer("subject_id").notNull(),
  stemMd: text("stem_md").notNull(),
  stemPlain: text("stem_plain").notNull(),
  source: text("source"),
  captureId: text("capture_id"),
  pageNo: integer("page_no"),
  pageBbox: text("page_bbox", { mode: "json" }).$type<BBox | null>(),
  thumbKey: text("thumb_key"),
  status: text("status", { enum: ["active", "archived", "deleted"] }).notNull().default("active"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now)
}, (t) => [
  index("questions_user_subject_idx").on(t.userId, t.subjectId, t.status, t.createdAt),
  index("questions_user_created_idx").on(t.userId, t.createdAt)
]);

export const questionAssets = sqliteTable("question_assets", {
  id: text("id").primaryKey(),
  questionId: text("question_id").notNull(),
  kind: text("kind", { enum: ["figure", "table", "page", "thumb"] }).notNull(),
  ossKey: text("oss_key").notNull(),
  width: integer("width"),
  height: integer("height"),
  bbox: text("bbox", { mode: "json" }).$type<BBox | null>(),
  sort: integer("sort").notNull().default(0)
}, (t) => [index("assets_question_idx").on(t.questionId, t.sort)]);

export const questionTags = sqliteTable("question_tags", {
  questionId: text("question_id").notNull(),
  tagId: text("tag_id").notNull()
}, (t) => [primaryKey({ columns: [t.questionId, t.tagId] }), index("question_tags_tag_idx").on(t.tagId, t.questionId)]);

export const attempts = sqliteTable("attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  targetType: text("target_type", { enum: ["question", "variant"] }).notNull(),
  targetId: text("target_id").notNull(),
  result: text("result", { enum: ["correct", "wrong"] }).notNull(),
  durationMs: integer("duration_ms"),
  imageKey: text("image_key"),
  note: text("note"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: integer("created_at").notNull().$defaultFn(now)
}, (t) => [
  index("attempts_target_idx").on(t.targetType, t.targetId, t.createdAt),
  index("attempts_user_idx").on(t.userId, t.createdAt)
]);

export const variants = sqliteTable("variants", {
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
}, (t) => [index("variants_question_idx").on(t.questionId, t.status)]);

export const captures = sqliteTable("captures", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  subjectId: integer("subject_id").notNull(),
  pageKey: text("page_key").notNull(),
  status: text("status", { enum: ["uploaded", "processing", "review", "confirmed", "failed"] }).notNull().default("uploaded"),
  provider: text("provider"),
  resultJson: text("result_json", { mode: "json" }),
  rawJsonKey: text("raw_json_key"),
  error: text("error"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now)
}, (t) => [index("captures_user_idx").on(t.userId, t.createdAt)]);

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  payloadJson: text("payload_json", { mode: "json" }).notNull(),
  status: text("status", { enum: ["pending", "running", "done", "failed"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  runAfter: integer("run_after").notNull().default(0),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now)
}, (t) => [index("jobs_status_run_idx").on(t.status, t.runAfter)]);

export const aiUsage = sqliteTable("ai_usage", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  type: text("type").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costCents: integer("cost_cents").notNull().default(0),
  createdAt: integer("created_at").notNull().$defaultFn(now)
}, (t) => [index("ai_usage_user_idx").on(t.userId, t.type, t.createdAt)]);
```

- [x] **Step 2: 写连接、迁移、种子**

`server/db/client.ts`：

```ts
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

export function openDb(path: string): { db: Db; raw: Database.Database } {
  const raw = new Database(path);
  raw.pragma("journal_mode = WAL");
  raw.pragma("foreign_keys = ON");
  const db = drizzle(raw, { schema });
  return { db, raw };
}
```

`drizzle.config.ts`：

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./server/db/schema.ts",
  out: "./server/db/migrations",
  dbCredentials: { url: "./data/cuotiben.db" }
});
```

`server/db/migrate.ts`：

```ts
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import { openDb } from "./client";
import { seed } from "./seed";
import { loadConfig } from "../config";

export function runMigrations(db: ReturnType<typeof openDb>["db"]) {
  migrate(db, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  const config = loadConfig();
  const { db } = openDb(config.databasePath);
  runMigrations(db);
  seed(db, config.devInviteCode);
  console.log("migrated + seeded");
}
```

`server/db/seed.ts`：

```ts
import { eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { invites, subjects, tags } from "./schema";

const PRESET_TAGS: Array<[string, string, string[]]> = [
  ["grade", "年级", ["小学一年级", "小学二年级", "小学三年级", "小学四年级", "小学五年级", "小学六年级", "初一", "初二", "初三"]],
  ["type", "题型", ["选择题", "填空题", "阅读理解", "计算题", "作文", "完形填空"]],
  ["error_reason", "错因", ["粗心", "概念不清", "计算错误", "审题错误", "不会做"]],
  ["difficulty", "难度", ["易", "中", "难"]],
  ["source", "来源", ["教材", "试卷", "作业"]]
];

export function seed(db: Db, devInviteCode = "FAMILY") {
  const now = Date.now();
  const subjectRows = [
    { code: "chinese" as const, name: "语文", sort: 1 },
    { code: "math" as const, name: "数学", sort: 2 },
    { code: "english" as const, name: "英语", sort: 3 }
  ];
  for (const s of subjectRows) {
    db.insert(subjects).values(s).onConflictDoNothing().run();
  }
  for (const [dimension, prefix, names] of PRESET_TAGS) {
    names.forEach((name, i) => {
      db.insert(tags).values({
        id: `preset:${dimension}:${i + 1}`,
        userId: null,
        dimension: dimension as any,
        name: `${prefix}·${name}`,
        sort: i
      }).onConflictDoNothing().run();
    });
  }
  const existing = db.select().from(invites).where(eq(invites.code, devInviteCode)).get();
  if (!existing) {
    db.insert(invites).values({ code: devInviteCode, note: "开发用家庭码", createdAt: now }).run();
  }
}
```

- [x] **Step 3: 生成迁移并写测试**

Run: `npm run db:generate`
Expected: `server/db/migrations/0000_*.sql` 生成。

`server/test/helpers.ts`：

```ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../db/client";
import { runMigrations } from "../db/migrate";
import { seed } from "../db/seed";

export function createTestDb() {
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-test-"));
  const { db, raw } = openDb(join(dir, "test.db"));
  runMigrations(db);
  seed(db, "FAMILY");
  return { db, raw, cleanup: () => { raw.close(); rmSync(dir, { recursive: true, force: true }); } };
}
```

`server/test/db.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { createTestDb } from "./helpers";
import { subjects, tags, invites } from "../db/schema";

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
```

Run: `npm test -- server/test/db.test.ts`
Expected: 2 passed.

---

### Task 3: 认证与会话

**Files:**
- Create: `server/config.ts`, `server/auth/session.ts`, `server/routes/auth.ts`, `server/app.ts`, `server/index.ts`
- Test: `server/test/auth.test.ts`

**Interfaces:**
- Produces: `buildApp(deps)`、`requireAuth`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/me`。
- Cookie 名：`cb_session`。

- [x] **Step 1: 写 config**

```ts
import "dotenv/config";

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  uploadDir: string;
  sessionSecret: string;
  devInviteCode: string;
  storageDriver: "local" | "oss";
  ocrProvider: "mock" | "qwen";
  aiProvider: "mock" | "qwen";
  publicBaseUrl: string;
}

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT ?? 8787),
    host: process.env.HOST ?? "0.0.0.0",
    databasePath: process.env.DATABASE_PATH ?? "./data/cuotiben.db",
    uploadDir: process.env.UPLOAD_DIR ?? "./data/uploads",
    sessionSecret: process.env.SESSION_SECRET ?? "dev-secret-change-me",
    devInviteCode: process.env.DEV_INVITE_CODE ?? "FAMILY",
    storageDriver: (process.env.STORAGE_DRIVER as AppConfig["storageDriver"]) ?? "local",
    ocrProvider: (process.env.OCR_PROVIDER as AppConfig["ocrProvider"]) ?? "mock",
    aiProvider: (process.env.AI_PROVIDER as AppConfig["aiProvider"]) ?? "mock",
    publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:5173"
  };
}
```

- [x] **Step 2: 写会话与 requireAuth**

`server/auth/session.ts`：

```ts
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import type { User } from "../../shared/types";

export const COOKIE = "cb_session";
const TTL = 30 * 24 * 3600 * 1000;

export async function createSession(db: Db, userId: string) {
  const id = randomUUID();
  const now = Date.now();
  db.insert(sessions).values({ id, userId, expiresAt: now + TTL, createdAt: now }).run();
  return id;
}

export async function destroySession(db: Db, id: string) {
  db.delete(sessions).where(eq(sessions.id, id)).run();
}

export async function resolveUser(db: Db, sessionId: string | undefined): Promise<User | null> {
  if (!sessionId) return null;
  const row = db.select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, Date.now())))
    .get();
  if (!row || row.user.status !== "active") return null;
  return { id: row.user.id, phone: row.user.phone, role: row.user.role };
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const raw = req.cookies[COOKIE];
  const unsigned = raw ? req.unsignCookie(raw) : null;
  const user = unsigned?.valid ? await resolveUser((req.server as any).db, unsigned.value) : null;
  if (!user) return reply.code(401).send({ ok: false, error: { code: "UNAUTHORIZED", message: "请先登录" } });
  (req as any).user = user;
}

export function setSessionCookie(app: FastifyInstance, reply: FastifyReply, id: string) {
  reply.setCookie(COOKIE, id, {
    signed: true,
    httpOnly: true,
    sameSite: "lax",
    secure: app.config.isProd,
    path: "/",
    maxAge: TTL / 1000
  });
}
```

- [x] **Step 3: 写认证路由**

`server/routes/auth.ts`：

```ts
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { loginSchema } from "../../shared/schemas";
import { invites, users } from "../db/schema";
import { COOKIE, createSession, destroySession, requireAuth, setSessionCookie } from "../auth/session";

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/login", async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: { code: "BAD_REQUEST", message: parsed.error.issues[0].message } });
    }
    const { phone, inviteCode } = parsed.data;
    const now = Date.now();
    const invite = app.db.select().from(invites).where(eq(invites.code, inviteCode)).get();
    if (!invite) return reply.code(403).send({ ok: false, error: { code: "INVITE_INVALID", message: "邀请码无效" } });
    if (invite.expiresAt && invite.expiresAt < now) return reply.code(403).send({ ok: false, error: { code: "INVITE_EXPIRED", message: "邀请码已过期" } });
    if (invite.maxUses != null && invite.usedCount >= invite.maxUses) return reply.code(403).send({ ok: false, error: { code: "INVITE_USED", message: "邀请码已用完" } });

    let user = app.db.select().from(users).where(eq(users.phone, phone)).get();
    if (!user) {
      user = { id: randomUUID(), phone, role: "student", status: "active", createdAt: now, updatedAt: now };
      app.db.insert(users).values(user).run();
    }
    if (user.status !== "active") return reply.code(403).send({ ok: false, error: { code: "USER_DISABLED", message: "账号已停用" } });

    app.db.update(invites).set({ usedCount: invite.usedCount + 1, lastUsedAt: now }).where(eq(invites.code, inviteCode)).run();
    const sid = await createSession(app.db, user.id);
    setSessionCookie(app, reply, sid);
    return { ok: true, data: { id: user.id, phone: user.phone, role: user.role } };
  });

  app.post("/api/auth/logout", { preHandler: requireAuth }, async (req, reply) => {
    const raw = req.cookies[COOKIE];
    const unsigned = raw ? req.unsignCookie(raw) : null;
    if (unsigned?.valid) await destroySession(app.db, unsigned.value);
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true, data: { ok: true } };
  });

  app.get("/api/me", { preHandler: requireAuth }, async (req) => ({ ok: true, data: (req as any).user }));
}
```

- [x] **Step 4: 写 app 与启动**

`server/app.ts`：

```ts
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import { resolve } from "node:path";
import type { Db } from "./db/client";
import type { AppConfig } from "./config";
import type { StorageProvider } from "./providers/storage";
import { authRoutes } from "./routes/auth";

export interface AppDeps {
  db: Db;
  config: AppConfig;
  storage: StorageProvider;
  isProd?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  app.decorate("db", deps.db);
  app.decorate("config", { ...deps.config, isProd: deps.isProd ?? false });
  app.decorate("storage", deps.storage);
  await app.register(cookie, { secret: deps.config.sessionSecret });
  await app.register(fastifyStatic, { root: resolve(deps.config.uploadDir), prefix: "/files/" });
  app.addContentTypeParser(/^image\//, { parseAs: "buffer" }, (_req, body, done) => done(null, body));
  await app.register(authRoutes);
  app.get("/healthz", async () => ({ ok: true, data: { status: "ok" } }));
  return app;
}
```

`server/index.ts`：

```ts
import { mkdirSync } from "node:fs";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { openDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { seed } from "./db/seed";
import { LocalStorageProvider } from "./providers/local-storage";
import { MockOcrProvider } from "./providers/mock-ocr";
import { MockAiProvider } from "./providers/mock-ai";

const config = loadConfig();
mkdirSync("./data", { recursive: true });
mkdirSync(config.uploadDir, { recursive: true });
const { db } = openDb(config.databasePath);
runMigrations(db);
seed(db, config.devInviteCode);

const storage = new LocalStorageProvider(config.uploadDir);
const app = await buildApp({ db, config, storage });
await app.listen({ port: config.port, host: config.host });
console.log(`API http://localhost:${config.port}`);
```

- [x] **Step 5: 写认证测试**

`server/test/auth.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { buildApp } from "../app";
import { createTestDb } from "./helpers";
import { loadConfig } from "../config";
import { LocalStorageProvider } from "../providers/local-storage";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function makeApp() {
  const { db, cleanup } = createTestDb();
  const dir = mkdtempSync(join(tmpdir(), "cuotiben-up-"));
  const app = await buildApp({ db, config: { ...loadConfig(), uploadDir: dir }, storage: new LocalStorageProvider(dir) });
  return { app, cleanup };
}

describe("auth", () => {
  it("邀请码登录成功并拿到 me", async () => {
    const { app, cleanup } = await makeApp();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { phone: "13800138000", inviteCode: "FAMILY" } });
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies[0];
    const me = await app.inject({ method: "GET", url: "/api/me", cookies: { cb_session: cookie.value } });
    expect(me.statusCode).toBe(200);
    expect(me.json().data.phone).toBe("13800138000");
    cleanup();
  });

  it("错误邀请码被拒绝", async () => {
    const { app, cleanup } = await makeApp();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { phone: "13800138000", inviteCode: "NOPE" } });
    expect(res.statusCode).toBe(403);
    cleanup();
  });

  it("未登录访问 me 返回 401", async () => {
    const { app, cleanup } = await makeApp();
    const res = await app.inject({ method: "GET", url: "/api/me" });
    expect(res.statusCode).toBe(401);
    cleanup();
  });
});
```

Run: `npm test -- server/test/auth.test.ts`
Expected: 3 passed.

---

### Task 4: 标签与题目 API

**Files:**
- Create: `server/services/tags.ts`, `server/services/questions.ts`, `server/routes/tags.ts`, `server/routes/questions.ts`
- Modify: `server/app.ts`
- Test: `server/test/tags.test.ts`, `server/test/questions.test.ts`

**Interfaces:**
- `GET/POST/PATCH/DELETE /api/tags`
- `GET/POST /api/questions`、`GET/PATCH/DELETE /api/questions/:id`
- 所有响应 `{ok,data}`；列表返回 `Question[]`。

- [x] **Step 1: 写标签服务与路由**

要点：

```ts
// server/services/tags.ts
export function listTags(db: Db, userId: string, dimension?: TagDimension) {
  return db.select().from(tags).where(and(
    or(isNull(tags.userId), eq(tags.userId, userId)),
    eq(tags.active, true),
    dimension ? eq(tags.dimension, dimension) : undefined
  )).orderBy(tags.dimension, tags.sort).all();
}

export function createTag(db: Db, userId: string, input: z.infer<typeof tagCreateSchema>) {
  const id = randomUUID();
  db.insert(tags).values({ id, userId, dimension: input.dimension, name: input.name, parentId: input.parentId ?? null, color: input.color ?? null }).run();
  return db.select().from(tags).where(eq(tags.id, id)).get()!;
}
```

路由用 `requireAuth`，PATCH/DELETE 只允许 `userId === req.user.id`。

- [x] **Step 2: 写题目服务**

要点：

```ts
export function createQuestion(db: Db, userId: string, input: z.infer<typeof questionCreateSchema>) {
  const id = randomUUID();
  const now = Date.now();
  const stemPlain = stripMarkdown(input.stemMd);
  db.transaction((tx) => {
    tx.insert(questions).values({ id, userId, subjectId: input.subjectId, stemMd: input.stemMd, stemPlain, source: input.source ?? null, createdAt: now, updatedAt: now }).run();
    for (const tagId of input.tagIds) tx.insert(questionTags).values({ questionId: id, tagId }).onConflictDoNothing().run();
  });
  return getQuestion(db, userId, id)!;
}
```

`getQuestion` 查题目 + 标签 + assets + attempts，计算 `attemptCount`、`wrongCount`、`lastAttempt`、`mastery`：

```ts
function masteryOf(attempts: Attempt[]): Mastery {
  if (attempts.length === 0) return "new";
  const recent = attempts.slice(0, 2);
  if (recent.length === 2 && recent.every((a) => a.result === "correct")) return "mastered";
  return "learning";
}
```

`listQuestions` 支持 `subjectId`、`tagIds`、`q`、`status`、`sort`；M1 允许先查再在内存排序（自用数据量小）。

- [x] **Step 3: 写测试**

覆盖：
- 登录后创建自定义标签，列表包含预置 + 自定义。
- 创建题目并绑定标签，详情返回标签。
- 另一个用户看不到该题目（用第二个手机号登录）。
- 更新题干、软删除。

Run: `npm test -- server/test/tags.test.ts server/test/questions.test.ts`
Expected: 全部通过。

---

### Task 5: 订正、统计与上传

**Files:**
- Create: `server/services/attempts.ts`, `server/services/stats.ts`, `server/routes/attempts.ts`, `server/routes/stats.ts`, `server/routes/uploads.ts`, `server/providers/storage.ts`, `server/providers/local-storage.ts`, `server/providers/oss-storage.ts`
- Modify: `server/app.ts`
- Test: `server/test/attempts.test.ts`, `server/test/stats.test.ts`, `server/test/uploads.test.ts`

**Interfaces:**
- `POST/GET/DELETE /api/attempts`
- `GET /api/stats`
- `POST /api/uploads/presign`、`PUT /api/uploads/local/*`、`GET /api/uploads/sign?key=`
- `StorageProvider` 接口。

- [x] **Step 1: 写 StorageProvider**

```ts
export interface PresignResult {
  key: string;
  url: string;
  method: "PUT";
  headers?: Record<string, string>;
  expiresAt: number;
}

export interface StorageProvider {
  presignPut(input: { userId: string; purpose: string; contentType: string; size: number }): Promise<PresignResult>;
  signedGetUrl(key: string, expiresSeconds?: number): Promise<string>;
  putObject(key: string, data: Buffer, contentType: string): Promise<void>;
  deleteObject(key: string): Promise<void>;
}
```

`LocalStorageProvider` 生成 `u/{userId}/{purpose}/{uuid}.webp`，presign 返回 `/api/uploads/local/{key}`；`putObject` 写 `uploadDir/key`；`signedGetUrl` 返回 `/files/{key}`。

`OssStorageProvider` 用 `ali-oss`，M1 只写实现不接真实环境；单测只测 Local。

- [x] **Step 2: 写订正与统计**

要点：
- 创建订正前校验 target 属于当前用户。
- `idempotencyKey` 冲突时返回已有记录。
- 统计 SQL：
  - 总题数、总订正数、正确率。
  - 按科目：join subjects。
  - 按标签：join question_tags/tags。
  - 趋势：最近 30 天，按 `date(created_at/1000,'unixepoch','localtime')` 分组。

- [x] **Step 3: 写上传路由**

- `POST /api/uploads/presign` 校验 zod，调用 storage。
- `PUT /api/uploads/local/*` 校验 key 以 `u/{userId}/` 开头，写入。
- `GET /api/uploads/sign?key=` 校验前缀，返回签名 URL。

- [x] **Step 4: 写测试**

覆盖：
- 创建题目 → 创建两次订正（一正一错）→ 统计正确率 50%。
- 同一 idempotencyKey 重复提交只生成一条。
- 用户 B 不能给用户 A 的题创建订正。
- 本地 presign → PUT → GET 能取回文件。

Run: `npm test -- server/test/attempts.test.ts server/test/stats.test.ts server/test/uploads.test.ts`
Expected: 全部通过。

---

### Task 6: 前端壳、登录与错题列表

**Files:**
- Create: `index.html`, `src/main.ts`, `src/App.vue`, `src/router.ts`, `src/api.ts`, `src/stores/auth.ts`, `src/pages/LoginPage.vue`, `src/pages/QuestionListPage.vue`, `src/pages/QuestionNewPage.vue`, `src/components/TagPicker.vue`, `src/styles/main.css`
- Test: `src/stores/auth.test.ts`（可选，若时间紧用 E2E 覆盖）

**Interfaces:**
- 前端 API 客户端 `api.get/post/patch/del`，自动带 `credentials: "include"`，失败抛 `ApiError`。
- 路由：`/login`、`/`、`/questions/new`、`/questions/:id`、`/stats`、`/settings`。

- [x] **Step 1: 写 API 客户端与 auth store**

```ts
// src/api.ts
export class ApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json();
  if (!json.ok) throw new ApiError(json.error.code, json.error.message);
  return json.data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  del: <T>(path: string) => request<T>("DELETE", path)
};
```

- [x] **Step 2: 写路由守卫与登录页**

- `router.beforeEach`：`/login` 之外先 `auth.fetchMe()`；失败跳 `/login?next=...`。
- 登录页：手机号、邀请码、提交后跳回 `next`。

- [x] **Step 3: 写错题列表与新建页**

- 列表：科目 Tab、搜索框、标签筛选、卡片；卡片显示题干首行、标签、错误次数、最近结果。
- 新建：科目、题干 Markdown、来源、标签多选；提交后跳详情。

- [x] **Step 4: 写样式**

- CSS 变量：亮/暗两套；Pad 横屏最大宽度 1200px；按钮最小 44px。
- 不引入 UI 库，保持轻量。

- [x] **Step 5: 构建检查**

Run: `npm run build`
Expected: 构建成功，无类型错误。

---

### Task 7: 手写画布、详情与统计页

**Files:**
- Create: `src/lib/strokes.ts`, `src/composables/useHandwriting.ts`, `src/components/HandwritingCanvas.vue`, `src/components/MarkdownView.vue`, `src/components/AttemptTimeline.vue`, `src/pages/QuestionDetailPage.vue`, `src/pages/StatsPage.vue`, `src/pages/SettingsPage.vue`
- Test: `src/lib/strokes.test.ts`

**Interfaces:**
- `Stroke = { points: Array<[number, number, number]>; color: string; size: number }`
- `useHandwriting(canvasRef)` 返回 `{ strokes, undo, redo, clear, toBlob, canUndo, canRedo }`。
- `HandwritingCanvas` emits `submit(blob)`，暴露 `clear()`。

- [x] **Step 1: 写笔迹纯函数与测试**

`src/lib/strokes.ts`：`serializeStrokes`、`deserializeStrokes`、`pushStroke`、`undo`、`redo`。

`src/lib/strokes.test.ts`：撤销后重做恢复同一条笔迹；序列化往返一致。

Run: `npm test -- src/lib/strokes.test.ts`
Expected: 通过。

- [x] **Step 2: 写 composable**

- Pointer 事件：`pen` 和 `mouse` 绘制；`touch` 默认不绘制（滚动/缩放），`allowFinger` 打开后绘制。
- `pointerdown` 开始新笔画；`pointermove` 追加点（用 `getCoalescedEvents`）；`pointerup` 结束。
- `requestAnimationFrame` 重绘；用 perfect-freehand `getStroke` 生成轮廓。
- `toBlob()` 离屏 2x 渲染，返回 `Promise<Blob>`。

- [x] **Step 3: 写画布组件**

- 工具栏：笔/橡皮/撤销/重做/清空/背景/全屏。
- 橡皮：简化成「删除命中的整条笔画」（M1 不做像素级橡皮）。
- 画布 `touch-action: none`，按 dpr 缩放。

- [x] **Step 4: 写详情页**

- 题目 Markdown + 标签。
- 手写画布；点「正确/错误」→ 上传图片（本地 presign + PUT）→ `POST /api/attempts` → 刷新时间线。
- 历史时间线显示时间、结果、用时、缩略图。

- [x] **Step 5: 写统计与设置页**

- 统计：总数、正确率、按科目/标签、30 天趋势（CSS 条形）。
- 设置：自定义标签新增/停用；显示当前用户手机号。

- [x] **Step 6: 构建检查**

Run: `npm run build`
Expected: 成功。

---

### Task 8: E2E、PWA 与文档

**Files:**
- Create: `playwright.config.ts`, `e2e/smoke.spec.ts`, `README.md`
- Modify: `vite.config.ts`（PWA 已配置）

- [x] **Step 1: 写 Playwright 配置**

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  use: { baseURL: "http://localhost:5173", trace: "on-first-retry" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 120_000
  }
});
```

- [x] **Step 2: 写冒烟用例**

流程：登录 → 新建题目 → 详情页鼠标画一笔 → 点「正确」→ 时间线出现记录 → 统计页总订正数 +1。

- [x] **Step 3: 跑 E2E**

Run: `npx playwright install chromium && npm run test:e2e`
Expected: 1 passed.

- [x] **Step 4: 写 README**

包含：安装、环境变量、启动、测试、M1 范围、Pad 人工检查清单（iPad Safari / 安卓 Chrome：掌托、横竖屏、延迟、断网草稿）、安全注意事项。

---

## 自检记录

- 规格覆盖：M1 覆盖登录、标签、题目 CRUD、手写订正、统计、上传；拍题/OCR 留 M2；AI 留 M3。
- 占位扫描：无 TBD/TODO；所有任务有文件路径、接口、测试命令。
- 类型一致性：`Question`、`Attempt`、`Tag`、`Stats` 在 shared/types.ts 定义一次，前后端共用。
- 已知取舍：预置标签 M1 只读；橡皮按整条笔画删除；列表排序在内存完成；这些都在 M2/M3 前可接受。

## 执行方式

用户已确认开工。按 inline execution 执行：Task 1 → 8，每个任务跑测试和类型检查，不自动提交 git。
