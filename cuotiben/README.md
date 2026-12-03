# 错题本 PWA

Pad 优先的错题本：错题本 → 拍题归档 → 打标签 → 手写订正 → 举一反三。

当前已完成产品重构 P1 + P3/P4：手机号 + 密码登录、错题本首页/创建/网格、错题本内卡片/列表、教材章节目录库（小学/初中语文数学英语主流版本）、错题详情四块（原题/标签/答题历史轮播/正确答案）、订正页、变式题练习与“答错加入错题本”。手动新增错题入口已移除。
P2 继续做：拍完立刻本地裁剪、OCR 文字+配图、原图留存。
Qwen OCR 已实现，默认仍用 Mock；配置 `DASHSCOPE_API_KEY` 后把 `OCR_PROVIDER` 改为 `qwen`。OSS 尚未接入。

## 技术栈

- 前端：Vue 3 + Vite + TypeScript + Pinia + Vue Router + PWA
- 后端：Fastify + Drizzle ORM + SQLite（better-sqlite3）
- 测试：Vitest（单元/接口）+ Playwright（E2E）
- 单仓库单包，前端与后端共用 `shared/` 下的类型和 zod 校验

## 目录

```
cuotiben/
├── shared/            # 前后端共用 DTO（types.ts）与请求校验（schemas.ts）
├── server/            # Fastify API
│   ├── routes/        # auth / subjects / tags / questions / attempts / captures / stats / uploads
│   ├── services/      # 业务逻辑，路由只做校验和编排
│   ├── jobs/          # 后台任务（M2 拍题 OCR worker）
│   ├── providers/     # 存储 Provider（本地已实现，OSS 预留）与 OCR Provider（Mock 已接入，Qwen 预留）
│   ├── db/            # schema / 连接 / 迁移 / 种子
│   └── test/          # Vitest 接口 / 服务 / 单元测试（含共享 schema、拍题框、OCR、worker、存储）
├── src/               # Vue 前端
│   ├── pages/         # 登录 / 列表 / 新建 / 详情 / 统计 / 设置
│   │   ├── CaptureNewPage.vue    # 拍题上传与压缩
│   │   └── CaptureReviewPage.vue # 切题结果确认
│   ├── components/    # 手写画布、标签选择、题目卡片等
│   │   └── CaptureBoxEditor.vue  # 拍题框拖动 / 缩放 / 补画
│   ├── composables/   # useHandwriting
│   └── lib/           # 笔迹纯函数与单测
├── e2e/               # Playwright 冒烟（smoke.spec.ts / capture.spec.ts）
├── data/              # SQLite 与上传文件（已 gitignore）
└── docs/superpowers/  # 设计文档与实施计划
```

## 快速开始

要求 Node.js >= 22。

```bash
npm install
cp .env.example .env
npm run dev
```

- 前端：http://localhost:5173
- API：http://localhost:8787（Vite 已代理 `/api`、`/files`）
- 首次启动会自动建库、跑迁移、写种子数据
- 登录：任意合法 11 位手机号 + 至少 6 位密码（首次登录自动创建账号）

首次跑 E2E 前装一次浏览器：

```bash
npx playwright install chromium
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run dev` | 同时起 API（tsx watch）和前端（Vite） |
| `npm run start` | 生产模式起 API |
| `npm run build` | 类型检查 + 生产构建 |
| `npm run typecheck` | 服务端 tsc + 前端 vue-tsc |
| `npm test` | Vitest：接口 / 服务 / 组件 / 单元测试 |
| `npm run test:e2e` | Playwright E2E（使用独立 `data/e2e.db`，强制 Mock OCR） |
| `npm run backup` | SQLite + uploads 备份，保留 30 天 |
| `npm run eval:ocr -- <图片目录> [科目]` | 批量跑 OCR，输出 `ocr-eval-*.json` |
| `npm run db:generate` | 改完 `server/db/schema.ts` 后生成迁移 |
| `npm run db:migrate` | 手动跑迁移（正常启动时自动跑） |
| `npm run seed` | 手动补种子（科目 / 预置标签 / 开发邀请码） |

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8787` | API 端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATABASE_PATH` | `./data/cuotiben.db` | SQLite 文件路径 |
| `UPLOAD_DIR` | `./data/uploads` | 本地上传目录 |
| `SESSION_SECRET` | `dev-secret-change-me` | Cookie 签名密钥，**生产必须换** |
| `DEV_INVITE_CODE` | `FAMILY` | 种子写入的开发邀请码 |
| `STORAGE_DRIVER` | `local` | `local` / `oss` |
| `OSS_REGION` | `oss-cn-beijing` | OSS 地域 |
| `OSS_BUCKET` | 空 | OSS Bucket |
| `OSS_ACCESS_KEY_ID` | 空 | OSS AccessKey |
| `OSS_ACCESS_KEY_SECRET` | 空 | OSS Secret |
| `OSS_ENDPOINT` | 空 | 自定义 endpoint，可空 |
| `OCR_PROVIDER` | `mock` | `mock` / `qwen`；填好 key 后改 `qwen` |
| `DASHSCOPE_API_KEY` | 空 | 阿里云百炼 API Key（北京地域） |
| `DASHSCOPE_BASE_URL` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | OpenAI 兼容地址 |
| `QWEN_OCR_MODEL` | `qwen3.5-ocr` | Qwen OCR 模型 |
| `QWEN_AI_MODEL` | `qwen3.8-flash` | 变式题生成模型 |
| `AI_PROVIDER` | `mock` | `mock` / `qwen`；填好 key 后可改 `qwen` |
| `PUBLIC_BASE_URL` | `http://localhost:5173` | 生成外链时使用 |

## 数据与上传

- SQLite 数据库在 `data/cuotiben.db`，迁移在 `server/db/migrate.ts`，启动时自动执行。
- 种子会写入语文/数学/英语三个科目、各维度预置标签、开发邀请码，全部幂等。
- 手写订正图通过 `POST /api/uploads/presign` 拿上传地址，再 `PUT` 到本地存储。
- 文件只能通过 `GET /files/*` 读取，要求登录且只能访问自己的 `u/<userId>/` 前缀；
  `data/` 本身不要配成静态目录对外暴露。
- `STORAGE_DRIVER=oss` 时使用 OSS Provider，需要配齐 `OSS_*`；本地自用保持 `local` 即可。

## API 约定

- 前缀 `/api`；成功 `{ ok: true, data }`，失败 `{ ok: false, error: { code, message } }`。
- 登录态是签名的 httpOnly Cookie `cb_session`，有效期 30 天。
- 所有业务查询都带 `userId`；未登录返回 401，越权统一返回 404（不泄露资源是否存在）。
- `GET /healthz` 用于探活。

## M1 范围

已做：

- 手机号 + 密码登录（首次登录即注册）、登出、前端路由守卫、登录限流
- 语文 / 数学 / 英语三科
- 手动新建错题（Markdown 题干）、编辑题干/科目/来源/标签、归档/恢复、软删除
- 预置标签只读；自定义标签新增、重命名、排序、停用/启用、删除
- 错题列表：按科目、关键词、标签、掌握状态、最近 7/30 天筛选，三种排序，显示题图缩略图
- 错题详情：手写答题区（笔/橡皮/橡皮大小、撤销/重做、清空、颜色预设+取色、粗细 1–20、缩放/平移/复位、手指开关、空白/横线/方格背景、全屏）
- 手写草稿每 3 秒自动存 IndexedDB，按题恢复，刷新/断网不丢未提交笔迹
- 每次订正上传一张手写图，人工标记「正确 / 错误」，记录时间、用时和备注；可删除误记记录
- 基础统计：错题数、订正次数、正确率、连续订正天数、按科目/标签拆分、近 30 天趋势
- 复习页：未订正、答错或超过 3 天未订正的错题
- 设置页：账号、存储用量、数据导出、注销账号
- PWA 图标与离线壳（workbox）
- AI 举一反三：Qwen / Mock 生成变式题，答案默认折叠；练习页手写作答 → 查看答案解析 → 自评对错并记录 `variant` 订正
- AI 讲题：围绕当前错题多轮追问
- AI 用量写入 `ai_usage`（模型、输入/输出 token）

未做（M2 / M3）：

- 自动模糊姓名、每题独立标签、旧原图生命周期清理
- 拍题 20 页真实试卷跑分（脚本已就绪，缺图片）
- 断网待上传队列、自动批改手写答案
- 支付 / 家长端 / 管理后台 / 商用多实例架构
- Pad 真机验收、生产部署与压测（部署配置见 `docs/deploy.md`）

## M2 拍题（Mock / Qwen）

- 列表页「拍」按钮 → 拍照/多选相册 → 压缩到长边 ≤ 2500px → 上传 → 创建拍题记录（clientKey 幂等，同一事务内入队）
- 拍题记录列表 `/captures`：多页拍题分别处理，逐页进入确认
- 后端 worker 调 `MockOcrProvider` 或 Qwen OCR，写入 `captures.result_json`
- 确认页可拖动/缩放/删除/补画框、合并上一题、拆分题框、补画/清空配图、改题干，顶部统一选科目和标签；框调整每 600ms 自动保存
- 确认页最多 20 题；框支持方向键移动、Shift+方向键缩放、Delete 删除；请求默认 30s 超时，轮询失败可手动重试
- 「批量入库」用 sharp 按最终框裁题图/配图（WebP + 缩略图），事务内批量建题；确认成功同步 capture 的科目与最终题干
- `OCR_PROVIDER=mock` 时用假数据；改 `qwen` 并填 `DASHSCOPE_API_KEY` 后走 `server/providers/qwen-ocr.ts`（OpenAI 兼容接口，`qwen3.5-ocr`），worker 与路由不用动
- 失败 3 次后进入 `failed`，可重试或转「手动框选」；原始处理响应保存在 `result_json.raw`
- 拍题接口有每用户限流；存储支持本地 / OSS Provider；详细部署见 `docs/deploy.md`

工程加固：worker 任务带 `userId` 且按归属查询；顶层与嵌套 bbox 统一 clamp；retry/状态更新在事务内；裁图只解码整页一次，事务失败会清理已写入的题图。

## Pad 人工检查清单

jsdom / Playwright 测不到手感和真实触摸，改动画布或样式后请在真机上过一遍：

1. **掌托**：默认只认笔和鼠标，手指不落笔；手掌压屏不应画出线。需要手指作画时再开「允许手指」。
2. **横竖屏**：旋转后画布自动重设尺寸，已有笔画不位移、不拉伸、不丢。
3. **延迟**：快速连笔时笔迹跟手，无明显断线或拖影（iPad Safari / 安卓 Chrome 各试一次）。
4. **断网**：笔迹每 3 秒自动存本地草稿，断网/刷新后应能恢复；但提交订正需要联网（要上传手写图），失败时应明确报错且草稿不丢。
5. **登录态**：Pad 上登录一次后长时间使用不掉线；退出后回登录页。
6. **拍题**：Pad 拍照/相册上传正常，EXIF 方向不歪；框拖动缩放跟手且不滚动页面；低置信框醒目；确认页刷新后调整仍在；断网时确认报错但不丢数据。

## 安全注意事项

- `SESSION_SECRET` 生产环境必须换成随机长串；泄漏等于可伪造任意会话。
- 生产用 `NODE_ENV=production` 启动时 Cookie 带 `secure`，必须走 HTTPS，反代要保留 Cookie。
- 邀请码已不再参与登录；旧邀请码表暂时保留用于兼容。公网使用时仍需密码和 HTTPS，避免手机号被冒用。
- 上传只接受 png/jpeg/webp、单张上限 10MB；文件名做了路径穿越校验。
- 越权返回 404；`data/` 与 `.env` 已在 `.gitignore`，不要提交。
- 这是自用阶段的单机 SQLite 架构；多实例部署前需要换成独立数据库和共享存储。

## 2026-12 迭代（基于错题本重构版）

- **外观**：Apple iOS 风格圆角 / 阴影 / 渐变；浅色、深色、跟随系统三种模式，顶栏可快速切换，「我的」里可手动选择并持久化。
- **信息架构**：顶栏只保留「错题本」「我的」；拍题记录、复习、统计、标签、主题、账号都收进「我的」。首页错题本卡片不再放拍题记录/复习/统计入口。
- **错题本设置**：每本错题本右上角「设置」可修改名称、科目、学段、年级、教材版本、封面和简介。
- **题型**：选择题（选项编辑 + 自动判分）、填空题（按空数生成输入框 + 自动判分）、主观题（手写/原题作答）。
- **拍题录入**：确认页可按 OCR 结果推断题型，可改题型、选项、空数、参考答案；上传前可用白色笔刷擦除原图手写痕迹。
- **AI 批改**：主观题可输入或语音转写答案，调用 Qwen 批改；选择题/填空题有参考答案时服务端自动判分。
- **答案与标签**：详情页可拍答案并显示/隐藏；标签改为在题目内点击弹框选择，弹框内可搜索、新增标签。
- **学习记录**：历史答题默认折叠可展开；新增复述讲题、学习总结、录音存 OSS、浏览器语音转文字；举一反三迁移到独立页面。
- **音频上传**：支持 `audio/webm`、`audio/mp4`、`audio/mpeg`、`audio/wav`、`audio/ogg`，本地存储与 OSS 均可。
- **教材章节**：沿用现有 92 册教材目录库，创建错题本时自动带入人教版语文/数学等单元。

> 录音和浏览器语音识别需要 HTTPS（或 localhost）。用公网 HTTP IP 部署时麦克风会被浏览器拦截，正式使用请尽快配 HTTPS。
