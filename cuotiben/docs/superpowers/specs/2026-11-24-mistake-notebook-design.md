# 错题本 PWA · 产品与技术设计

- 日期：2026-11-24
- 状态：设计已确认，待写实施计划
- 项目目录：`/Users/ei/Desktop/temp/cuotiben/`
- 与现有 `pet-reading/` 的关系：独立项目。PET 精读是纯静态站；错题本需要账号、数据库、对象存储和 AI 调用，不塞进现有静态架构。

---

## 1. 背景与目标

做一个 **Pad 优先的错题本**：拍整页试卷或练习册 → 自动切题并提取题干/配图 → 人工确认入库 → 在答题区手写订正 → 记录每次对错 → 统计错误次数与正确率 → 用 AI 出同类变式题练习。

先自用验证，数据模型和接口按多用户设计，商用时不重写。

**成功标准**

- 拍一页 A4 试卷，1 分钟内完成切题、确认、入库。
- iPad 和安卓 Pad 上手写顺畅，掌托不误触，横竖屏都能用。
- 每次订正独立留痕，错误次数、正确率与手工记录一致。
- AI 变式题可读、可练、答案可核对，JSON 合法率 ≥ 95%。
- 自用阶段月成本低于 10 元（不含已有服务器）。

---

## 2. 范围

### 2.1 MVP 做

- 手机号 + 邀请码登录，多用户数据隔离。
- 语文、数学、英语三个科目。
- 整页拍题：一次拍一页，自动切出多道题。
- 深度结构化：题号、题干、小问、选项、公式（LaTeX）、配图（坐标 + 裁图）。
- 人工确认：切题框可合并、拆分、重画；题干可编辑；配图可重裁。
- 预置标签 + 自定义标签：年级、单元/章节、题型、错因、难度、来源。
- 错题列表、筛选、详情。
- 手写答题区：笔、橡皮、撤销/重做、清空、缩放平移、横线/方格背景。
- 每次订正保存一张手写图，人工点「正确 / 错误」，记录时间与用时。
- 基础统计：错题数、订正次数、正确率、按科目/标签筛选。
- AI 举一反三：一键生成 2–3 道同知识点变式题，含答案和解析，可编辑后保存。
- 练习模式：只显示题目，手写作答，提交后展开答案/解析并自评。

### 2.2 MVP 不做

- 支付、订阅、订单。
- 独立家长端、老师端、班级管理。
- 手写答案自动批改。
- 手写题目识别（只识别印刷体题目）。
- 艾宾浩斯复习队列、推送提醒。
- 完整离线编辑与多端冲突合并。
- 题目去重、题库共享、打印导出。
- 语音读题、点读。

---

## 3. 用户与角色

| 角色 | MVP 能力 | 后续 |
|---|---|---|
| 学生 | 拍题、订正、看统计、AI 练习 | 复习计划、错题打印 |
| 家长 | 共用学生账号查看 | 独立家长端、周报 |
| 管理员（你） | 生成邀请码、维护预置标签/科目 | 后台管理、内容审核 |

自用阶段不区分家长/学生权限，避免过度设计。商用阶段再拆角色。

---

## 4. 核心概念

| 概念 | 说明 |
|---|---|
| **题目 Question** | 一道错题。含结构化题干、配图、科目、标签、来源、原始页面图。 |
| **订正 Attempt** | 一次手写作答。含手写图、对/错、用时、时间。不覆盖历史。 |
| **变式题 Variant** | AI 生成的同类题。含题干、选项、答案、解析、难度、知识点。 |
| **拍题记录 Capture** | 一次整页拍摄。含原图、切题结果、处理状态、原始 OCR JSON。 |
| **标签 Tag** | 预置或自定义，多对多。按维度组织：年级/单元/题型/错因/难度/来源。 |
| **科目 Subject** | 语文、数学、英语，预置且固定。 |

---

## 5. 信息架构与页面

### 5.1 错题列表（首页）

- 顶部：科目 Tab（语文 / 数学 / 英语）。
- 筛选：年级、单元、题型、错因、掌握状态、时间范围、关键词。
- 掌握状态（由订正记录推导，不单独存字段）：未订正（0 次）、已掌握（最近 2 次都正确）、待巩固（其余情况）。
- 卡片：题图缩略、题干首行、标签、错误次数、最近一次对错、最近订正时间。
- 排序：最近添加、错误次数、最近订正。
- 入口：右下角「拍题」浮动按钮。

### 5.2 拍题录入

1. 拍照或选相册；提示先裁掉姓名/学校等无关信息。
2. 整页预览，确认清晰度。
3. 上传后显示处理进度。
4. 切题结果页：整页图上叠加题目框。
   - 点框选中题目；可拖动、缩放、重画。
   - 可合并两个框、拆分一个框。
   - 可删除误切框、补画漏切框。
5. 逐题确认：题干（Markdown/LaTeX 可编辑）、配图（可重裁）、科目、标签。
6. 批量入库；失败的题可跳过，不阻塞其他题。

### 5.3 错题详情与手写答题

- 横屏：左侧题目区，右侧答题区；竖屏：上下分栏。
- 题目区：结构化题干 + 配图；可折叠标签、来源、历史。
- 答题区工具：笔（粗细/颜色）、橡皮、撤销/重做、清空、缩放/平移、背景切换、全屏。
- 底部操作：「本次订正：正确 / 错误」；提交后写入 Attempt。
- 历史时间线：每次订正的时间、对/错、用时、手写图缩略；点击查看大图。
- 顶部：「举一反三」按钮。

### 5.4 练习模式

- 只显示题干和配图，隐藏答案与解析。
- 同一套手写答题区。
- 提交后展开答案/解析，并让用户自评对/错。
- 变式题标记「AI 生成，请核对」。

### 5.5 统计

- 总览：错题数、订正次数、正确率、连续订正天数。
- 按科目/标签：错题分布、正确率。
- 趋势：最近 30 天新增错题、订正次数。
- MVP 用简单柱状/折线图，不引入重型图表库。

### 5.6 设置

- 账号信息、退出登录。
- 标签管理：新增、重命名、排序、停用（预置标签不可删，可停用）。
- 存储用量：图片数量与占用。
- 后续：数据导出、注销账号。

---

## 6. 关键交互细节

### 6.1 手写画布

- 使用 Canvas 2D + Pointer Events。
- `pointerType === "pen"` 才绘制；手指默认用于滚动/双指缩放。
- 无手写笔时提供「手指绘制」开关。
- 支持压感（`event.pressure`）和笔迹平滑（perfect-freehand）。
- 撤销/重做用命令栈；橡皮用笔画命中测试或 `destination-out`。
- 草稿每 3 秒序列化到 IndexedDB；刷新/切页不丢。
- 提交时离屏渲染 2x，导出 WebP（质量 0.85）或 PNG，上传 OSS。
- 每次提交生成新 Attempt，不覆盖历史。
- 断网时进入本地待上传队列，恢复后自动补传。

### 6.2 拍题图像处理

- 前端压缩：长边 ≤ 2500px，JPEG/WebP，目标 1–2 MB。
- 上传前提示裁掉姓名/学校；商用阶段提供自动模糊姓名区域。
- 后端用 sharp 按 bbox 裁题图和配图，统一转 WebP。
- 原图保留用于重新切题；题图/配图用于列表和详情。

### 6.3 切题置信度与人工兜底

- 切题结果每题带 `confidence`（0–1）。
- 低于阈值（默认 0.6）的框用醒目颜色标出，提示人工检查。
- OCR 完全失败时，允许用户手动画框并手动输入题干。
- 原始 OCR 响应存 OSS，便于排查和后续重跑。

---

## 7. 技术架构

### 7.1 总览

```
iPad / 安卓 Pad 浏览器（PWA）
  ├─ Vue 3 界面
  ├─ 手写 Canvas（Pointer Events + perfect-freehand）
  ├─ IndexedDB 草稿 / 待上传队列
  └─ 预签名 URL 直传 OSS
        │
   阿里云 OSS（私有桶：原图/题图/配图/答题图）
        │
现有 ECS 2C2G：nginx → Fastify API + 内置 worker
  ├─ SQLite（WAL 模式，一个文件）
  ├─ 切题适配器：Qwen3.5-OCR（MVP）→ 阿里云教育 OCR（商用）
  └─ 出题：Qwen3.8-Flash / Qwen3.7-Plus（JSON Schema）
```

### 7.2 技术栈

| 层 | 选型 | 理由 |
|---|---|---|
| 前端 | Vue 3 + Vite + TypeScript + Pinia | 生态成熟，Pad 适配自由度高 |
| 手写 | Canvas 2D + Pointer Events + perfect-freehand | 不依赖原生，Apple Pencil/安卓手写笔都走同一套事件 |
| PWA | Workbox | 加桌面图标、缓存应用壳、离线草稿 |
| 后端 | Node.js + Fastify + TypeScript | 与前端同语言，轻量，2C2G 足够 |
| 数据库 | SQLite + Drizzle ORM | 零运维，一个文件；ORM 抽象便于换 PostgreSQL |
| 任务 | `jobs` 表 + 进程内 worker | 不引入 Redis；自用量级足够 |
| 存储 | 阿里云 OSS 私有桶 + 预签名 URL | 图片不经过服务器，省带宽 |
| 图片处理 | sharp | 裁切、压缩、转 WebP |
| 部署 | PM2 + nginx | 复用现有服务器，不折腾容器 |
| 登录 | 手机号 + 家庭邀请码 + httpOnly 会话 Cookie | 自用免短信；商用再换验证码/微信登录 |

**三个抽象接口（商用升级只换实现）**

- `OcrProvider.extractPage(imageUrl, subject) -> PageExtraction`
- `AiProvider.generateVariants(question, options) -> Variant[]`
- `Repository`：用户、题目、标签、订正、变式、拍题记录

### 7.3 拍题链路

1. 前端压缩整页图，调 `POST /uploads/presign` 拿到预签名 PUT URL 和 OSS key。
2. 前端直传 OSS，调 `POST /captures` 创建拍题记录（pageKey、subjectId），再调 `POST /captures/:id/process` 入队。
3. 后端 worker 调 `OcrProvider`，统一返回：
   ```ts
   type BBox = [number, number, number, number]; // 归一化 x,y,w,h

   type PageExtraction = {
     questions: Array<{
       no?: string;
       bbox: BBox;
       stemMd: string;                          // Markdown + LaTeX
       options?: Array<{ label: string; textMd: string }>;
       subquestions?: Array<{ no: string; stemMd: string; bbox?: BBox }>;
       figures?: Array<{ bbox: BBox; kind: "figure" | "table" }>;
       confidence: number;
     }>;
     provider: string;
     raw: unknown;
   };
   ```
4. 后端按 bbox 裁题图/配图，上传 OSS，存结构化结果。
5. 前端轮询 `GET /captures/:id`，拿到结果后进入人工确认页。
6. 用户调整后 `POST /captures/:id/confirm`，批量创建题目。

**MVP 实现（方案 A：分阶段混合）**

- 主：`qwen3.5-ocr`，提示词要求输出 JSON Schema；支持公式识别和文字定位。
- 校验/兜底：`qwen3-vl-flash`，对 JSON 不合法、bbox 异常或低置信的页重跑一次。
- 商用升级：主链路换阿里云「精细版结构化切题」（`RecognizeEduPaperStructed`），Qwen 保留兜底。

**降级策略**

- OCR 超时（默认 30s）或失败：任务重试最多 3 次，指数退避；仍失败则标记 `failed`，前端提供手动画框 + 手输题干。
- JSON 不合法：先尝试修复提示词重跑一次，再失败则返回原始文本让用户手动整理。
- 低置信：不阻塞入库，但高亮提示人工检查。

### 7.4 手写链路

1. 画布按 `devicePixelRatio` 缩放，避免模糊。
2. 笔迹以点序列存储（含压力），撤销/重做基于命令栈。
3. 草稿每 3 秒写入 IndexedDB；提交时生成 WebP/PNG。
4. 前端请求预签名 URL，直传 OSS。
5. 调用 `POST /attempts` 创建订正记录（幂等键防重复）。
6. 失败进入 IndexedDB 待上传队列，恢复网络后重试。

### 7.5 AI 举一反三

- 输入：原题结构化内容（题干、选项、标签、科目）、生成数量、目标难度。
- 模型：默认 `qwen3.8-flash`；数学难题可切 `qwen3.7-plus`。
- 输出 JSON Schema：
  ```ts
  type VariantDraft = {
    stemMd: string;
    options?: Array<{ label: string; textMd: string }>;
    answerMd: string;
    explanationMd: string;
    difficulty: 1 | 2 | 3 | 4 | 5;
    knowledgePoints: string[];
  };
  ```
- 后端校验 JSON Schema；不合法先修复重试一次。
- 生成结果状态为 `draft`，用户在界面上编辑后保存为 `saved`。
- 所有变式题标注「AI 生成，请核对」。
- 每用户每日生成次数限额；失败不扣次数。

### 7.6 认证与权限

- 登录：手机号 + 家庭邀请码。首次登录自动建账号；邀请码可设使用次数和有效期，供家庭内多台设备复用。
- 会话：Cookie 只存随机的 session id，httpOnly、Secure、SameSite=Lax；会话记录存服务端 `sessions` 表，Cookie 本身不承载用户信息。
- 所有查询强制带 `user_id`；越权返回 404，不暴露资源存在性。
- 登录、拍题处理、AI 生成分别限流。
- 商用阶段：短信验证码 / 微信登录、家长/学生角色、订阅权限校验。

### 7.7 存储

- OSS 私有桶，禁止公共读。
- 目录前缀：`u/{userId}/captures/{captureId}/page.webp`、`.../questions/{questionId}/figure-{n}.webp`、`.../attempts/{attemptId}.webp`。
- 读取用 5–15 分钟过期的签名 URL。
- 上传用预签名 PUT URL（MVP）；商用可换 STS。
- 上传前清除 EXIF；图片统一重新编码。
- 生命周期：原图默认长期保留（重新切题需要）；存储紧张时可配置 180 天清理，清理后只能编辑题干或重传图。答题图长期保留；删除题目时软删并异步清理 OSS。

### 7.8 部署与备份

- 现有 ECS 2C2G：nginx + PM2（api/worker 同进程或两个进程）。
- HTTPS：证书自动续期。
- SQLite：WAL 模式；每天 `sqlite3 .backup` 到 OSS，保留 30 天。
- 每周做一次恢复演练（自用阶段手动）。
- 日志：pino 结构化日志，按天切割，保留 14 天。
- 健康检查：`GET /healthz`。
- 商用升级：PostgreSQL + 队列 + 多进程 worker + CDN。

---

## 8. 数据模型（SQLite）

> 所有时间字段为 Unix 毫秒整数。JSON 字段存 TEXT。主键统一用 UUID 字符串（预置表可用自增整数）。

### 8.1 users

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| phone | TEXT UNIQUE NOT NULL | 登录手机号 |
| role | TEXT NOT NULL | student / parent / admin |
| status | TEXT NOT NULL | active / disabled |
| created_at | INTEGER NOT NULL | |
| updated_at | INTEGER NOT NULL | |

### 8.2 invites

| 字段 | 类型 | 说明 |
|---|---|---|
| code | TEXT PK | 家庭邀请码 |
| created_by | TEXT | 管理员用户 id |
| note | TEXT NULL | 备注，如「爸爸的手机」 |
| max_uses | INTEGER NULL | 空 = 不限次数 |
| used_count | INTEGER NOT NULL DEFAULT 0 | 已使用次数 |
| expires_at | INTEGER NULL | 空 = 长期有效 |
| last_used_at | INTEGER NULL | 最近使用时间 |
| created_at | INTEGER NOT NULL | |

### 8.3 sessions

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | 会话 id |
| user_id | TEXT NOT NULL | |
| expires_at | INTEGER NOT NULL | |
| created_at | INTEGER NOT NULL | |

### 8.4 subjects

| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK | |
| code | TEXT UNIQUE | chinese / math / english |
| name | TEXT | 语文 / 数学 / 英语 |
| sort | INTEGER | |

### 8.5 tags

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NULL | 空 = 预置标签 |
| dimension | TEXT NOT NULL | grade / unit / type / error_reason / difficulty / source |
| name | TEXT NOT NULL | |
| parent_id | TEXT NULL | 支持「单元 → 小节」两级 |
| color | TEXT NULL | |
| sort | INTEGER | |
| active | INTEGER NOT NULL DEFAULT 1 | 停用不删 |
| created_at | INTEGER NOT NULL | |

索引：`(user_id, dimension, active)`；唯一性在应用层校验（SQLite 对 NULL 唯一约束不严）。

### 8.6 questions

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NOT NULL | |
| subject_id | INTEGER NOT NULL | |
| stem_md | TEXT NOT NULL | Markdown + LaTeX |
| stem_plain | TEXT NOT NULL | 去标记后的纯文本，用于搜索 |
| source | TEXT NULL | 教材/试卷/作业 |
| capture_id | TEXT NULL | 来源拍题记录 |
| page_no | INTEGER NULL | 原图页码 |
| page_bbox | TEXT NULL | 归一化坐标 JSON |
| thumb_key | TEXT NULL | 列表缩略图 OSS key |
| status | TEXT NOT NULL | active / archived / deleted |
| created_at | INTEGER NOT NULL | |
| updated_at | INTEGER NOT NULL | |

索引：`(user_id, subject_id, status, created_at DESC)`、`(user_id, created_at DESC)`。
搜索：MVP 用 `stem_plain LIKE '%关键词%'`；数据量大后启用 SQLite FTS5 trigram。

### 8.7 question_assets

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| question_id | TEXT NOT NULL | |
| kind | TEXT NOT NULL | figure / table / page / thumb |
| oss_key | TEXT NOT NULL | |
| width | INTEGER | |
| height | INTEGER | |
| bbox | TEXT NULL | 相对原图坐标 |
| sort | INTEGER | |

索引：`(question_id, sort)`。

### 8.8 question_tags

| 字段 | 类型 | 说明 |
|---|---|---|
| question_id | TEXT NOT NULL | |
| tag_id | TEXT NOT NULL | |

主键：`(question_id, tag_id)`；索引：`(tag_id, question_id)`。

### 8.9 attempts

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NOT NULL | |
| target_type | TEXT NOT NULL | question / variant |
| target_id | TEXT NOT NULL | |
| result | TEXT NOT NULL | correct / wrong |
| duration_ms | INTEGER NULL | 作答用时 |
| image_key | TEXT NULL | 手写图 OSS key |
| note | TEXT NULL | |
| idempotency_key | TEXT UNIQUE | 防重复提交 |
| created_at | INTEGER NOT NULL | |

索引：`(target_type, target_id, created_at DESC)`、`(user_id, created_at DESC)`。

### 8.10 variants

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NOT NULL | |
| question_id | TEXT NOT NULL | 原题 |
| stem_md | TEXT NOT NULL | |
| options_json | TEXT NULL | |
| answer_md | TEXT NOT NULL | |
| explanation_md | TEXT NOT NULL | |
| difficulty | INTEGER | 1–5 |
| knowledge_points | TEXT NULL | JSON 数组 |
| status | TEXT NOT NULL | draft / saved / deleted |
| model | TEXT | 生成模型 |
| created_at | INTEGER NOT NULL | |
| updated_at | INTEGER NOT NULL | |

索引：`(question_id, status)`、`(user_id, created_at DESC)`。

### 8.11 captures

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NOT NULL | |
| subject_id | INTEGER NOT NULL | |
| page_key | TEXT NOT NULL | 原图 OSS key |
| status | TEXT NOT NULL | uploaded / processing / review / confirmed / failed |
| provider | TEXT NULL | qwen / aliyun |
| result_json | TEXT NULL | 统一 PageExtraction |
| raw_json_key | TEXT NULL | 原始 OCR 响应 |
| error | TEXT NULL | |
| created_at | INTEGER NOT NULL | |
| updated_at | INTEGER NOT NULL | |

索引：`(user_id, created_at DESC)`、`(status)`。

### 8.12 jobs

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| type | TEXT NOT NULL | capture_process / variant_generate |
| payload_json | TEXT NOT NULL | |
| status | TEXT NOT NULL | pending / running / done / failed |
| attempts | INTEGER NOT NULL DEFAULT 0 | |
| last_error | TEXT NULL | |
| run_after | INTEGER NOT NULL | 指数退避 |
| created_at | INTEGER NOT NULL | |
| updated_at | INTEGER NOT NULL | |

索引：`(status, run_after)`。

### 8.13 ai_usage

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | UUID |
| user_id | TEXT NOT NULL | |
| type | TEXT NOT NULL | ocr / variant |
| model | TEXT NOT NULL | |
| input_tokens | INTEGER | |
| output_tokens | INTEGER | |
| cost_cents | INTEGER | 估算成本 |
| created_at | INTEGER NOT NULL | |

索引：`(user_id, type, created_at DESC)`；用于每日限额和成本观察。

---

## 9. API 设计

统一前缀 `/api`。响应：

```json
{ "ok": true, "data": {} }
{ "ok": false, "error": { "code": "OCR_FAILED", "message": "切题失败，请手动框选" } }
```

### 9.1 认证

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/auth/login` | 手机号 + 邀请码，写会话 Cookie |
| POST | `/auth/logout` | 退出 |
| GET | `/me` | 当前用户 |

### 9.2 上传

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/uploads/presign` | 入参 purpose/contentType/size，返回预签名 PUT URL 与 key |

### 9.3 拍题

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/captures` | 创建拍题记录（pageKey、subjectId） |
| POST | `/captures/:id/process` | 入队切题 |
| GET | `/captures/:id` | 状态 + PageExtraction |
| PATCH | `/captures/:id/boxes` | 保存人工调整后的框 |
| POST | `/captures/:id/confirm` | 批量创建题目 |
| POST | `/captures/:id/retry` | 重新切题 |

### 9.4 题目

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/questions` | 筛选：subjectId、tagIds、status、q、from、to、sort |
| GET | `/questions/:id` | 详情（含 assets、tags、attempts 摘要） |
| PATCH | `/questions/:id` | 改题干/科目/标签 |
| DELETE | `/questions/:id` | 软删除 |
| POST | `/questions/:id/assets` | 补图/重裁 |

### 9.5 订正

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/attempts` | 创建订正（targetType/targetId/result/imageKey/durationMs/idempotencyKey） |
| GET | `/attempts` | 按 target 或时间查询 |
| DELETE | `/attempts/:id` | 删除误记 |

### 9.6 变式题

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/questions/:id/variants` | 入队生成，入参 count/difficulty |
| GET | `/questions/:id/variants` | 列表 |
| PATCH | `/variants/:id` | 编辑/保存 |
| DELETE | `/variants/:id` | 删除 |

### 9.7 标签与统计

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/tags` | 按 dimension 返回预置 + 当前用户自定义 |
| POST | `/tags` | 新建自定义标签 |
| PATCH | `/tags/:id` | 重命名/排序/停用 |
| DELETE | `/tags/:id` | 仅自定义标签 |
| GET | `/stats` | 总览、按科目、按标签、30 天趋势 |

### 9.8 管理（自用）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/admin/invites` | 生成邀请码 |
| POST | `/admin/seed` | 初始化科目/预置标签（幂等） |

---

## 10. 错误处理与降级

| 场景 | 处理 |
|---|---|
| 图片上传失败 | 前端指数退避重试；仍失败保留本地草稿并提示 |
| OCR 超时/失败 | 任务重试 3 次；仍失败转人工框选 + 手输 |
| OCR JSON 不合法 | 修复提示词重跑一次；再失败返回原始文本 |
| 切题低置信 | 高亮框，允许人工修正后入库 |
| AI JSON 不合法 | 修复重试一次；失败不扣次数，提示稍后再试 |
| AI 答案可能有误 | 标注「AI 生成，请核对」，允许编辑和删除 |
| 重复提交订正 | `idempotency_key` 去重，返回已有记录 |
| 断网 | 草稿存 IndexedDB；待上传队列恢复后补传 |
| 越权访问 | 统一 404；日志记录但不在响应中暴露 |
| 数据库损坏 | 每日备份 + 恢复演练；WAL 降低风险 |

---

## 11. 安全与隐私

- OSS 私有桶，禁止公共读和目录列举；读取用短期签名 URL。
- 每个查询强制 `user_id` 过滤；管理接口单独鉴权。
- Markdown 渲染前做 XSS 清洗；LaTeX 用 KaTeX 且禁用信任模式。
- 上传图片清除 EXIF，重新编码，避免携带定位和设备信息。
- 拍题前提示裁掉姓名/学校；商用阶段提供自动模糊。
- 密钥放环境变量，不进仓库；阿里云使用最小权限 RAM 子账号。
- 登录、切题、AI 生成分别限流；AI 每日额度。
- 软删除 + 异步清理 OSS；商用提供数据导出和注销。
- 备份文件放私有 OSS，开启服务端加密。

---

## 12. 成本估算

> 价格按 2026-11 阿里云公开价估算，实际以百炼/OSS 控制台为准。

### 12.1 自用阶段（每月）

| 项目 | 假设 | 费用 |
|---|---|---|
| Qwen3.5-OCR | 100 页 | < 1 元 |
| Qwen3.8-Flash 出题 | 100 次 | < 1 元 |
| OSS 存储 | 2 GB | ~0.3 元 |
| OSS 流量 | 5 GB | ~1–2 元 |
| 服务器 | 现有 2C2G | 0 |
| 短信 | 邀请码替代 | 0 |
| **合计** | | **约 3–5 元/月** |

### 12.2 商用阶段的关键账

- 1 万用户 × 10 页/月 = 10 万页/月。
- 全部走阿里云教育 OCR（0.225 元/次）≈ **2.25 万元/月**。
- 正确做法：Qwen3.5-OCR 先跑（约 0.01 元/页），低置信/失败页才升级阿里云 OCR。按 95% 走 Qwen 估算，OCR 成本约 2 千元/月；按 90% 估算约 3 千元/月。
- 图片存储和流量是第二大成本：按每用户 50 题、每题原图+裁图+5 次订正图估算，1 万用户约 1.5 TB；必须 WebP + CDN + 生命周期清理。
- 商用还需：4C8G + RDS、短信、监控、合规法务。

---

## 13. 合规

### 13.1 自用阶段

- 仅自己/亲友使用，邀请制，不公开注册。
- 数据存境内阿里云，OSS 私有。
- 仍需基本的隐私说明和数据删除能力。

### 13.2 转商用必须处理

- ICP 备案、公安备案。
- 隐私政策、用户协议。
- 未成年人个人信息保护：14 岁以下需监护人同意；最小化收集。
- 生成式 AI 内容标识（AI 生成题目需标注）。
- 数据导出、注销、删除通道。
- 内容安全审核（K12 场景）。
- 如打包成 App，还需教育移动应用备案；PWA 仍按网站备案。
- 建议商用前找专业法务过一遍。

---

## 14. 分期计划

| 阶段 | 内容 | 预估 |
|---|---|---|
| 0. 技术验证 | iPad/安卓实机手写延迟与防误触；Qwen 整页切题 JSON/bbox 质量；OSS 预签名直传 | 3–5 天 |
| 1. MVP | 登录、拍题切题 + 人工确认、错题 CRUD、标签、手写订正、基础统计 | 4–6 周 |
| 2. AI 练习 | 举一反三、练习模式、额度与成本控制 | 2 周 |
| 3. 商用化 | PostgreSQL/队列、订阅、家长报告、复习队列、合规、CDN | 另立项目 |

**阶段 0 决策门**：用 20 页真实试卷（三科各若干）测 Qwen3.5-OCR。若「可直接用的题」低于 80%，MVP 主链路提前切到阿里云教育 OCR，不再等商用。

---

## 15. 验收标准（MVP）

- 一页 A4 印刷体试卷，自动切题 ≥ 80%；人工可修正到 100%。商用目标 ≥ 90%。
- 题干/选项可编辑；配图裁切 ≥ 90%，可手动画框重裁。
- iPad Safari + 安卓 Chrome 实机：掌托不误触、横竖屏正常、手写延迟主观可接受。
- 每次订正独立成记录；错误次数、正确率与手工统计一致。
- 断网草稿不丢，恢复后能提交。
- AI 变式题 3 道/次，JSON 合法率 ≥ 95%，答案可编辑。
- 数据按用户隔离；未登录不可访问；图片不可公开访问。
- 每日备份可恢复（至少演练一次）。

---

## 16. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 语文阅读理解、英语长文本深度结构化差 | 切题不可用 | 人工框选 + 手输兜底；长文本整段作为一题 |
| 安卓 Pad 浏览器手写差异大 | 体验不达标 | 阶段 0 实机验证；保留手指绘制开关；必要时转原生壳 |
| AI 数学答案错误 | 误导学生 | 标注 AI 生成；人工核对；数学可换更强模型或二次校验 |
| 商用 OCR 成本失控 | 单位经济不成立 | Qwen 优先，低置信才升级；缓存与去重 |
| 学生姓名/学校泄露 | 隐私合规风险 | 上传前裁剪提示；商用自动模糊；私有桶 + 短期签名 |
| 范围蔓延（家长端/支付/复习） | MVP 延期 | 明确不做清单；三期另立项目 |
| 供应商锁定 | 迁移成本 | OcrProvider/AiProvider/Repository 三个接口 |

---

## 17. 待定与后续

- 题目去重：同一题多次拍，MVP 不处理；后续用感知哈希 + 题干相似度。
- 复习算法：艾宾浩斯/自适应，三期。
- 家长周报、打印导出：三期。
- 订阅如何与现有英语课程绑定：三期，与订阅系统一起设计。
- 语文作文、英语听力：不在 MVP。
- 手写题目识别：不在 MVP。
- 多端冲突：MVP 以服务端数据为准，草稿仅本地；后续做版本号/冲突提示。

---

## 18. 决策记录

| 日期 | 决策 | 理由 |
|---|---|---|
| 2026-11-24 | 交付形态选 PWA/Web | 免上架、更新快、现有 Web 技术栈可复用；Pad 浏览器 + 手写笔可行 |
| 2026-11-24 | 先自用验证再商用 | 降低合规和支付成本，先验证拍题/手写/AI 效果 |
| 2026-11-24 | 深度结构化 | 题号/小问/选项/公式/配图分块，支撑搜索、标签、AI 出题 |
| 2026-11-24 | 整页拍、自动切多题 | 贴近真实作业场景；切错可人工调整 |
| 2026-11-24 | 人工点对/错 | 手写识别和理科判分误差大，人工最可信 |
| 2026-11-24 | AI 出变式题 + 答案 + 解析 | 学生可自练自查；生成结果人工核对 |
| 2026-11-24 | 标签预置 + 自定义 | 结构统一又保留扩展性 |
| 2026-11-24 | 基础统计 + 筛选 | 先跑通核心闭环，复习队列放二期 |
| 2026-11-24 | 拍题链路 A：分阶段混合 | 自用几乎零成本；商用可切阿里云教育 OCR |
| 2026-11-24 | 极简自用后端：SQLite + PM2 | 运维最省心；接口抽象好，商用换 PostgreSQL/队列 |
