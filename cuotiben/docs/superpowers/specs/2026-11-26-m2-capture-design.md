# 错题本 M2 · 拍题切题与人工确认设计

- 日期：2026-11-26
- 状态：设计已确认，实施计划已写（docs/superpowers/plans/2026-11-26-m2-capture.md）
- 前置：M1 已完成（登录、手动建题、标签、手写订正、统计），全量检查全绿
- 本文范围：M2 第一刀「拍整页 → Mock 切题 → 人工确认 → 批量入库」
- 真实 Qwen OCR、OSS、合并/拆分框、配图重裁留到后续小步

---

## 1. 目标与成功标准

**目标**：一页试卷从拍照到入库 ≤ 1 分钟；切题结果可人工修正后再批量建题。

**成功标准**

- 拍一页 → 自动得到 3 个题框 → 调整 1 个框、改 1 个题干 → 批量入库 → 列表出现对应错题。
- 低置信题框在确认页有醒目提示，不阻塞入库。
- 确认页刷新后，已调整的框与题干仍在。
- OCR 失败时可重试，或手动画框 + 手输题干兜底。

---

## 2. 已确认口径

| # | 决策 | 含义 |
|---|---|---|
| 1 | **先 Mock 打通全链路** | 不依赖 API key；`OcrProvider` 接口与异步任务链路按真实接入设计，下一步只换 Provider。 |
| 2 | **人工确认做实用版** | 框可点选/拖动/缩放/删除/补画，题干可改；合并、拆分、配图重裁本版不做。 |
| 3 | **图片存本地磁盘** | 复用现有 `LocalStorageProvider`（`data/uploads`）；切 OSS 只改配置与 Provider。 |
| 4 | **页面级统一标签** | 确认页顶部选一次科目/标签，应用到本页所有题；题干逐题可改。 |
| 5 | **异步任务链路** | `jobs` 表 + 进程内 worker + 前端轮询；Mock 也走完整 `uploaded → processing → review` 状态机。 |
| 6 | **不自动提交 git** | 每个任务结束只跑测试、类型检查和构建。 |

---

## 3. 范围

### 3.1 本版做

- 列表页「拍题」入口与新建拍题页（拍照/选图、压缩、上传、建记录、入队）
- Mock OCR Provider（确定性输出，含 1 道低置信题）
- jobs 表 worker：轮询、认领、失败退避重试、重启复位
- 确认页：整页图 + 可编辑题框层、题干编辑、页面级科目/标签、批量入库
- 后端按最终框裁题图与缩略图（sharp → WebP）
- 失败重试与手动框选兜底
- 接口测试、框编辑纯函数单测、E2E 冒烟、README 更新

### 3.2 本版不做

- 真实 Qwen OCR（下一步）
- 阿里云 OSS（Provider 已预留）
- 合并/拆分题框、配图重裁、自动模糊姓名
- 离线待上传队列、图片去重
- 每题独立标签、题目编辑 UI（入库后在详情页只能删）
- 题目列表展示缩略图（`thumbKey` 先落库，UI 后续用）

---

## 4. 用户流程

1. 列表页点右下角「拍题」→ `/captures/new`
2. 选择科目，拍照或选相册；前端提示先裁掉姓名/学校
3. 前端压缩：长边 ≤ 2500px，优先 WebP；预览确认
4. 点「上传并切题」：
   - `POST /api/uploads/presign`（purpose=`capture`）→ PUT 原图
   - `POST /api/captures`（pageKey、subjectId）
   - `POST /api/captures/:id/process` 入队
   - 跳 `/captures/:id`，每 800ms 轮询
5. Mock 处理完成（通常 < 1s），进入 review：
   - 整页图上叠 3 个框，第 3 个黄色高亮（confidence 0.45）
   - 点框选中；拖动移动；四角手柄缩放；× 删除；「补画框」后拖出新框
   - 右侧/下方逐题编辑题干；低置信徽标常显
   - 顶部选科目与标签（页面级）
   - 框与题干变化后 600ms 防抖 `PATCH /captures/:id/boxes`
6. 点「批量入库」→ 后端裁图建题 → capture 变 `confirmed` → 回列表
7. 失败路径：capture 变 `failed`，页面显示原因、「重试」与「手动框选」

---

## 5. 数据模型

沿用 M1 已建表，**无需新迁移**。

- `captures`：`pageKey`、`subjectId`、`status`、`provider`、`resultJson`、`error`
- `jobs`：`type=capture_process`，`payloadJson={captureId}`，`status/attempts/runAfter`
- `questions`：写 `captureId`、`pageBbox`、`thumbKey`
- `question_assets`：每道入库题一条 `kind="page"` 的裁图资产

`resultJson` 形状（`PageExtraction` 的扩展）：

```ts
interface CaptureQuestion {
  clientId: string;            // 前端编辑用的稳定标识
  no?: string;
  bbox: [number, number, number, number]; // 归一化 x,y,w,h
  stemMd: string;
  options?: Array<{ label: string; textMd: string }>;
  subquestions?: Array<{ no: string; stemMd: string; bbox?: BBox }>;
  figures?: Array<{ bbox: BBox; kind: "figure" | "table" }>;
  confidence: number;
}

interface CaptureResult {
  questions: CaptureQuestion[];
  provider: string;
  raw: unknown; // Mock 为 { mock: true }
}
```

服务端在保存 Mock 结果时补 `clientId`（UUID）；前端补画的新框由前端生成 `clientId`。

---

## 6. 接口设计

所有接口 `requireAuth` 且校验 capture 归属；越权统一 404。

| 方法 | 路径 | 入参 | 行为 |
|---|---|---|---|
| POST | `/api/captures` | `{ pageKey, subjectId }` | 校验 pageKey 属于当前用户且 purpose=capture、科目存在；建 `uploaded` 记录 |
| POST | `/api/captures/:id/process` | — | 仅 `uploaded` 可入队；已有排队/运行中任务则不重复入队；`processing/review` 原样返回；`confirmed` 409；`failed` 提示先 retry |
| GET | `/api/captures/:id` | — | 返回 capture 与 `resultJson` |
| PATCH | `/api/captures/:id/boxes` | `{ questions: CaptureQuestion[] }` | 仅 `review` 可改；0–20 题；保存 resultJson，不动 provider/raw |
| POST | `/api/captures/:id/confirm` | `{ subjectId, tagIds, questions: CaptureQuestion[] }` | 仅 `review`；以请求体为最终结果；1–20 题；裁图 + 事务建题；改为 `confirmed`；重复调用 409 |
| POST | `/api/captures/:id/retry` | — | 仅 `failed` 可重试；清空 error/result，置 `uploaded` 并重新入队 |
| POST | `/api/captures/:id/manual` | — | 仅 `failed`；转人工兜底：置 `review`，空题框列表，provider=`manual` |

**DTO**

```ts
interface Capture {
  id: string;
  subjectId: number;
  pageKey: string;
  status: "uploaded" | "processing" | "review" | "confirmed" | "failed";
  provider: string | null;
  result: CaptureResult | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}
```

前端图片地址统一用 `/files/<pageKey>`（已鉴权）。确认页直接 `<img>`。

**校验规则**

- `pageKey`：必须以 `u/<当前用户 id>/capture/` 开头；否则 400。
- `bbox`：四项 0–1 的有限数，宽高 ≥ 0.02；越界值 clamp 而非报错。
- 题干：入库时非空（trim 后 ≥ 1 字符），否则 400 `STEM_EMPTY`。
- 标签：必须存在、启用，且为预置或当前用户自建（复用题目服务的标签校验）。
- 图片：预签名仍限 `image/png|jpeg|webp`、≤ 10MB。

**错误码**

| code | 场景 |
|---|---|
| `CAPTURE_NOT_FOUND` | 不存在或不属于当前用户（404） |
| `CAPTURE_STATE` | 当前状态不允许该操作（409） |
| `CAPTURE_CONFIRMED` | 已入库，重复确认（409） |
| `STEM_EMPTY` | 入库题干为空（400） |
| `PAGE_KEY_INVALID` | pageKey 不属于当前用户或用途不对（400） |
| `OCR_FAILED` | 处理 3 次仍失败（capture 上展示） |

---

## 7. 后端实现

### 7.1 OCR Provider

`server/providers/ocr.ts`：

```ts
interface OcrInput {
  image: Buffer;
  mimeType: string;
  subjectCode: "chinese" | "math" | "english";
}

interface OcrProvider {
  extractPage(input: OcrInput): Promise<PageExtraction>;
}
```

- `MockOcrProvider`：按科目返回 3 道示例题，bbox 固定三块（如 `[0.08,0.06,0.84,0.22]` 等），confidence 为 `[0.92, 0.81, 0.45]`；每题 150–300ms 延迟模拟处理。
- 工厂 `createOcrProvider(config)`：`mock` 返回 Mock；`qwen` 抛出「Qwen Provider 尚未接入」，防止误配置静默降级。
- 接入真实 Qwen 时新增 `qwen-ocr.ts`，不改 worker 与路由。

### 7.2 Worker

`server/jobs/worker.ts`：

- 每 500ms 查 `jobs`：`status='pending' AND runAfter<=now`，按创建时间取最早一条，事务内置 `running` 并 `attempts+1`。
- 处理 `capture_process`：
  1. 先读 capture；不存在则 job `failed`；已是 `review/confirmed` 则 job 直接 `done`（重入幂等）
  2. capture 置 `processing`
  3. 由 `subjectId` 查出科目 code，从本地存储读原图 Buffer
  4. 调 Provider
  5. zod 校验结果、为每题补 `clientId`
  6. 写 `resultJson`、`provider`，capture 置 `review`，job 置 `done`
- 失败：attempts < 3 → job 回 `pending`，`runAfter = now + 2^attempts 秒`；第 3 次失败 → job `failed`、capture `failed` 并写用户可读 error。
- 服务启动时把残留 `running` 的任务复位为 `pending`；`index.ts` 启动 worker。
- 单进程串行处理，自用量级足够；测试不启动轮询，直接调 `runWorkerOnce(deps)`。

### 7.3 服务与裁图

`server/services/captures.ts`：

- `createCapture` / `getCapture` / `enqueueProcess` / `saveBoxes` / `retryCapture`
- `confirmCapture`：
  1. 校验状态、科目、标签、题干
  2. 用 `sharp` 读原图（`.rotate()` 处理 EXIF），按每题 bbox 裁切
  3. 生成题图 `u/<uid>/questions/<qid>/page.webp`（质量 85）与缩略图 `thumb.webp`（宽 480）
  4. 事务内以 `UPDATE ... WHERE id=? AND status='review'` 抢占状态（影响 0 行则回滚并返回 409），再建 `questions`（`captureId`、`pageBbox`、`thumbKey`、`source="拍题"`）、`question_tags`、`question_assets(kind="page")`
  5. 更新 capture 为 `confirmed`
- 先裁图后写库；写库失败会留下孤儿文件，可接受（后续清理任务）。
- `stripMarkdown(stemMd)` 生成 `stemPlain`，复用题目服务现有函数。

### 7.4 配置与装配

- `buildApp` 依赖新增可选 `ocr: OcrProvider`，默认 `createOcrProvider(config)`；测试可注入失败 Provider。
- `server/index.ts` 启动时 `startWorker({ db, config, storage, ocr })`。
- 不新增数据库迁移。

---

## 8. 前端实现

### 8.1 路由与入口

- `/captures/new` → `CaptureNewPage.vue`
- `/captures/:id` → `CaptureReviewPage.vue`
- 列表页右下角「拍题」浮动按钮

### 8.2 新建拍题页

- 科目下拉（复用 `/subjects`）
- `<input type="file" accept="image/*" capture="environment">`
- `src/lib/image.ts`：`compressImage(file, { maxEdge: 2500, quality: 0.85 })`，用 `createImageBitmap` + canvas 重编码为 WebP（失败回退 JPEG），同时烘正 EXIF 方向
- 上传步骤可见：压缩中 / 上传中 / 入队中；失败停留本页可重试

### 8.3 确认页

- 轮询 `GET /captures/:id`（800ms），`review/failed/confirmed` 停止；卸载时清理定时器
- 整页图 + `CaptureBoxEditor.vue` 叠框
- 框编辑：
  - 点选；拖动整体移动；四角手柄缩放
  - 最小宽高 2%，全部 clamp 在 0–1
  - 「补画框」进入画框模式，拖拽生成新框（空题干，提示填写）
  - 删除当前选中框
- 题目列表：低置信（< 0.6）黄色徽标；题干 textarea；与框选中联动
- 顶栏：科目下拉 + `TagPicker`（页面级）
- 变更后 600ms 防抖 `PATCH boxes`；显示「已保存」轻提示
- 确认按钮：先本地校验所有题干非空，再提交；防双击；成功后 `router.replace("/")`

### 8.4 纯函数与组件

- `src/lib/boxes.ts`：`moveBox`、`resizeBox`、`clampBox`、`toPercentStyle`；单测覆盖边界
- `CaptureBoxEditor.vue`：只负责 Pointer 事件与渲染，几何计算全走纯函数
- `CaptureNewPage.vue`、`CaptureReviewPage.vue`

---

## 9. 错误处理

| 场景 | 行为 |
|---|---|
| 压缩/上传失败 | 停留新建页，提示重试；不建 capture |
| OCR 失败 | capture `failed`；确认页显示原因 + 重试 + 手动框选 |
| Worker 重启 | 启动时 `running → pending`；handler 按 capture 状态幂等跳过已完成步骤 |
| 重复确认/双击 | 服务端 409 `CAPTURE_CONFIRMED`；前端按钮提交中禁用 |
| 框越界/过小 | 前后端 clamp 与最小尺寸；不报错 |
| 空题干 | 前端阻止并聚焦；后端 400 `STEM_EMPTY` |
| 原图损坏/读取失败 | 任务按失败重试，3 次后 capture `failed` |
| 确认页刷新 | 从 PATCH 自动保存恢复；未保存的 600ms 内改动可能丢（可接受） |

---

## 10. 测试计划

**单测（Vitest）**

- `src/lib/boxes.test.ts`：移动、四角缩放、最小尺寸、0–1 clamp、非等比缩放
- `server/test/ocr.test.ts`：Mock 输出通过 `CaptureResult` schema；低置信题为 0.45

**接口测试（Vitest + app.inject + 手动跑 worker）**

- 创建 → process 入队 → `runWorkerOnce` → capture `review` 且 3 题
- PATCH boxes 后 GET 返回修改后的框与题干
- confirm 建出 N 题：标签、`captureId`、`pageBbox`、`thumbKey`、`question_assets` 均正确
- 越权访问他人 capture → 404
- 注入失败 Provider：3 次失败后 capture `failed`；retry 后回 `uploaded` 并可再处理
- 重复 confirm → 409

**E2E（Playwright）**

- 登录 → 拍题 → 上传 `e2e/fixtures/page.png` → 等 review
- 删除 1 个框、改 1 个题干、页面级选标签 → 批量入库
- 回列表断言新增 2 题且题干/标签正确

**全量验证**

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

**人工真机清单**

- iPad Safari / 安卓 Chrome：拍照上传、EXIF 方向正确
- 触摸拖动/缩放框跟手，不误触页面滚动
- 低置信框醒目；确认页刷新后调整仍在
- 断网时点确认：明确报错、页面数据不丢，恢复后可重试
- 一页 10 题时滚动与编辑不卡顿

---

## 11. 后续扩展

- 接真实 Qwen OCR：新增 Provider 实现 + 环境变量，跑 20 页真实试卷验证切题质量
- 切 OSS：`STORAGE_DRIVER=oss` + `ali-oss` Provider 联调
- 合并/拆分框、配图重裁、自动去姓名
- 列表缩略图使用 `thumbKey`
- 离线待上传队列与图片去重
