<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import TagPickerModal from "@/components/TagPickerModal.vue";
import type { AiGrade, Attempt, Question, Subject, Tag } from "@shared/types";

interface CanvasExposed {
  toBlob(): Promise<Blob | null>;
  clear(): void;
  isEmpty(): boolean;
}

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id));
const question = ref<Question | null>(null);
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const loading = ref(true);
const submitting = ref(false);
const aiGrading = ref(false);
const mode = ref<"original" | "board">("original");
const note = ref("");
const tagIds = ref<string[]>([]);
const tagModalOpen = ref(false);
const message = ref("");
const error = ref("");
const submitted = ref(false);
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());
const selectedOption = ref("");
const answerBlanks = ref<string[]>([]);
const typedAnswer = ref("");
const aiFeedback = ref("");
const aiResult = ref<"correct" | "wrong" | "partial" | null>(null);

const subjectName = computed(
  () => subjects.value.find((subject) => subject.id === question.value?.subjectId)?.name ?? "未分类"
);
const figureAssets = computed(
  () => question.value?.assets.filter((asset) => asset.kind === "figure" || asset.kind === "table") ?? []
);
const pageAsset = computed(
  () => question.value?.assets.find((asset) => asset.kind === "page") ?? null
);
const originalKey = computed(() => question.value?.originalKey ?? pageAsset.value?.ossKey ?? null);
const selectedTags = computed(() => tags.value.filter((tag) => tagIds.value.includes(tag.id)));
const TYPE_LABEL: Record<string, string> = {
  choice: "选择题",
  fill: "填空题",
  subjective: "主观题"
};

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, subjectList, tagList] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Subject[]>("/subjects"),
      api.get<Tag[]>("/tags")
    ]);
    question.value = q;
    subjects.value = subjectList;
    tags.value = tagList;
    tagIds.value = q.tags.filter((tag) => tag.active).map((tag) => tag.id);
    answerBlanks.value = Array.from({ length: Math.max(1, q.blankCount) }, () => "");
    startedAt.value = Date.now();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function compareChoice() {
  if (!question.value?.answerText) return null;
  return question.value.answerText.trim().toLowerCase() === selectedOption.value.toLowerCase()
    ? "correct"
    : "wrong";
}

function compareFill() {
  if (!question.value?.answerText) return null;
  const expected = question.value.answerText.split("||").map((item) => item.trim().toLowerCase());
  const actual = answerBlanks.value.map((item) => item.trim().toLowerCase());
  if (actual.length !== expected.length) return "wrong";
  return expected.every((item, index) => item === actual[index]) ? "correct" : "wrong";
}

async function createAttempt(payload: {
  result: "correct" | "wrong";
  answerText?: string | null;
  imageKey?: string | null;
  gradeSource?: "manual" | "auto" | "ai";
  aiFeedback?: string | null;
  transcript?: string | null;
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
      mode: mode.value,
      durationMs: Date.now() - startedAt.value,
      note: note.value.trim() || null,
      answerText: payload.answerText ?? null,
      transcript: payload.transcript ?? (typedAnswer.value.trim() || null),
      gradeSource: payload.gradeSource ?? "manual",
      aiFeedback: payload.aiFeedback ?? (payload.gradeSource === "ai" ? aiFeedback.value || null : null),
      idempotencyKey: newId()
    });
    if (tagIds.value.length) {
      await api.patch<Question>(`/questions/${question.value.id}`, { tagIds: tagIds.value });
    }
    canvas.value?.clear();
    note.value = "";
    typedAnswer.value = "";
    submitted.value = true;
    message.value = payload.result === "correct" ? "已记录：本次答对" : "已记录：本次答错";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    submitting.value = false;
  }
}

async function submitChoice(selfResult?: "correct" | "wrong") {
  if (!selectedOption.value) {
    message.value = "先选择一个答案";
    return;
  }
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
  if (answerBlanks.value.every((item) => !item.trim())) {
    message.value = "至少填写一个空";
    return;
  }
  const auto = compareFill();
  if (!auto && !selfResult) return;
  await createAttempt({
    result: auto ?? selfResult ?? "correct",
    answerText: answerBlanks.value.map((item) => item.trim()).join("||"),
    gradeSource: auto ? "auto" : "manual"
  });
  answerBlanks.value = answerBlanks.value.map(() => "");
}

async function submitSubjective(result: "correct" | "wrong") {
  if (!question.value || !canvas.value) return;
  let imageKey: string | null = null;
  if (!canvas.value.isEmpty()) {
    const blob = await canvas.value.toBlob();
    if (blob) imageKey = await uploadImage(blob, "attempt");
  }
  if (!imageKey && !typedAnswer.value.trim()) {
    message.value = "先在答题区写点东西，或输入答案";
    return;
  }
  await createAttempt({
    result,
    answerText: typedAnswer.value.trim() || null,
    imageKey,
    gradeSource: aiFeedback.value ? "ai" : "manual"
  });
  aiFeedback.value = "";
  aiResult.value = null;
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
      error.value = "先写答案或输入答案，再让 AI 批改";
      return;
    }
    const grade = await api.post<AiGrade>(
      `/questions/${question.value.id}/ai-grade`,
      { answerText: typedAnswer.value.trim() || undefined, imageKey: imageKey ?? undefined },
      90_000
    );
    aiFeedback.value = grade.feedback;
    aiResult.value = grade.result;
    message.value = `AI 批改：${grade.result === "correct" ? "正确" : grade.result === "wrong" ? "错误" : "部分正确"}`;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "AI 批改失败，请重试";
  } finally {
    aiGrading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" :to="`/questions/${id}`">返回错题</router-link>
      <h1>订正</h1>
      <span v-if="question" class="badge">{{ subjectName }}</span>
      <span v-if="question" class="badge">{{ TYPE_LABEL[question.questionType] }}</span>
      <div class="spacer" />
      <button class="btn ghost small" type="button" @click="router.back()">关闭</button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>

    <template v-else-if="question">
      <div class="correct-grid">
        <section class="pane">
          <h2>原题</h2>
          <MarkdownView :source="question.stemMd" />
          <div v-if="question.options?.length" class="option-list" style="margin-top: 12px">
            <div v-for="option in question.options" :key="option.label" class="option-row">
              <span class="option-label">{{ option.label }}</span>
              <span>{{ option.textMd }}</span>
            </div>
          </div>
          <div v-if="figureAssets.length" class="asset-grid">
            <div v-for="asset in figureAssets" :key="asset.id" class="asset-item">
              <img :src="`/files/${asset.ossKey}`" :alt="asset.kind" />
            </div>
          </div>
          <p v-if="originalKey" class="muted small" style="margin-top: 10px">
            原卷（含手写）：
            <a :href="`/files/${originalKey}`" target="_blank" rel="noreferrer">查看原图</a>
          </p>

          <button class="tag-trigger" type="button" style="margin-top: 14px; width: 100%" @click="tagModalOpen = true">
            <template v-if="selectedTags.length">
              <span v-for="tag in selectedTags" :key="tag.id" class="tag-chip">{{ tag.name }}</span>
            </template>
            <span v-else class="placeholder">添加标签</span>
            <span class="spacer" style="flex: 1" />
            <span class="muted small">管理 ›</span>
          </button>
          <p class="muted small" style="margin-top: 8px">提交时会一起保存标签。</p>
        </section>

        <section class="pane">
          <div class="pane-head">
            <h2>答题区</h2>
            <span class="spacer" />
            <div v-if="question.questionType === 'subjective'" class="mode-toggle">
              <button class="btn small" :class="{ active: mode === 'original' }" type="button" @click="mode = 'original'">
                原题作答
              </button>
              <button class="btn small" :class="{ active: mode === 'board' }" type="button" @click="mode = 'board'">
                白板
              </button>
            </div>
          </div>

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
            <div v-if="question.answerText" class="result-row">
              <button class="btn primary" type="button" :disabled="submitting" @click="submitChoice()">
                {{ submitting ? "提交中…" : "提交答案" }}
              </button>
            </div>
            <div v-else class="result-row">
              <button class="btn success" type="button" :disabled="submitting" @click="submitChoice('correct')">自评正确</button>
              <button class="btn danger" type="button" :disabled="submitting" @click="submitChoice('wrong')">自评错误</button>
            </div>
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
            <div v-if="question.answerText" class="result-row">
              <button class="btn primary" type="button" :disabled="submitting" @click="submitFill()">
                {{ submitting ? "提交中…" : "提交答案" }}
              </button>
            </div>
            <div v-else class="result-row">
              <button class="btn success" type="button" :disabled="submitting" @click="submitFill('correct')">自评正确</button>
              <button class="btn danger" type="button" :disabled="submitting" @click="submitFill('wrong')">自评错误</button>
            </div>
          </template>

          <template v-else>
            <p class="muted small">
              {{ mode === "original" ? "在原题下方作答，保留笔迹和擦除功能。" : "在空白答题板上作答。" }}
            </p>
            <HandwritingCanvas ref="canvas" :question-id="`correct-${question.id}`" />
            <label class="field" style="margin-top: 12px">
              <span>答案 / 思路（可语音转写，AI 批改用）</span>
              <textarea v-model="typedAnswer" rows="3" placeholder="可以手写，也可以输入或语音转文字" />
            </label>
            <div class="answer-toolbar" style="margin-top: 10px">
              <button class="btn small" type="button" :disabled="aiGrading" @click="runAiGrade">
                {{ aiGrading ? "AI 批改中…" : "AI 批改" }}
              </button>
              <span v-if="aiResult" class="grade-pill" :class="aiResult">
                AI：{{ aiResult === "correct" ? "正确" : aiResult === "wrong" ? "错误" : "部分正确" }}
              </span>
            </div>
            <div v-if="aiFeedback" class="hint-card" style="margin-top: 10px">{{ aiFeedback }}</div>
          </template>

          <label class="field" style="margin-top: 12px">
            <span>订正备注（可选）</span>
            <input v-model="note" placeholder="例如：错在移项没变号" maxlength="200" />
          </label>
          <div v-if="question.questionType === 'subjective'" class="result-row">
            <button class="btn success" type="button" :disabled="submitting" @click="submitSubjective('correct')">
              提交：答对
            </button>
            <button class="btn danger" type="button" :disabled="submitting" @click="submitSubjective('wrong')">
              提交：答错
            </button>
          </div>
          <p v-if="message" class="muted small">{{ message }}</p>
        </section>
      </div>

      <section class="pane" style="margin-top: 16px">
        <div class="pane-head">
          <h2>举一反三</h2>
          <span class="spacer" />
          <router-link class="btn primary small" :to="`/questions/${question.id}/variants`">
            进入练习
          </router-link>
        </div>
        <p class="muted small">
          {{ submitted ? "生成几道类似题，确认是否真的搞懂了。" : "提交本次订正后，建议做几道类似题。" }}
        </p>
      </section>

      <TagPickerModal
        v-model:open="tagModalOpen"
        v-model="tagIds"
        :tags="tags"
        title="题目标签"
        @created="(tag) => tags.push(tag)"
      />
    </template>
  </section>
</template>

<style scoped>
.correct-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.mode-toggle {
  display: flex;
  gap: 6px;
}
@media (max-width: 860px) {
  .correct-grid {
    grid-template-columns: 1fr;
  }
}
</style>
