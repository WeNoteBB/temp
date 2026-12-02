<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { api, ApiError } from "@/api";
import MarkdownView from "@/components/MarkdownView.vue";
import type { Question, Variant } from "@shared/types";

const route = useRoute();
const id = computed(() => String(route.params.id));
const question = ref<Question | null>(null);
const variants = ref<Variant[]>([]);
const loading = ref(true);
const generating = ref(false);
const error = ref("");
const message = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, v] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Variant[]>(`/questions/${id.value}/variants`)
    ]);
    question.value = q;
    variants.value = v;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function generate() {
  if (!question.value) return;
  generating.value = true;
  error.value = "";
  message.value = "";
  try {
    variants.value = await api.post<Variant[]>(
      `/questions/${question.value.id}/variants`,
      { count: 2 },
      120_000
    );
    message.value = "已生成变式题，请核对题目与答案。";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "生成失败";
  } finally {
    generating.value = false;
  }
}

async function remove(variantId: string) {
  if (!window.confirm("删除这道变式题？")) return;
  try {
    await api.del(`/variants/${variantId}`);
    variants.value = variants.value.filter((item) => item.id !== variantId);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" :to="`/questions/${id}`">返回原题</router-link>
      <h1>举一反三</h1>
      <span class="badge">AI 生成，请核对</span>
      <div class="spacer" />
      <button class="btn primary" type="button" :disabled="generating" @click="generate">
        {{ generating ? "生成中…" : "AI 生成变式题" }}
      </button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="message" class="muted small">{{ message }}</p>

    <div v-if="loading" class="empty">加载中…</div>
    <template v-else-if="question">
      <div class="pane" style="margin-bottom: 16px">
        <h2>原题</h2>
        <MarkdownView :source="question.stemMd" />
      </div>

      <div v-if="variants.length === 0" class="empty">
        还没有变式题。点右上角「AI 生成变式题」开始。
      </div>
      <div v-else class="question-grid" style="grid-template-columns: 1fr">
        <article v-for="(variant, index) in variants" :key="variant.id" class="card question-card variant-card" style="cursor: default">
          <div class="meta-row">
            <span class="badge">变式 {{ index + 1 }}</span>
            <span class="badge">难度 {{ variant.difficulty }}</span>
          </div>
          <MarkdownView :source="variant.stemMd" />
          <div v-if="variant.options?.length" class="option-list">
            <div v-for="option in variant.options" :key="option.label" class="option-row">
              <span class="option-label">{{ option.label }}</span>
              <span>{{ option.textMd }}</span>
            </div>
          </div>
          <details class="variant-answer">
            <summary>答案与解析</summary>
            <MarkdownView :source="variant.answerMd" />
            <MarkdownView :source="variant.explanationMd" />
          </details>
          <div v-if="variant.knowledgePoints.length" class="tag-row">
            <span v-for="point in variant.knowledgePoints" :key="point" class="tag">{{ point }}</span>
          </div>
          <div class="form-actions">
            <router-link class="btn small primary" :to="`/practice/${variant.id}`">练习</router-link>
            <button class="btn danger small" type="button" @click="remove(variant.id)">删除</button>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>
