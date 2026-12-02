<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import CaptureBoxEditor from "@/components/CaptureBoxEditor.vue";
import TagPickerModal from "@/components/TagPickerModal.vue";
import { newId } from "@/lib/id";
import { unionBox } from "@/lib/boxes";
import { listUnits } from "@shared/curriculum";
import { MAX_CAPTURE_QUESTIONS } from "@shared/geometry";
import type {
  BBox,
  Capture,
  CaptureQuestion,
  QuestionOption,
  QuestionType,
  Subject,
  SubjectCode,
  Tag
} from "@shared/types";

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id));

const capture = ref<Capture | null>(null);
const questions = ref<CaptureQuestion[]>([]);
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const subjectId = ref<number | null>(null);
const tagIds = ref<string[]>([]);
const selectedId = ref<string | null>(null);
const figureOwnerId = ref<string | null>(null);
const grade = ref<number | null>(null);
const term = ref<1 | 2 | null>(1);
const unitName = ref("");
const tagModalOpen = ref(false);
const loading = ref(true);
const saving = ref(false);
const confirming = ref(false);
const error = ref("");
const savedHint = ref("");
const pollFailed = ref(false);

const atMax = computed(() => questions.value.length >= MAX_CAPTURE_QUESTIONS);
const subjectCode = computed<SubjectCode>(
  () => subjects.value.find((item) => item.id === subjectId.value)?.code ?? "chinese"
);
const units = computed(() => listUnits(subjectCode.value, grade.value, term.value));
const selectedTags = computed(() => tags.value.filter((tag) => tagIds.value.includes(tag.id)));

watch(subjectCode, () => {
  grade.value = null;
  term.value = 1;
  unitName.value = "";
});

watch(grade, () => {
  unitName.value = "";
});

watch(term, () => {
  unitName.value = "";
});

const TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: "choice", label: "选择题" },
  { value: "fill", label: "填空题" },
  { value: "subjective", label: "主观题" }
];

function inferType(question: CaptureQuestion): QuestionType {
  if (question.questionType) return question.questionType;
  if (question.options?.length) return "choice";
  return /_{2,}|（\s*）|\(\s*\)/.test(question.stemMd) ? "fill" : "subjective";
}

function setType(question: CaptureQuestion, type: QuestionType) {
  question.questionType = type;
  if (type === "choice" && !question.options?.length) {
    question.options = [
      { label: "A", textMd: "" },
      { label: "B", textMd: "" },
      { label: "C", textMd: "" },
      { label: "D", textMd: "" }
    ];
  }
  if (type === "fill" && !question.blankCount) {
    const blanks = question.stemMd.match(/_{2,}|（\s*）|\(\s*\)/g)?.length ?? 1;
    question.blankCount = Math.min(20, blanks);
  }
  if (type !== "fill") question.blankCount = 0;
  scheduleSave();
}

function addOption(question: CaptureQuestion) {
  if (!question.options) question.options = [];
  if (question.options.length >= 10) return;
  question.options.push({
    label: String.fromCharCode(65 + question.options.length),
    textMd: ""
  });
  scheduleSave();
}

function removeOption(question: CaptureQuestion, index: number) {
  if (!question.options || question.options.length <= 2) return;
  question.options.splice(index, 1);
  question.options.forEach((option, i) => {
    option.label = String.fromCharCode(65 + i);
  });
  scheduleSave();
}

function onTagCreated(tag: Tag) {
  tags.value = [...tags.value, tag];
}

let pollTimer: number | undefined;
let saveTimer: number | undefined;
let hintTimer: number | undefined;
let loadedReview = false;
let fetchSeq = 0;
let fetching = false;
let saveInFlight = false;
let saveQueued = false;

const STATUS: Record<string, string> = {
  uploaded: "等待处理",
  processing: "切题中",
  review: "待确认",
  confirmed: "已入库",
  failed: "切题失败"
};

const statusLabel = computed(() =>
  capture.value ? STATUS[capture.value.status] ?? capture.value.status : ""
);

function stopPolling() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(fetchCapture, 800);
}

async function fetchCapture() {
  // 串行化轮询：上一次请求未结束就不再发新请求，避免弱网下响应永远过期。
  if (fetching) return;
  fetching = true;
  const seq = ++fetchSeq;
  try {
    const current = await api.get<Capture>(`/captures/${id.value}`);
    // 只接受最新一次请求的结果，防止迟到的旧响应覆盖状态。
    if (seq !== fetchSeq) return;
    capture.value = current;
    if (current.status === "review" && !loadedReview) {
      loadedReview = true;
      questions.value = (current.result?.questions ?? []).map((question) => ({
        ...question,
        questionType: inferType(question),
        blankCount: question.blankCount ?? 0
      }));
      subjectId.value = current.subjectId;
      stopPolling();
    }
    if (current.status === "failed" || current.status === "confirmed") stopPolling();
    pollFailed.value = false;
    loading.value = false;
  } catch (e) {
    if (seq !== fetchSeq) return;
    pollFailed.value = true;
    error.value = e instanceof ApiError ? e.message : "加载失败";
    stopPolling();
    loading.value = false;
  } finally {
    fetching = false;
  }
}

async function resumePolling() {
  error.value = "";
  pollFailed.value = false;
  loading.value = true;
  await fetchCapture();
  if (
    capture.value &&
    (capture.value.status === "uploaded" || capture.value.status === "processing")
  ) {
    startPolling();
  }
}

function scheduleSave() {
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveBoxes, 600);
}

async function saveBoxes() {
  saveTimer = undefined;
  if (!capture.value || capture.value.status !== "review") return;
  // 串行化保存：已有请求在途时只记录一次待保存，避免旧负载晚到覆盖新负载。
  if (saveInFlight) {
    saveQueued = true;
    return;
  }
  saveInFlight = true;
  saving.value = true;
  try {
    await api.patch(`/captures/${id.value}/boxes`, { questions: questions.value });
    error.value = "";
    savedHint.value = "已保存";
    if (hintTimer) window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      savedHint.value = "";
    }, 1500);
  } catch (e) {
    error.value = e instanceof ApiError ? `自动保存失败：${e.message}` : "自动保存失败";
  } finally {
    saveInFlight = false;
    if (saveQueued) {
      saveQueued = false;
      void saveBoxes();
    } else {
      saving.value = false;
    }
  }
}

function onQuestions(next: CaptureQuestion[]) {
  questions.value = next;
  scheduleSave();
}

function onSelectedId(id: string | null) {
  selectedId.value = id;
  if (figureOwnerId.value && figureOwnerId.value !== id) figureOwnerId.value = null;
}

function toggleFigureOwner(questionId: string) {
  selectedId.value = questionId;
  figureOwnerId.value = figureOwnerId.value === questionId ? null : questionId;
}

function onCreateFigure(questionId: string, bbox: BBox) {
  questions.value = questions.value.map((question) =>
    question.clientId === questionId
      ? {
          ...question,
          figures: [...(question.figures ?? []), { bbox, kind: "figure" as const }]
        }
      : question
  );
  figureOwnerId.value = null;
  scheduleSave();
}

function onRemoveFigure(questionId: string, index: number) {
  questions.value = questions.value.map((question) =>
    question.clientId === questionId
      ? {
          ...question,
          figures: (question.figures ?? []).filter((_, itemIndex) => itemIndex !== index)
        }
      : question
  );
  scheduleSave();
}

function clearFigures(questionId: string) {
  questions.value = questions.value.map((question) =>
    question.clientId === questionId ? { ...question, figures: [] } : question
  );
  scheduleSave();
}

function onCreate(bbox: BBox) {
  if (atMax.value) {
    error.value = `一页最多 ${MAX_CAPTURE_QUESTIONS} 道题`;
    return;
  }
  const question: CaptureQuestion = {
    clientId: newId(),
    bbox,
    stemMd: "",
    confidence: 1
  };
  questions.value = [...questions.value, question];
  selectedId.value = question.clientId;
  scheduleSave();
}

function removeQuestion(clientId: string) {
  questions.value = questions.value.filter((question) => question.clientId !== clientId);
  if (selectedId.value === clientId) selectedId.value = null;
  scheduleSave();
}

function mergeWithPrevious(index: number) {
  const previous = questions.value[index - 1];
  const current = questions.value[index];
  if (!previous || !current) return;
  const merged: CaptureQuestion = {
    ...previous,
    bbox: unionBox(previous.bbox, current.bbox),
    stemMd: [previous.stemMd, current.stemMd].filter(Boolean).join("\n\n"),
    confidence: Math.min(previous.confidence, current.confidence),
    options: [...(previous.options ?? []), ...(current.options ?? [])],
    subquestions: [...(previous.subquestions ?? []), ...(current.subquestions ?? [])],
    figures: [...(previous.figures ?? []), ...(current.figures ?? [])]
  };
  questions.value = questions.value
    .filter((_, itemIndex) => itemIndex !== index)
    .map((question, itemIndex) => (itemIndex === index - 1 ? merged : question));
  selectedId.value = merged.clientId;
  scheduleSave();
}

function splitQuestion(index: number) {
  const current = questions.value[index];
  if (!current || atMax.value) return;
  const [x, y, w, h] = current.bbox;
  const half = h / 2;
  const top: CaptureQuestion = {
    ...current,
    clientId: newId(),
    bbox: [x, y, w, half],
    confidence: current.confidence
  };
  const bottom: CaptureQuestion = {
    ...current,
    clientId: newId(),
    bbox: [x, y + half, w, half],
    stemMd: "",
    options: [],
    subquestions: [],
    figures: [],
    confidence: 1
  };
  questions.value = [
    ...questions.value.slice(0, index),
    top,
    bottom,
    ...questions.value.slice(index + 1)
  ];
  selectedId.value = bottom.clientId;
  scheduleSave();
}

async function retry() {
  error.value = "";
  try {
    capture.value = await api.post<Capture>(`/captures/${id.value}/retry`);
    loadedReview = false;
    questions.value = [];
    startPolling();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "重试失败";
  }
}

async function manual() {
  error.value = "";
  try {
    const current = await api.post<Capture>(`/captures/${id.value}/manual`);
    capture.value = current;
    loadedReview = true;
    questions.value = [];
    subjectId.value = current.subjectId;
    selectedId.value = null;
    stopPolling();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "转手动框选失败";
  }
}

async function confirm() {
  error.value = "";
  if (questions.value.length === 0) {
    error.value = "至少保留一道题";
    return;
  }
  const empty = questions.value.find((question) => !question.stemMd.trim());
  if (empty) {
    selectedId.value = empty.clientId;
    error.value = "每道题的题干都要填写";
    return;
  }
  if (!subjectId.value) {
    error.value = "请选择科目";
    return;
  }
  const cleaned = questions.value.map((question) => ({
    ...question,
    options:
      question.questionType === "choice"
        ? (question.options ?? []).filter((option) => option.textMd.trim())
        : undefined,
    blankCount: question.questionType === "fill" ? Math.max(1, question.blankCount ?? 1) : 0,
    answerKey: question.answerKey?.trim() || undefined
  }));
  const invalidChoice = cleaned.find(
    (question) => question.questionType === "choice" && (question.options?.length ?? 0) < 2
  );
  if (invalidChoice) {
    selectedId.value = invalidChoice.clientId;
    error.value = "选择题至少填写两个选项，或改成主观题";
    return;
  }
  if (saveTimer) window.clearTimeout(saveTimer);
  confirming.value = true;
  try {
    await api.post(
      `/captures/${id.value}/confirm`,
      {
        subjectId: subjectId.value,
        tagIds: tagIds.value,
        grade: grade.value,
        term: term.value,
        unitName: unitName.value || null,
        questions: cleaned
      },
      60_000
    );
    saveQueued = false;
    await router.replace("/");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "入库失败，请重试";
    scheduleSave();
  } finally {
    confirming.value = false;
  }
}

onMounted(async () => {
  try {
    const [subjectList, tagList] = await Promise.all([
      api.get<Subject[]>("/subjects"),
      api.get<Tag[]>("/tags")
    ]);
    subjects.value = subjectList;
    tags.value = tagList;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
    loading.value = false;
    return;
  }
  await fetchCapture();
  if (capture.value && (capture.value.status === "uploaded" || capture.value.status === "processing")) {
    startPolling();
  }
});

onBeforeUnmount(() => {
  stopPolling();
  if (saveTimer) window.clearTimeout(saveTimer);
  if (hintTimer) window.clearTimeout(hintTimer);
  // 卸载后不再补发排队的自动保存。
  saveQueued = false;
});
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>拍题确认</h1>
      <span class="badge">{{ statusLabel }}</span>
      <div class="spacer" />
      <span v-if="saving" class="muted small" role="status" aria-live="polite">保存中…</span>
      <span v-else-if="savedHint" class="muted small" role="status" aria-live="polite">{{ savedHint }}</span>
    </div>

    <p v-if="error" class="error" role="alert">
      {{ error }}
      <button v-if="pollFailed" class="btn ghost small" type="button" @click="resumePolling">
        重试加载
      </button>
    </p>

    <div v-if="loading" class="empty">加载中…</div>

    <template v-else-if="capture">
      <div v-if="capture.status === 'failed'" class="pane capture-failed">
        <h2>切题失败</h2>
        <p class="muted">{{ capture.error || "OCR 处理失败" }}</p>
        <div class="form-actions">
          <button class="btn" type="button" @click="manual">手动框选</button>
          <button class="btn primary" type="button" @click="retry">重试切题</button>
        </div>
      </div>

      <div
        v-else-if="capture.status === 'uploaded' || capture.status === 'processing'"
        class="empty"
      >
        正在切题，请稍候…
      </div>

      <div v-else-if="capture.status === 'confirmed'" class="empty">
        这页已经入库。<router-link to="/">回列表</router-link>
      </div>

      <template v-else>
        <div class="capture-toolbar">
          <div class="curriculum-row">
            <label class="field">
              <span>科目</span>
              <select v-model.number="subjectId">
                <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>年级</span>
              <select v-model.number="grade">
                <option :value="null">不指定</option>
                <option v-for="item in [1, 2, 3, 4, 5, 6]" :key="item" :value="item">{{ item }} 年级</option>
              </select>
            </label>
            <label class="field unit-field">
              <span>单元</span>
              <select v-model="unitName" :disabled="!grade">
                <option value="">不指定</option>
                <option v-for="item in units" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
          </div>
          <div class="capture-tags">
            <button class="tag-trigger" type="button" @click="tagModalOpen = true">
              <template v-if="selectedTags.length">
                <span v-for="tag in selectedTags" :key="tag.id" class="tag-chip">{{ tag.name }}</span>
              </template>
              <span v-else class="placeholder">选择本页标签，可搜索或新增</span>
              <span class="spacer" style="flex: 1" />
              <span class="muted small">›</span>
            </button>
          </div>
        </div>

        <div class="capture-review">
          <CaptureBoxEditor
            :image-url="`/files/${capture.pageKey}`"
            :questions="questions"
            :selected-id="selectedId"
            :figure-owner-id="figureOwnerId"
            @update:questions="onQuestions"
            @update:selected-id="onSelectedId"
            @create="onCreate"
            @create-figure="onCreateFigure"
            @remove-figure="onRemoveFigure"
            @remove="removeQuestion"
          />

          <aside class="capture-side">
            <p class="muted small">
              共 {{ questions.length }} / {{ MAX_CAPTURE_QUESTIONS }} 题。低置信框请重点核对，入库后可在列表查看。
            </p>

            <div
              v-for="(question, index) in questions"
              :key="question.clientId"
              class="capture-question card"
              :class="{ selected: question.clientId === selectedId }"
              tabindex="0"
              role="group"
              :aria-label="`第 ${index + 1} 题`"
              @click="selectedId = question.clientId"
              @focus="selectedId = question.clientId"
              @keydown.enter="selectedId = question.clientId"
            >
              <div class="capture-question-head">
                <strong>第 {{ index + 1 }} 题</strong>
                <span v-if="question.confidence < 0.6" class="badge warn">低置信</span>
                <span class="spacer" />
                <button
                  class="btn ghost small"
                  :class="{ active: figureOwnerId === question.clientId }"
                  type="button"
                  @click.stop="toggleFigureOwner(question.clientId)"
                >
                  {{ figureOwnerId === question.clientId ? "画配图中…" : "补画配图" }}
                </button>
                <button
                  v-if="question.figures?.length"
                  class="btn ghost small"
                  type="button"
                  @click.stop="clearFigures(question.clientId)"
                >
                  清空配图
                </button>
                <button
                  v-if="index > 0"
                  class="btn ghost small"
                  type="button"
                  @click.stop="mergeWithPrevious(index)"
                >
                  并入上一题
                </button>
                <button
                  class="btn ghost small"
                  type="button"
                  :disabled="atMax"
                  @click.stop="splitQuestion(index)"
                >
                  拆分
                </button>
                <button
                  class="btn ghost small"
                  type="button"
                  @click.stop="removeQuestion(question.clientId)"
                >
                  删除
                </button>
              </div>
              <textarea
                v-model="question.stemMd"
                rows="3"
                :aria-label="`第 ${index + 1} 题题干`"
                placeholder="题干（支持 Markdown / LaTeX）"
                @input="scheduleSave"
              />

              <div class="segmented" style="margin-top: 8px">
                <button
                  v-for="item in TYPE_OPTIONS"
                  :key="item.value"
                  type="button"
                  :class="{ active: question.questionType === item.value }"
                  @click.stop="setType(question, item.value)"
                >
                  {{ item.label }}
                </button>
              </div>

              <template v-if="question.questionType === 'choice'">
                <div class="option-list" style="margin-top: 8px">
                  <div v-for="(option, optionIndex) in question.options ?? []" :key="optionIndex" style="display: flex; gap: 6px">
                    <span class="option-label" style="margin-top: 4px">{{ option.label }}</span>
                    <input
                      v-model="option.textMd"
                      class="blank-input"
                      :placeholder="`选项 ${option.label}`"
                      style="flex: 1"
                      @input="scheduleSave"
                    />
                    <button class="btn ghost small" type="button" style="flex: none" @click.stop="removeOption(question, optionIndex)">
                      删
                    </button>
                  </div>
                </div>
                <div style="display: flex; gap: 8px; margin-top: 6px">
                  <button class="btn ghost small" type="button" @click.stop="addOption(question)">+ 选项</button>
                  <select v-model="question.answerKey" class="btn small" @change="scheduleSave">
                    <option value="">标准答案（可选）</option>
                    <option v-for="option in question.options ?? []" :key="option.label" :value="option.label">
                      {{ option.label }}
                    </option>
                  </select>
                </div>
              </template>

              <template v-else-if="question.questionType === 'fill'">
                <div style="display: flex; gap: 8px; align-items: center; margin-top: 8px">
                  <span class="muted small">空格数</span>
                  <input
                    v-model.number="question.blankCount"
                    type="number"
                    min="1"
                    max="20"
                    class="blank-input"
                    style="width: 90px"
                    @input="scheduleSave"
                  />
                  <input
                    v-model="question.answerKey"
                    class="blank-input"
                    placeholder="参考答案，多空用 || 分隔"
                    style="flex: 1"
                    @input="scheduleSave"
                  />
                </div>
              </template>

              <template v-else>
                <input
                  v-model="question.answerKey"
                  class="blank-input"
                  placeholder="参考答案（可选）"
                  style="margin-top: 8px"
                  @input="scheduleSave"
                />
              </template>
            </div>

            <p v-if="questions.length === 0" class="muted small">
              还没有题框。点「补画框」在整页图上拖出一个框，或用「新增题框」。
            </p>
            <p v-else-if="atMax" class="muted small">已达到一页 {{ MAX_CAPTURE_QUESTIONS }} 题上限。</p>

            <button
              class="btn primary block"
              type="button"
              :disabled="confirming"
              @click="confirm"
            >
              {{ confirming ? "入库中…" : "批量入库" }}
            </button>
          </aside>
        </div>
      </template>
    </template>

    <TagPickerModal
      v-model:open="tagModalOpen"
      v-model="tagIds"
      :tags="tags"
      title="本页标签"
      @created="onTagCreated"
    />
  </section>
</template>
