# 错题本迭代：iOS 视觉 / 题型 / AI 批改 / 语音讲题

日期：2026-12-03
状态：已实现并部署

## 1. 背景

线上版本已经是错题本重构版（错题本、教材章节、P1 + P3/P4）。本次迭代在该版本上增加：

1. iOS 风格视觉与浅色/深色/跟随系统主题。
2. 信息架构调整：顶栏只留「错题本」「我的」，拍题记录/复习/统计移入「我的」。
3. 每本错题本右上角设置，可修改科目、学段、年级、教材版本等。
4. 题目类型：选择题、填空题、主观题；选择题/填空题自动判分。
5. AI 批改：文本或手写图交给 Qwen 批改。
6. 标签弹框：题目内点击标签打开全部标签，可搜索、新增。
7. 拍答案显示/隐藏、历史答题折叠、复述讲题与总结、语音转文字、录音存 OSS。
8. 举一反三独立页面。
9. 拍题前擦除原图手写痕迹；OCR 结果按题型推断。

## 2. 数据模型

questions 新增：

- `question_type`：choice / fill / subjective，默认 subjective。
- `options_json`：选择题选项。
- `blank_count`：填空题空数。
- `retell_md`、`summary_md`、`retell_audio_key`：复述、总结、录音。
- `ai_grade_json`：最近一次 AI 批改结果。

沿用现有字段：

- `answer_text`：正确答案文字；选择题存选项标签，填空题多空用 `||` 分隔。
- `answer_key`：正确答案图片 key。

attempts 新增：

- `answer_text`：学生选择/填空/文本答案。
- `audio_key`、`transcript`：答题录音与转写。
- `grade_source`：manual / auto / ai。
- `ai_feedback`：AI 批改反馈。

## 3. API

- `POST/PATCH /api/questions` 接受题型、选项、空数、复述、总结、录音字段。
- `POST /api/questions/:id/ai-grade`：`{ answerText?, imageKey? }`，返回 `{ result, feedback, model }`，写 `ai_usage`，并更新题目 `ai_grade_json`。
- `POST /api/attempts` 接受 `answerText`、`audioKey`、`transcript`、`gradeSource`、`aiFeedback`；选择题/填空题存在 `answer_text` 时服务端覆盖判分。
- `PATCH /api/notebooks/:id` 支持修改 subjectId、stage。
- `POST /api/uploads/presign` 支持 `answer` / `audio` purpose 和音频 MIME。
- `GET /files/*` 正确返回音频 Content-Type。

## 4. 前端

- `stores/theme.ts` + CSS 变量：system / light / dark。
- `TagPickerModal.vue`：标签弹框，支持搜索、多选、内联新增。
- `AudioRecorder.vue`：录音、上传、播放、Web Speech 语音转写。
- `ImageEraser.vue`：白色笔刷擦除原图手写。
- `VariantsPage.vue`：举一反三独立页。
- `QuestionCorrectPage.vue`：按题型渲染选择/填空/主观答题区，AI 批改。
- `QuestionDetailPage.vue`：标签弹框、答案显示/隐藏、历史答题折叠、复述/总结/录音。
- `NotebookDetailPage.vue`：错题本设置弹框。
- `SettingsPage.vue`：「我的」，主题、拍题记录、复习、统计、标签、账号。

## 5. 部署

- 迁移：`server/db/migrations/0003_wise_wilson_fisk.sql`，启动时自动执行。
- 打包必须包含 `server/db/data/curriculum.json`（`.gitignore` 的 `data/` 会忽略，需 `git add -f`）。
- 服务器先备份代码与数据库，再上传解压、`pm2 restart cuotiben`、`curl /healthz`。
- 音频/语音需要 HTTPS；当前 HTTP IP 部署仅保证功能可加载。
EOF
git add -f server/db/data/curriculum.json && echo added