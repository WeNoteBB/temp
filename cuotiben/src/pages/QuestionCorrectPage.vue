<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import TagPicker from "@/components/TagPicker.vue";
import type { Attempt, Question, Subject, Tag, Variant } from "@shared/types";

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
const variants = ref<Variant[]>([]);
const loading = ref(true);
const submitting = ref(false);
const generating = ref(false);
const mode = ref<"original" | "board">("original");
const note = ref("");
const tagIds = ref<string[]>([]);
const initialTagIds = ref<string[]>([]);
const message = ref("");
const error = ref("");
const variantError = ref("");
const submitted = ref(false);
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());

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

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, subjectList, tagList, variantList] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Subject[]>("/subjects"),
      api.get<Tag[]>("/tags"),
      api.get<Variant[]>(`/questions/${id.value}/variants`)
    ]);
    question.value = q;
    subjects.value = subjectList;
    tags.value = tagList;
    variants.value = variantList;
    tagIds.value = q.tags.filter((tag) => tag.active).map((tag) => tag.id);
    initialTagIds.value = [...tagIds.value];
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
      mode: mode.value,
      durationMs: Date.now() - startedAt.value,
      note: note.value.trim() || null,
      idempotencyKey: newId()
    });
    const tagsChanged =
      [...tagIds.value].sort().join(",") !== [...initialTagIds.value].sort().join(",");
    if (tagsChanged) {
      await api.patch<Question>(`/questions/${question.value.id}`, { tagIds: tagIds.value });
    }
    canvas.value.clear();
    note.value = "";
    submitted.value = true;
    message.value = result === "correct" ? "已记录：本次答对" : "已记录：本次答错";
    await load();
    submitted.value = true;
  } catch (e) {
    message.value = e instanceof ApiError ? e.message : "保存失败，请重试";
  } finally {
    submitting.value = false;
  }
}

async function generateVariants() {
  if (!question.value) return;
  generating.value = true;
  variantError.value = "";
  try {
    variants.value = await api.post<Variant[]>(
      `/questions/${question.value.id}/variants`,
      { count: 2 },
      120_000
    );
  } catch (e) {
    variantError.value = e instanceof ApiError ? e.message : "生成失败";
  } finally {
    generating.value = false;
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
          <div v-if="figureAssets.length" class="asset-grid">
            <div v-for="asset in figureAssets" :key="asset.id" class="asset-item">
              <img :src="`/files/${asset.ossKey}`" :alt="asset.kind" />
            </div>
          </div>
          <p v-if="originalKey" class="muted small" style="margin-top: 10px">
            原卷（含手写）：
            <a :href="`/files/${originalKey}`" target="_blank" rel="noreferrer">查看原图</a>
          </p>
        </section>

        <section class="pane">
          <div class="pane-head">
            <h2>答题区</h2>
            <span class="spacer" />
            <div class="mode-toggle">
              <button
                class="btn small"
                :class="{ active: mode === 'original' }"
                type="button"
                @click="mode = 'original'"
              >
                原题作答
              </button>
              <button
                class="btn small"
                :class="{ active: mode === 'board' }"
                type="button"
                @click="mode = 'board'"
              >
                白板
              </button>
            </div>
          </div>
          <p class="muted small">
            {{ mode === "original" ? "在原题下方作答，保留笔迹和擦除功能。" : "在空白答题板上作答。" }}
          </p>
          <HandwritingCanvas ref="canvas" :question-id="`correct-${question.id}`" />
          <label class="field" style="margin-top: 12px">
            <span>订正备注（可选）</span>
            <input v-model="note" placeholder="例如：错在移项没变号" maxlength="200" />
          </label>
          <div class="result-row">
            <button class="btn success" type="button" :disabled="submitting" @click="submit('correct')">
              提交：答对
            </button>
            <button class="btn danger" type="button" :disabled="submitting" @click="submit('wrong')">
              提交：答错
            </button>
          </div>
          <p v-if="message" class="muted small">{{ message }}</p>
        </section>

        <section class="pane tags-pane">
          <h2>标签</h2>
          <TagPicker v-model="tagIds" :tags="tags" />
          <p class="muted small">提交时会一起保存。</p>
        </section>

        <section class="pane submit-pane">
          <h2>提交</h2>
          <p class="muted small">答对/答错都会保存一张答题截图到答题历史。</p>
          <div class="result-row">
            <button
              class="btn success"
              type="button"
              :disabled="submitting"
              @click="submit('correct')"
            >
              答对提交
            </button>
            <button
              class="btn danger"
              type="button"
              :disabled="submitting"
              @click="submit('wrong')"
            >
              答错提交
            </button>
          </div>
          <p class="muted small">如果答错，提交后可以继续做举一反三。</p>
        </section>
      </div>

      <section class="pane" style="margin-top: 16px">
        <div class="pane-head">
          <h2>举一反三</h2>
          <span class="spacer" />
          <button class="btn primary small" type="button" :disabled="generating" @click="generateVariants">
            {{ generating ? "生成中…" : "AI 生成变式题" }}
          </button>
        </div>
        <p v-if="variantError" class="error">{{ variantError }}</p>
        <p v-if="variants.length === 0" class="muted small">
          {{ submitted ? "生成几道类似题，确认是否真的搞懂了。" : "提交本次订正后，建议做几道类似题。" }}
        </p>
        <div v-for="variant in variants" :key="variant.id" class="variant-card">
          <MarkdownView :source="variant.stemMd" />
          <details class="variant-answer">
            <summary>答案与解析</summary>
            <MarkdownView :source="variant.answerMd" />
            <MarkdownView :source="variant.explanationMd" />
          </details>
          <div class="form-actions">
            <router-link
              class="btn small"
              :to="`/practice/${variant.id}?from=correct&questionId=${question.id}`"
            >
              练习
            </router-link>
          </div>
        </div>
      </section>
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
.mode-toggle .btn.active {
  background: #e8efff;
  color: #1d4ed8;
  border-color: #bfdbfe;
}
.tags-pane,
.submit-pane {
  align-self: stretch;
}
@media (max-width: 860px) {
  .correct-grid {
    grid-template-columns: 1fr;
  }
}
</style>
