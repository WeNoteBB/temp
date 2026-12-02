<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { compressImage } from "@/lib/image";
import { newId } from "@/lib/id";
import { listUnits } from "@shared/curriculum";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import AttemptTimeline from "@/components/AttemptTimeline.vue";
import TagPickerModal from "@/components/TagPickerModal.vue";
import AudioRecorder from "@/components/AudioRecorder.vue";
import type {
  AiGrade,
  Attempt,
  Question,
  QuestionOption,
  QuestionType,
  Subject,
  SubjectCode,
  Tag
} from "@shared/types";

interface CanvasExposed {
  toBlob(): Promise<Blob | null>;
  clear(): void;
  isEmpty(): boolean;
}

const route = useRoute();
const router = useRouter();
const question = ref<Question | null>(null);
const attempts = ref<Attempt[]>([]);
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const loading = ref(true);
const submitting = ref(false);
const uploadingAnswer = ref(false);
const aiGrading = ref(false);
const savingEdit = ref(false);
const savingRetell = ref(false);
const editing = ref(false);
const tagModalOpen = ref(false);
const showHistory = ref(false);
const showAnswerImage = ref(false);
const error = ref("");
const message = ref("");
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());
const typedAnswer = ref("");
const note = ref("");
const selectedOption = ref("");
const answerBlanks = ref<string[]>([]);
const aiFeedback = ref("");
const retellMd = ref("");
const summaryMd = ref("");
const retellAudioKey = ref<string | null>(null);

const editForm = reactive({
  subjectId: null as number | null,
  stemMd: "",
  source: "",
  tagIds: [] as string[],
  questionType: "subjective" as QuestionType,
  options: [] as QuestionOption[],
  blankCount: 0,
  blankAnswers: [] as string[],
  answerKey: "",
  grade: null as number | null,
  term: 1 as number | null,
  unitName: ""
});

const TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: "choice", label: "选择题" },
  { value: "fill", label: "填空题" },
  { value: "subjective", label: "主观题" }
];

const TYPE_LABEL: Record<string, string> = {
  choice: "选择题",
  fill: "填空题",
  subjective: "主观题"
};

const id = computed(() => String(route.params.id));
const subject = computed(() => subjects.value.find((s) => s.id === question.value?.subjectId));
const subjectCode = computed<SubjectCode>(() => subject.value?.code ?? "chinese");
const gradeUnits = computed(() => listUnits(subjectCode.value, editForm.grade, editForm.term as 1 | 2 | null));
const selectedTags = computed(() => tags.value.filter((tag) => editForm.tagIds.includes(tag.id)));
const displayTags = computed(() =>
  (question.value?.tags ?? []).filter((tag) => tag.active)
);
const answerImageKey = computed(() => question.value?.answerImageKey ?? null);
const canSubmitChoice = computed(() => Boolean(selectedOption.value));
const canSubmitFill = computed(() => answerBlanks.value.some((item) => item.trim()));

function syncEditForm(current: Question) {
  editForm.subjectId = current.subjectId;
  editForm.stemMd = current.stemMd;
  editForm.source = current.source ?? "";
  editForm.tagIds = current.tags.filter((tag) => tag.active).map((tag) => tag.id);
  editForm.questionType = current.questionType;
  editForm.options = (current.options ?? []).map((item) => ({ ...item }));
  editForm.blankCount = current.blankCount;
  editForm.blankAnswers = current.answerKey?.split("||") ?? [];
  editForm.answerKey = current.answerKey ?? "";
  editForm.grade = current.grade;
  editForm.term = (current.term as 1 | 2 | null) ?? 1;
  editForm.unitName = current.unitName ?? "";
}

function syncRetell(current: Question) {
  retellMd.value = current.retellMd ?? "";
  summaryMd.value = current.summaryMd ?? "";
  retellAudioKey.value = current.retellAudioKey;
  aiFeedback.value = current.aiGrade?.feedback ?? "";
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, a, s, t] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Attempt[]>(`/attempts?targetType=question&targetId=${id.value}`),
      api.get<Subject[]>("/subjects"),
      api.get<Tag[]>("/tags")
    ]);
    question.value = q;
    attempts.value = a;
    subjects.value = s;
    tags.value = t;
    syncEditForm(q);
    syncRetell(q);
    answerBlanks.value = Array.from({ length: Math.max(1, q.blankCount) }, () => "");
    startedAt.value = Date.now();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function startEdit() {
  if (!question.value) return;
  editing.value = true;
  error.value = "";
  syncEditForm(question.value);
}

function cancelEdit() {
  editing.value = false;
  error.value = "";
}

watch(
  () => editForm.blankCount,
  (count) => {
    const size = Math.max(0, Math.min(20, Math.round(count || 0)));
    editForm.blankCount = size;
    editForm.blankAnswers = Array.from(
      { length: size },
      (_, index) => editForm.blankAnswers[index] ?? ""
    );
  }
);

watch(
  () => editForm.subjectId,
  () => {
    editForm.unitName = "";
  }
);

function addEditOption() {
  if (editForm.options.length >= 10) return;
  const label = String.fromCharCode(65 + editForm.options.length);
  editForm.options.push({ label, textMd: "" });
}

function removeEditOption(index: number) {
  if (editForm.options.length <= 2) return;
  editForm.options.splice(index, 1);
  editForm.options.forEach((option, i) => {
    option.label = String.fromCharCode(65 + i);
  });
}

function onTagCreated(tag: Tag) {
  tags.value = [...tags.value, tag];
}

async function saveEdit() {
  if (!question.value || !editForm.subjectId) return;
  if (!editForm.stemMd.trim()) {
    error.value = "题干不能为空";
    return;
  }
  savingEdit.value = true;
  error.value = "";
  try {
    const options =
      editForm.questionType === "choice"
        ? editForm.options.filter((option) => option.textMd.trim())
        : null;
    const answerKey =
      editForm.questionType === "choice"
        ? editForm.answerKey.trim() || null
        : editForm.questionType === "fill"
          ? editForm.blankAnswers.map((item) => item.trim()).join("||")
          : editForm.answerKey.trim() || null;
    const updated = await api.patch<Question>(`/questions/${question.value.id}`, {
      subjectId: editForm.subjectId,
      stemMd: editForm.stemMd,
      source: editForm.source.trim() || null,
      tagIds: editForm.tagIds,
      questionType: editForm.questionType,
      options,
      blankCount: editForm.questionType === "fill" ? editForm.blankCount : 0,
      answerKey,
      grade: editForm.grade,
      term: editForm.term,
      unitName: editForm.unitName || null
    });
    question.value = updated;
    editing.value = false;
    message.value = "已保存";
    answerBlanks.value = Array.from({ length: Math.max(1, updated.blankCount) }, () => "");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    savingEdit.value = false;
  }
}

async function saveTags(next: string[]) {
  if (!question.value) return;
  editForm.tagIds = next;
  try {
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, { tagIds: next });
    message.value = "标签已更新";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "标签保存失败";
  }
}

function compareChoice(): "correct" | "wrong" | null {
  if (!question.value?.answerKey) return null;
  return question.value.answerKey.trim().toLowerCase() === selectedOption.value.toLowerCase()
    ? "correct"
    : "wrong";
}

function compareFill(): "correct" | "wrong" | null {
  if (!question.value?.answerKey) return null;
  const expected = question.value.answerKey.split("||").map((item) => item.trim().toLowerCase());
  const actual = answerBlanks.value.map((item) => item.trim().toLowerCase());
  if (actual.length !== expected.length) return "wrong";
  return expected.every((item, index) => item === actual[index]) ? "correct" : "wrong";
}

async function submitChoice(selfResult?: "correct" | "wrong") {
  if (!question.value || !selectedOption.value) return;
  const auto = compareChoice();
  if (!auto && !selfResult) return;
  await createAttempt({
    result: auto ?? selfResult ?? "correct",
    answerText: selectedOption.value,
    gradeSource: auto ? "auto" : "manual"
  });
  selectedOption.value = "";
}

async function submitFill(selfResult?: "correct" | "wrong") {
  if (!question.value) return;
  const auto = compareFill();
  if (!auto && !selfResult) return;
  await createAttempt({
    result: auto ?? selfResult ?? "correct",
    answerText: answerBlanks.value.map((item) => item.trim()).join("||"),
    gradeSource: auto ? "auto" : "manual"
  });
  answerBlanks.value = answerBlanks.value.map(() => "");
}

async function createAttempt(payload: {
  result: "correct" | "wrong";
  answerText?: string | null;
  gradeSource?: "manual" | "auto" | "ai";
  imageKey?: string | null;
  note?: string | null;
}) {
  if (!question.value) return;
  submitting.value = true;
  error.value = "";
  try {
    await api.post<Attempt>("/attempts", {
      targetType: "question",
      targetId: question.value.id,
      result: payload.result,
      imageKey: payload.imageKey ?? null,
      durationMs: Date.now() - startedAt.value,
      note: payload.note ?? (note.value.trim() || null),
      answerText: payload.answerText ?? null,
      transcript: typedAnswer.value.trim() || null,
      gradeSource: payload.gradeSource ?? "manual",
      aiFeedback: payload.gradeSource === "ai" ? aiFeedback.value || null : null,
      idempotencyKey: newId()
    });
    note.value = "";
    message.value = payload.result === "correct" ? "已记录：正确" : "已记录：错误";
    await load();
    showHistory.value = true;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    submitting.value = false;
  }
}

async function recordSubjective(result: "correct" | "wrong") {
  if (!question.value || !canvas.value) return;
  let imageKey: string | null = null;
  try {
    if (!canvas.value.isEmpty()) {
      const blob = await canvas.value.toBlob();
      if (blob) imageKey = await uploadImage(blob, "attempt");
    }
    await createAttempt({
      result,
      answerText: typedAnswer.value.trim() || null,
      gradeSource: aiFeedback.value ? "ai" : "manual",
      imageKey
    });
    canvas.value.clear();
    typedAnswer.value = "";
    aiFeedback.value = "";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "提交失败";
  }
}

async function runAiGrade() {
  if (!question.value) return;
  aiGrading.value = true;
  error.value = "";
  aiFeedback.value = "";
  try {
    let imageKey: string | null = null;
    if (canvas.value && !canvas.value.isEmpty()) {
      const blob = await canvas.value.toBlob();
      if (blob) imageKey = await uploadImage(blob, "attempt");
    }
    if (!typedAnswer.value.trim() && !imageKey) {
      error.value = "先在答题区写点东西，或输入答案后再让 AI 批改";
      return;
    }
    const grade = await api.post<AiGrade>(
      `/questions/${question.value.id}/ai-grade`,
      { answerText: typedAnswer.value.trim() || undefined, imageKey: imageKey ?? undefined },
      90_000
    );
    aiFeedback.value = grade.feedback;
    if (question.value) question.value.aiGrade = grade;
    message.value = `AI 批改：${grade.result === "correct" ? "正确" : grade.result === "wrong" ? "错误" : "部分正确"}`;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "AI 批改失败，请重试";
  } finally {
    aiGrading.value = false;
  }
}

async function onAnswerFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !question.value) return;
  uploadingAnswer.value = true;
  error.value = "";
  try {
    const blob = await compressImage(file, { maxEdge: 2000 });
    const key = await uploadImage(blob, "answer");
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, {
      answerImageKey: key
    });
    showAnswerImage.value = true;
    message.value = "答案已上传";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "答案上传失败";
  } finally {
    uploadingAnswer.value = false;
    input.value = "";
  }
}

async function onAssetFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !question.value) return;
  error.value = "";
  try {
    const blob = await compressImage(file, { maxEdge: 2000 });
    const ossKey = await uploadImage(blob, "asset");
    await api.post(`/questions/${question.value.id}/assets`, { kind: "figure", ossKey });
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "配图上传失败";
  } finally {
    input.value = "";
  }
}

async function removeAsset(assetId: string) {
  if (!question.value) return;
  if (!window.confirm("删除这张配图？")) return;
  try {
    await api.del(`/questions/${question.value.id}/assets/${assetId}`);
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除配图失败";
  }
}

async function removeAnswerImage() {
  if (!question.value) return;
  try {
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, {
      answerImageKey: null
    });
    showAnswerImage.value = false;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

async function saveRetell() {
  if (!question.value) return;
  savingRetell.value = true;
  error.value = "";
  try {
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, {
      retellMd: retellMd.value.trim() || null,
      summaryMd: summaryMd.value.trim() || null,
      retellAudioKey: retellAudioKey.value
    });
    message.value = "复述与总结已保存";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    savingRetell.value = false;
  }
}

function appendTranscript(text: string) {
  retellMd.value = [retellMd.value, text].filter(Boolean).join("\n");
}

async function removeAttempt(attemptId: string) {
  if (!window.confirm("删除这条历史答题记录？")) return;
  try {
    await api.del(`/attempts/${attemptId}`);
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

async function toggleArchive() {
  if (!question.value) return;
  const archive = question.value.status === "active";
  try {
    question.value = await api.post<Question>(
      `/questions/${question.value.id}/${archive ? "archive" : "restore"}`
    );
    message.value = archive ? "已归档" : "已恢复";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "操作失败";
  }
}

async function removeQuestion() {
  if (!question.value) return;
  if (!window.confirm("确定删除这道错题？")) return;
  try {
    await api.del(`/questions/${question.value.id}`);
    router.push("/");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>错题详情</h1>
      <span v-if="question" class="badge">{{ subject?.name ?? "未分类" }}</span>
      <span v-if="question" class="badge">{{ TYPE_LABEL[question.questionType] }}</span>
      <span v-if="question?.grade" class="badge">
        {{ question.grade }} 年级{{ question.term === 2 ? "下" : "上" }}
        <template v-if="question.unitName"> · {{ question.unitName }}</template>
      </span>
      <span v-if="question?.status === 'archived'" class="badge">已归档</span>
      <div class="spacer" />
      <button v-if="!editing" class="btn ghost small" type="button" @click="startEdit">编辑</button>
      <button v-if="question" class="btn ghost small" type="button" @click="toggleArchive">
        {{ question.status === "active" ? "归档" : "恢复" }}
      </button>
      <button class="btn danger small" type="button" @click="removeQuestion">删除</button>
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>

    <template v-else-if="question">
      <div class="detail-layout">
        <div class="pane">
          <div class="pane-head">
            <h2>题目</h2>
          </div>

          <form v-if="editing" class="edit-form" @submit.prevent="saveEdit">
            <div class="curriculum-row">
              <label class="field">
                <span>科目</span>
                <select v-model.number="editForm.subjectId">
                  <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
                </select>
              </label>
              <label class="field">
                <span>年级</span>
                <select v-model.number="editForm.grade">
                  <option :value="null">不指定</option>
                  <option v-for="grade in [1, 2, 3, 4, 5, 6]" :key="grade" :value="grade">
                    {{ grade }} 年级
                  </option>
                </select>
              </label>
              <label class="field unit-field">
                <span>单元</span>
                <select v-model="editForm.unitName" :disabled="!editForm.grade">
                  <option value="">不指定</option>
                  <option v-for="unit in gradeUnits" :key="unit" :value="unit">{{ unit }}</option>
                </select>
              </label>
            </div>

            <div class="field">
              <span>题型</span>
              <div class="segmented">
                <button
                  v-for="item in TYPE_OPTIONS"
                  :key="item.value"
                  type="button"
                  :class="{ active: editForm.questionType === item.value }"
                  @click="editForm.questionType = item.value"
                >
                  {{ item.label }}
                </button>
              </div>
            </div>

            <label class="field">
              <span>题干（支持 Markdown / LaTeX）</span>
              <textarea v-model="editForm.stemMd" rows="8" />
            </label>

            <template v-if="editForm.questionType === 'choice'">
              <div class="field">
                <span>选项</span>
                <div class="option-list">
                  <div v-for="(option, index) in editForm.options" :key="index" style="display: flex; gap: 8px">
                    <span class="option-label" style="margin-top: 4px">{{ option.label }}</span>
                    <input v-model="option.textMd" class="blank-input" :placeholder="`选项 ${option.label}`" />
                    <button class="btn ghost small" type="button" style="flex: none" @click="removeEditOption(index)">
                      删除
                    </button>
                  </div>
                </div>
                <button class="btn ghost small" type="button" style="align-self: flex-start" @click="addEditOption">
                  + 添加选项
                </button>
              </div>
              <label class="field">
                <span>正确答案</span>
                <select v-model="editForm.answerKey" class="blank-input">
                  <option value="">暂不设置</option>
                  <option v-for="option in editForm.options" :key="option.label" :value="option.label">
                    {{ option.label }}
                  </option>
                </select>
              </label>
            </template>

            <template v-else-if="editForm.questionType === 'fill'">
              <label class="field">
                <span>空格数量</span>
                <input v-model.number="editForm.blankCount" type="number" min="1" max="20" />
              </label>
              <div class="field">
                <span>参考答案（每个空一行）</span>
                <div class="blank-list">
                  <input
                    v-for="(_, index) in editForm.blankAnswers"
                    :key="index"
                    v-model="editForm.blankAnswers[index]"
                    class="blank-input"
                    :placeholder="`第 ${index + 1} 空的答案`"
                  />
                </div>
              </div>
            </template>

            <label v-else class="field">
              <span>参考答案（可选）</span>
              <textarea v-model="editForm.answerKey" rows="3" />
            </label>

            <div class="curriculum-row">
              <label class="field">
                <span>学期</span>
                <select v-model.number="editForm.term">
                  <option :value="1">上册</option>
                  <option :value="2">下册</option>
                </select>
              </label>
              <label class="field">
                <span>来源</span>
                <input v-model="editForm.source" placeholder="教材 / 试卷 / 作业" />
              </label>
            </div>

            <div class="field">
              <span>标签</span>
              <button class="tag-trigger" type="button" @click="tagModalOpen = true">
                <template v-if="selectedTags.length">
                  <span v-for="tag in selectedTags" :key="tag.id" class="tag-chip">{{ tag.name }}</span>
                </template>
                <span v-else class="placeholder">点击选择标签，可搜索或新增</span>
                <span class="spacer" style="flex: 1" />
                <span class="muted small">›</span>
              </button>
            </div>

            <div class="form-actions">
              <button class="btn ghost" type="button" @click="cancelEdit">取消</button>
              <button class="btn primary" type="submit" :disabled="savingEdit">
                {{ savingEdit ? "保存中…" : "保存" }}
              </button>
            </div>
          </form>

          <template v-else>
            <MarkdownView :source="question.stemMd" />
            <div v-if="question.options?.length" class="option-list" style="margin-top: 14px">
              <div v-for="option in question.options" :key="option.label" class="option-row">
                <span class="option-label">{{ option.label }}</span>
                <span>{{ option.textMd }}</span>
              </div>
            </div>
            <div v-if="question.assets.length" class="asset-grid">
              <div v-for="asset in question.assets" :key="asset.id" class="asset-item">
                <img :src="`/files/${asset.ossKey}`" :alt="asset.kind" />
                <button
                  v-if="question.status === 'active'"
                  class="btn danger small asset-remove"
                  type="button"
                  @click="removeAsset(asset.id)"
                >
                  删除
                </button>
              </div>
            </div>

            <label
              v-if="question.status === 'active'"
              class="btn ghost small asset-upload"
              style="margin-top: 10px"
            >
              添加配图
              <input type="file" accept="image/*" @change="onAssetFile" />
            </label>

            <button class="tag-trigger" type="button" style="margin-top: 14px; width: 100%" @click="tagModalOpen = true">
              <template v-if="displayTags.length">
                <span v-for="tag in displayTags" :key="tag.id" class="tag-chip">{{ tag.name }}</span>
              </template>
              <span v-else class="placeholder">添加标签</span>
              <span class="spacer" style="flex: 1" />
              <span class="muted small">管理 ›</span>
            </button>

            <p class="muted small" style="margin-top: 12px">
              错误 {{ question.wrongCount }} 次 · 答题 {{ question.attemptCount }} 次
              <span v-if="question.source"> · 来源：{{ question.source }}</span>
            </p>
          </template>
        </div>

        <div class="pane">
          <div class="pane-head">
            <h2>答题区</h2>
            <span class="spacer" />
            <span class="badge">{{ TYPE_LABEL[question.questionType] }}</span>
          </div>

          <template v-if="question.status === 'active'">
            <template v-if="question.questionType === 'choice'">
              <div class="option-list">
                <button
                  v-for="option in question.options ?? []"
                  :key="option.label"
                  class="option-row"
                  :class="{ selected: selectedOption === option.label }"
                  type="button"
                  @click="selectedOption = option.label"
                >
                  <span class="option-label">{{ option.label }}</span>
                  <span>{{ option.textMd }}</span>
                </button>
              </div>
              <div v-if="question.answerKey" class="result-row">
                <button class="btn primary" type="button" :disabled="!canSubmitChoice || submitting" @click="submitChoice()">
                  {{ submitting ? "提交中…" : "提交答案" }}
                </button>
              </div>
              <div v-else class="result-row">
                <button class="btn success" type="button" :disabled="!canSubmitChoice || submitting" @click="submitChoice('correct')">
                  自评正确
                </button>
                <button class="btn danger" type="button" :disabled="!canSubmitChoice || submitting" @click="submitChoice('wrong')">
                  自评错误
                </button>
              </div>
              <p v-if="question.answerKey" class="muted small">已设置标准答案，提交后自动判分。</p>
            </template>

            <template v-else-if="question.questionType === 'fill'">
              <div class="blank-list">
                <input
                  v-for="(_, index) in answerBlanks"
                  :key="index"
                  v-model="answerBlanks[index]"
                  class="blank-input"
                  :placeholder="`第 ${index + 1} 空`"
                />
              </div>
              <div v-if="question.answerKey" class="result-row">
                <button class="btn primary" type="button" :disabled="!canSubmitFill || submitting" @click="submitFill()">
                  {{ submitting ? "提交中…" : "提交答案" }}
                </button>
              </div>
              <div v-else class="result-row">
                <button class="btn success" type="button" :disabled="!canSubmitFill || submitting" @click="submitFill('correct')">
                  自评正确
                </button>
                <button class="btn danger" type="button" :disabled="!canSubmitFill || submitting" @click="submitFill('wrong')">
                  自评错误
                </button>
              </div>
            </template>

            <template v-else>
              <HandwritingCanvas ref="canvas" :question-id="question.id" />
              <label class="field" style="margin-top: 12px">
                <span>答案 / 思路（可语音转写，AI 批改用）</span>
                <textarea v-model="typedAnswer" rows="3" placeholder="可以手写，也可以输入或语音转文字" />
              </label>
              <div class="answer-toolbar" style="margin-top: 10px">
                <button class="btn small" type="button" :disabled="aiGrading" @click="runAiGrade">
                  {{ aiGrading ? "AI 批改中…" : "AI 批改" }}
                </button>
                <span v-if="question.aiGrade" class="grade-pill" :class="question.aiGrade.result">
                  AI：{{ question.aiGrade.result === "correct" ? "正确" : question.aiGrade.result === "wrong" ? "错误" : "部分正确" }}
                </span>
              </div>
              <div v-if="aiFeedback" class="hint-card" style="margin-top: 10px">
                {{ aiFeedback }}
              </div>
            </template>

            <label class="field" style="margin-top: 12px">
              <span>备注（可选）</span>
              <input v-model="note" placeholder="例如：错在移项没变号" maxlength="200" />
            </label>

            <div v-if="question.questionType === 'subjective'" class="result-row">
              <button class="btn success" type="button" :disabled="submitting" @click="recordSubjective('correct')">
                本次订正：正确
              </button>
              <button class="btn danger" type="button" :disabled="submitting" @click="recordSubjective('wrong')">
                本次订正：错误
              </button>
            </div>
            <p v-if="message" class="muted small">{{ message }}</p>
          </template>
          <p v-else class="muted">这道题已归档，恢复后才能继续订正。</p>

          <div class="pane-head" style="margin-top: 20px">
            <h2>答案</h2>
            <span class="spacer" />
            <label v-if="question.status === 'active'" class="btn ghost small">
              {{ uploadingAnswer ? "上传中…" : answerImageKey ? "重拍答案" : "拍答案" }}
              <input type="file" accept="image/*" capture="environment" hidden @change="onAnswerFile" />
            </label>
            <button
              v-if="answerImageKey"
              class="btn small"
              type="button"
              @click="showAnswerImage = !showAnswerImage"
            >
              {{ showAnswerImage ? "隐藏答案" : "显示答案" }}
            </button>
            <button v-if="answerImageKey" class="btn ghost small" type="button" @click="removeAnswerImage">
              删除
            </button>
          </div>
          <img
            v-if="answerImageKey && showAnswerImage"
            class="answer-media"
            :src="`/files/${answerImageKey}`"
            alt="答案"
          />
          <p v-else-if="!answerImageKey" class="muted small">还没有拍答案，可以先自己作答再对照。</p>
        </div>
      </div>

      <div class="pane" style="margin-top: 16px">
        <div class="pane-head">
          <h2>复述讲题与总结</h2>
          <span class="spacer" />
          <button class="btn primary small" type="button" :disabled="savingRetell" @click="saveRetell">
            {{ savingRetell ? "保存中…" : "保存" }}
          </button>
        </div>
        <div class="retell-grid">
          <div class="field">
            <span>复述讲题</span>
            <textarea v-model="retellMd" rows="5" placeholder="用自己的话讲一遍这道题" />
            <AudioRecorder
              v-model="retellAudioKey"
              style="margin-top: 8px"
              @transcript="appendTranscript"
            />
          </div>
          <label class="field">
            <span>学习总结</span>
            <textarea v-model="summaryMd" rows="5" placeholder="这道题教会了我什么？下次注意什么？" />
          </label>
        </div>
      </div>

      <div class="pane" style="margin-top: 16px">
        <div class="pane-head">
          <h2>历史答题</h2>
          <span class="spacer" />
          <button class="collapse-toggle" :class="{ open: showHistory }" type="button" @click="showHistory = !showHistory">
            <span class="chevron">›</span>
            {{ showHistory ? "隐藏" : `显示（${attempts.length}）` }}
          </button>
        </div>
        <AttemptTimeline v-if="showHistory" :attempts="attempts" @remove="removeAttempt" />
        <p v-else class="muted small">共 {{ attempts.length }} 条记录，点击「显示」查看。</p>
      </div>

      <div class="pane" style="margin-top: 16px">
        <div class="pane-head">
          <h2>举一反三</h2>
          <span class="spacer" />
          <router-link class="btn primary small" :to="`/questions/${question.id}/variants`">
            进入练习
          </router-link>
        </div>
        <p class="muted small">在独立页面生成变式题、练习并查看解析。</p>
      </div>

      <TagPickerModal
        v-model:open="tagModalOpen"
        :model-value="editForm.tagIds"
        :tags="tags"
        title="题目标签"
        @update:model-value="saveTags"
        @created="onTagCreated"
      />
    </template>
  </section>
</template>
