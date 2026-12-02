<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import type { Attempt, Question, Variant } from "@shared/types";

interface CanvasExposed {
  toBlob(): Promise<Blob | null>;
  clear(): void;
  isEmpty(): boolean;
}

const route = useRoute();
const id = computed(() => String(route.params.id));
const variant = ref<Variant | null>(null);
const loading = ref(true);
const switching = ref(false);
const showAnswer = ref(false);
const error = ref("");
const message = ref("");
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());
const lastResult = ref<"correct" | "wrong" | null>(null);
const converting = ref(false);
const convertedQuestionId = ref<string | null>(null);
const convertError = ref("");

const returnTo = computed(() => {
  if (!variant.value) return "/";
  if (route.query.from === "correct" && route.query.questionId) {
    return `/questions/${String(route.query.questionId)}/correct`;
  }
  return `/questions/${variant.value.questionId}`;
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    variant.value = await api.get<Variant>(`/variants/${id.value}`);
    startedAt.value = Date.now();
    lastResult.value = null;
    convertedQuestionId.value = null;
    convertError.value = "";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function reveal() {
  if (!variant.value || !canvas.value) return;
  if (canvas.value.isEmpty()) {
    message.value = "先在答题区写点东西";
    return;
  }
  showAnswer.value = true;
  message.value = "对照答案，选择本次结果";
}

async function assess(result: "correct" | "wrong") {
  if (!variant.value || !canvas.value) return;
  switching.value = true;
  message.value = "";
  try {
    const blob = await canvas.value.toBlob();
    if (!blob) throw new Error("生成答题图片失败");
    const imageKey = await uploadImage(blob, "attempt");
    await api.post<Attempt>("/attempts", {
      targetType: "variant",
      targetId: variant.value.id,
      result,
      imageKey,
      mode: "board",
      durationMs: Date.now() - startedAt.value,
      idempotencyKey: newId()
    });
    canvas.value.clear();
    lastResult.value = result;
    message.value = result === "correct" ? "已记录：正确" : "已记录：错误，可以加入错题本";
  } catch (e) {
    message.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    switching.value = false;
  }
}

async function addToMistakes() {
  if (!variant.value || converting.value) return;
  converting.value = true;
  convertError.value = "";
  try {
    const created = await api.post<Question>(`/variants/${variant.value.id}/convert`);
    convertedQuestionId.value = created.id;
    message.value = "已加入错题本";
  } catch (e) {
    convertError.value = e instanceof ApiError ? e.message : "加入错题本失败";
  } finally {
    converting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link
        v-if="variant"
        class="btn ghost small"
        :to="returnTo"
      >
        {{ route.query.from === "correct" ? "返回订正" : "返回原题" }}
      </router-link>
      <h1>变式练习</h1>
      <span class="badge">AI 生成，请核对</span>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="variant" class="detail-layout">
      <div class="pane">
        <h2>题目</h2>
        <MarkdownView :source="variant.stemMd" />
        <div v-if="variant.options?.length" class="practice-options">
          <p v-for="option in variant.options" :key="option.label">
            {{ option.label }}. {{ option.textMd }}
          </p>
        </div>
        <div v-if="showAnswer" class="practice-answer">
          <h2>答案</h2>
          <MarkdownView :source="variant.answerMd" />
          <h2>解析</h2>
          <MarkdownView :source="variant.explanationMd" />
        </div>
      </div>

      <div class="pane">
        <h2>答题区</h2>
        <HandwritingCanvas ref="canvas" :question-id="`variant-${variant.id}`" />
        <div class="result-row">
          <button v-if="!showAnswer" class="btn primary" type="button" @click="reveal">
            提交并查看答案
          </button>
          <template v-else>
            <button class="btn success" type="button" :disabled="switching" @click="assess('correct')">
              我答对了
            </button>
            <button class="btn danger" type="button" :disabled="switching" @click="assess('wrong')">
              我答错了
            </button>
          </template>
        </div>
        <div v-if="lastResult === 'wrong'" class="convert-box">
          <p class="muted small">这道变式题没做对，要不要收进错题本？</p>
          <p v-if="convertError" class="error">{{ convertError }}</p>
          <router-link v-if="convertedQuestionId" class="btn primary small" :to="`/questions/${convertedQuestionId}`">
            查看新错题
          </router-link>
          <button
            v-else
            class="btn primary small"
            type="button"
            :disabled="converting"
            @click="addToMistakes"
          >
            {{ converting ? "加入中…" : "加入错题本" }}
          </button>
        </div>
        <p v-if="message" class="muted small">{{ message }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.convert-box {
  margin-top: 14px;
  padding: 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;
  background: #f8fafc;
}
</style>

