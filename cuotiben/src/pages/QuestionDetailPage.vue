<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import AttemptTimeline from "@/components/AttemptTimeline.vue";
import type { Attempt, Question, Subject } from "@shared/types";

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
const loading = ref(true);
const submitting = ref(false);
const error = ref("");
const message = ref("");
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());

const id = computed(() => String(route.params.id));
const subjectName = computed(
  () => subjects.value.find((s) => s.id === question.value?.subjectId)?.name ?? "未分类"
);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, a, s] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Attempt[]>(`/attempts?targetType=question&targetId=${id.value}`),
      api.get<Subject[]>("/subjects")
    ]);
    question.value = q;
    attempts.value = a;
    subjects.value = s;
    startedAt.value = Date.now();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function submit(result: "correct" | "wrong") {
  if (!question.value || !canvas.value) return;
  if (canvas.value.isEmpty()) {
    message.value = "先在答题区写点东西";
    return;
  }
  submitting.value = true;
  message.value = "";
  try {
    const blob = await canvas.value.toBlob();
    if (!blob) throw new Error("生成答题图片失败");
    const imageKey = await uploadImage(blob, "attempt");
    await api.post<Attempt>("/attempts", {
      targetType: "question",
      targetId: question.value.id,
      result,
      imageKey,
      durationMs: Date.now() - startedAt.value,
      idempotencyKey: newId()
    });
    canvas.value.clear();
    message.value = result === "correct" ? "已记录：正确" : "已记录：错误";
    await load();
  } catch (e) {
    message.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    submitting.value = false;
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
      <span class="badge">{{ subjectName }}</span>
      <div class="spacer" />
      <button class="btn danger small" type="button" @click="removeQuestion">删除</button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="question" class="detail-layout">
      <div class="pane">
        <h2>题目</h2>
        <MarkdownView :source="question.stemMd" />
        <div v-if="question.assets.length" class="asset-grid">
          <img
            v-for="asset in question.assets"
            :key="asset.id"
            :src="`/files/${asset.ossKey}`"
            :alt="asset.kind"
          />
        </div>
        <div v-if="question.tags.length" class="tag-row" style="margin-top: 12px">
          <span v-for="tag in question.tags" :key="tag.id" class="tag">{{ tag.name }}</span>
        </div>
        <p class="muted small" style="margin-top: 12px">
          错误 {{ question.wrongCount }} 次 · 订正 {{ question.attemptCount }} 次
          <span v-if="question.source"> · 来源：{{ question.source }}</span>
        </p>
      </div>

      <div class="pane">
        <h2>答题区</h2>
        <HandwritingCanvas ref="canvas" :question-id="question.id" />
        <div class="result-row">
          <button class="btn success" type="button" :disabled="submitting" @click="submit('correct')">
            本次订正：正确
          </button>
          <button class="btn danger" type="button" :disabled="submitting" @click="submit('wrong')">
            本次订正：错误
          </button>
        </div>
        <p v-if="message" class="muted small">{{ message }}</p>
        <h2 style="margin-top: 18px">订正记录</h2>
        <AttemptTimeline :attempts="attempts" />
      </div>
    </div>
  </section>
</template>
