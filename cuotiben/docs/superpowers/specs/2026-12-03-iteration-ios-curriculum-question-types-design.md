# 错题本迭代：iOS 视觉 / 教材章节 / 题型结构化 / 语音讲题

日期：2026-12-03
状态：用户已授权按 1→2→3→4 顺序直接实现并部署

## 1. 范围

按四批交付，但共享一次数据迁移和一套组件基础：

1. 视觉主题 + 信息架构
   - Apple iOS 风格：更大圆角、柔和阴影、渐变、分组列表、分段控件。
   - 浅色 / 深色 / 跟随系统三种模式，localStorage 持久化，设置页可切换。
   - 顶栏只保留「错题」「我的」；首页移除拍题记录、复习、统计入口。
   - 「设置」改为「我的」，拍题记录、复习、统计、标签管理、主题、账号都放进「我的」。
   - 首页右上角加设置按钮，打开筛选面板，可重置科目、年级、学期、单元。
2. 教材章节
   - 新增 `shared/curriculum.ts`，内置人教版（六三制）语文、数学 1–6 年级上下册单元名。
   - 题目新增 `grade`、`term`、`unitName` 字段；列表、录入、拍题确认、详情都可选。
   - 教材目录以常见人教版目录为准，语文 1–2 年级参考 2024 统编版，数学使用人教版经典单元；如学校版本不同，仍可用自定义标签补充。
3. 题目结构化与智能录入
   - 题型：`choice` 选择题、`fill` 填空题、`subjective` 主观题。
   - 选择题：选项 A/B/C/D 可编辑，答题区点选选项，服务端按 `answerKey` 自动判分。
   - 填空题：可设置空数 1–10，答题区生成对应输入框，服务端按 `||` 分隔的答案自动判分。
   - 主观题：保留手写白板；可输入/语音转写答案后调用 AI 批改。
   - 拍题确认页按 OCR 的选项/下划线自动推断题型，可手动改题型、空数、选项、答案。
   - 原图擦除：拍题上传前提供「擦除」画布，用白色笔刷覆盖手写痕迹后重新导出图片。
   - 拍答案：详情页上传答案图片；有答案图时显示「显示答案 / 隐藏答案」。
   - 标签移入题目详情：点标签打开弹框，弹框内可选择全部标签并新增自定义标签。
   - AI 批改：文本答案或手写图交给 Qwen；结果写入题目 `lastAiGradeJson`，可一键记录为正确/错误。
4. 学习记录与讲题
   - 「订正记录」改名「历史答题」，默认折叠，可显示/隐藏。
   - 复述讲题：文本 + 浏览器语音识别（Web Speech API）+ 录音上传 OSS。
   - 学习总结：文本保存到题目。
   - 举一反三独立页 `/questions/:id/variants`，详情页只留入口。
   - 音频上传支持 `audio/webm`、`audio/mp4`、`audio/mpeg`、`audio/wav`、`audio/ogg`。

## 2. 数据模型

### questions 新增列

| 列 | 类型 | 说明 |
|---|---|---|
| question_type | text | choice / fill / subjective，默认 subjective |
| options_json | json | 选择题选项 `{label,textMd}[]` |
| blank_count | integer | 填空题空数，默认 0 |
| answer_key | text | 正确答案；填空多空用 `||` 分隔 |
| answer_image_key | text | 答案图片 key |
| grade | integer | 1–6 |
| term | integer | 1 上册 / 2 下册 |
| unit_name | text | 单元名 |
| retell_md | text | 复述讲题文本 |
| summary_md | text | 学习总结 |
| retell_audio_key | text | 复述录音 key |
| last_ai_grade_json | json | 最近一次 AI 批改结果 |

### attempts 新增列

| 列 | 类型 | 说明 |
|---|---|---|
| answer_text | text | 选择题标签 / 填空答案 / 主观题文本 |
| audio_key | text | 答题录音 |
| transcript | text | 语音转写 |
| grade_source | text | manual / auto / ai，默认 manual |
| ai_feedback | text | AI 批改反馈 |

### 兼容性

- 全部新列可空或有默认值，旧数据无需回填。
- SQLite 迁移使用 `ALTER TABLE ADD COLUMN`，启动时自动执行。
- 旧题默认主观题，历史订正记录默认 manual。

## 3. API 变更

- `POST/PATCH /api/questions` 接受新增字段；列表支持 `grade`、`term`、`unit` 筛选。
- `POST /api/questions/:id/ai-grade`：`{ answerText?, imageKey? }`，返回 `{ result, feedback, model }`，写 `ai_usage`。
- `POST/PATCH /api/questions/:id` 可保存复述、总结、答案图。
- `POST /api/attempts` 接受 `answerText`、`audioKey`、`transcript`；选择/填空且存在答案时服务端覆盖判分。
- `POST /api/uploads/presign` 允许 audio MIME 和 `answer`/`audio` purpose。
- `GET /files/*` 正确返回音频 Content-Type。

## 4. 前端组件

- `stores/theme.ts` + CSS 变量：`system` / `light` / `dark`。
- `components/TagPickerModal.vue`：标签弹框，支持搜索、多选、内联新增。
- `components/AudioRecorder.vue`：录音、播放、上传、语音转写。
- `components/QuestionAnswer.vue`：按题型渲染答题区（选择/填空/主观 + AI 批改）。
- `pages/VariantsPage.vue`：举一反三独立页。
- `pages/QuestionDetailPage.vue` 重构：题目/标签弹框/题型答题/AI 批改/拍答案/复述/总结/历史答题折叠。
- `pages/QuestionNewPage.vue` 重构：题型、选项、空数、答案、年级/学期/单元。
- `pages/SettingsPage.vue` 改为「我的」：入口卡片、主题切换、标签管理、账号。
- `pages/QuestionListPage.vue`：设置按钮 + 筛选 sheet。
- `pages/CaptureReviewPage.vue`：题型/选项/空数/答案、年级/学期/单元、标签弹框。
- `pages/CaptureNewPage.vue`：上传前擦除手写。

## 5. 非目标 / 风险

- 不接入图像修复模型；「擦除手写」是白色笔刷手工覆盖。
- 人教版单元目录为内置数据，不保证与每一本 2024 新版逐字一致；可在标签中补充。
- 语音转文字依赖浏览器 Web Speech API；不支持时退化为录音 + 手输。
- AI 批改手写图依赖 Qwen 多模态能力；失败时提示改用文本答案。

## 6. 验证与部署

- `npm run typecheck`、`npm test`、`npm run build`。
- 本地启动检查主题、题型、拍题确认、语音上传。
- 部署前创建本地 git tag/分支 `backup/cuotiben-pre-iteration-2026-12-03`（已创建）。
- 服务器端先备份 `/srv/cuotiben`，再上传新包、`npm ci`、`pm2 restart cuotiben`、`curl /healthz`。
