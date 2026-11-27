<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import type { Attempt, Variant } from "@shared/types";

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

async function load() {
  loading.value = true;
  error.value = "";
  try {
    variant.value = await api.get<Variant>(`/variants/${id.value}`);
    startedAt.value = Date.now();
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
      durationMs: Date.now() - startedAt.value,
      idempotencyKey: newId()
    });
    canvas.value.clear();
    message.value = result === "correct" ? "已记录：正确" : "已记录：错误";
  } catch (e) {
    message.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    switching.value = false;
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
        :to="`/questions/${variant.questionId}`"
      >
        返回原题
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
        <p v-if="message" class="muted small">{{ message }}</p>
      </div>
    </div>
  </section>
</template>
