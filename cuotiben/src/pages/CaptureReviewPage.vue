<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import CaptureBoxEditor from "@/components/CaptureBoxEditor.vue";
import TagPicker from "@/components/TagPicker.vue";
import { newId } from "@/lib/id";
import type { BBox, Capture, CaptureQuestion, Subject, Tag } from "@shared/types";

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
const loading = ref(true);
const saving = ref(false);
const confirming = ref(false);
const error = ref("");
const savedHint = ref("");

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
      questions.value = current.result?.questions ?? [];
      subjectId.value = current.subjectId;
      stopPolling();
    }
    if (current.status === "failed" || current.status === "confirmed") stopPolling();
    loading.value = false;
  } catch (e) {
    if (seq !== fetchSeq) return;
    error.value = e instanceof ApiError ? e.message : "加载失败";
    stopPolling();
    loading.value = false;
  } finally {
    fetching = false;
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
    savedHint.value = "已保存";
    if (hintTimer) window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      savedHint.value = "";
    }, 1500);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "自动保存失败";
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

function onCreate(bbox: BBox) {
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
  if (saveTimer) window.clearTimeout(saveTimer);
  saveQueued = false;
  confirming.value = true;
  try {
    await api.post(`/captures/${id.value}/confirm`, {
      subjectId: subjectId.value,
      tagIds: tagIds.value,
      questions: questions.value
    });
    await router.replace("/");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "入库失败，请重试";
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
      <span v-if="saving" class="muted small">保存中…</span>
      <span v-else-if="savedHint" class="muted small">{{ savedHint }}</span>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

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
          <label class="field capture-subject">
            <span>科目</span>
            <select v-model.number="subjectId">
              <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <div class="capture-tags">
            <TagPicker v-model="tagIds" :tags="tags" />
          </div>
        </div>

        <div class="capture-review">
          <CaptureBoxEditor
            :image-url="`/files/${capture.pageKey}`"
            :questions="questions"
            :selected-id="selectedId"
            @update:questions="onQuestions"
            @update:selected-id="selectedId = $event"
            @create="onCreate"
          />

          <aside class="capture-side">
            <p class="muted small">
              共 {{ questions.length }} 题。低置信框请重点核对，入库后可在列表查看。
            </p>

            <div
              v-for="(question, index) in questions"
              :key="question.clientId"
              class="capture-question card"
              :class="{ selected: question.clientId === selectedId }"
              @click="selectedId = question.clientId"
            >
              <div class="capture-question-head">
                <strong>第 {{ index + 1 }} 题</strong>
                <span v-if="question.confidence < 0.6" class="badge warn">低置信</span>
                <span class="spacer" />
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
                placeholder="题干（支持 Markdown / LaTeX）"
                @input="scheduleSave"
              />
            </div>

            <p v-if="questions.length === 0" class="muted small">
              还没有题框。点「补画框」在整页图上拖出一个框。
            </p>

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
  </section>
</template>
