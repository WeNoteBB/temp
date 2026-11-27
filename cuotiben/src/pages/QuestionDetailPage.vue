<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { compressImage } from "@/lib/image";
import { newId } from "@/lib/id";
import HandwritingCanvas from "@/components/HandwritingCanvas.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import AttemptTimeline from "@/components/AttemptTimeline.vue";
import TagPicker from "@/components/TagPicker.vue";
import type { Attempt, Question, Subject, Tag, Variant } from "@shared/types";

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
const variants = ref<Variant[]>([]);
const loading = ref(true);
const submitting = ref(false);
const generating = ref(false);
const savingEdit = ref(false);
const editing = ref(false);
const uploadingAsset = ref(false);
const note = ref("");
const tutorOpen = ref(false);
const tutorBusy = ref(false);
const tutorInput = ref("");
const tutorError = ref("");
const tutorMessages = ref<Array<{ role: "user" | "assistant"; content: string }>>([]);
const error = ref("");
const variantError = ref("");
const message = ref("");
const canvas = ref<CanvasExposed | null>(null);
const startedAt = ref(Date.now());
const editForm = reactive({
  subjectId: null as number | null,
  stemMd: "",
  source: "",
  tagIds: [] as string[]
});

const id = computed(() => String(route.params.id));
const subjectName = computed(
  () => subjects.value.find((s) => s.id === question.value?.subjectId)?.name ?? "未分类"
);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [q, a, s, t, v] = await Promise.all([
      api.get<Question>(`/questions/${id.value}`),
      api.get<Attempt[]>(`/attempts?targetType=question&targetId=${id.value}`),
      api.get<Subject[]>("/subjects"),
      api.get<Tag[]>("/tags"),
      api.get<Variant[]>(`/questions/${id.value}/variants`)
    ]);
    question.value = q;
    attempts.value = a;
    subjects.value = s;
    tags.value = t;
    variants.value = v;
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
  editForm.subjectId = question.value.subjectId;
  editForm.stemMd = question.value.stemMd;
  editForm.source = question.value.source ?? "";
  editForm.tagIds = question.value.tags.filter((tag) => tag.active).map((tag) => tag.id);
}

function cancelEdit() {
  editing.value = false;
  error.value = "";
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
    const updated = await api.patch<Question>(`/questions/${question.value.id}`, {
      subjectId: editForm.subjectId,
      stemMd: editForm.stemMd,
      source: editForm.source.trim() || null,
      tagIds: editForm.tagIds
    });
    question.value = updated;
    editing.value = false;
    message.value = "已保存";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    savingEdit.value = false;
  }
}

async function removeAttempt(attemptId: string) {
  if (!window.confirm("删除这条订正记录？")) return;
  try {
    await api.del(`/attempts/${attemptId}`);
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

async function onAssetFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !question.value) return;
  uploadingAsset.value = true;
  error.value = "";
  try {
    const blob = await compressImage(file, { maxEdge: 2000 });
    const ossKey = await uploadImage(blob, "asset");
    await api.post(`/questions/${question.value.id}/assets`, { kind: "figure", ossKey });
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "配图上传失败";
  } finally {
    uploadingAsset.value = false;
    input.value = "";
  }
}

async function removeAsset(assetId: string) {
  if (!question.value || !window.confirm("删除这张配图？")) return;
  try {
    await api.del(`/questions/${question.value.id}/assets/${assetId}`);
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除配图失败";
  }
}

async function generateAiVariants() {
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

async function removeVariant(variantId: string) {
  if (!window.confirm("删除这道变式题？")) return;
  try {
    await api.del(`/variants/${variantId}`);
    variants.value = variants.value.filter((item) => item.id !== variantId);
  } catch (e) {
    variantError.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

async function sendTutor() {
  if (!question.value || !tutorInput.value.trim() || tutorBusy.value) return;
  const message = tutorInput.value.trim();
  const history = [...tutorMessages.value];
  tutorMessages.value.push({ role: "user", content: message });
  tutorInput.value = "";
  tutorBusy.value = true;
  tutorError.value = "";
  try {
    const result = await api.post<{ reply: string }>(
      `/questions/${question.value.id}/tutor`,
      { message, history },
      90_000
    );
    tutorMessages.value.push({ role: "assistant", content: result.reply });
  } catch (e) {
    tutorError.value = e instanceof ApiError ? e.message : "讲题失败，请重试";
  } finally {
    tutorBusy.value = false;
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
      note: note.value.trim() || null,
      idempotencyKey: newId()
    });
    canvas.value.clear();
    note.value = "";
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

async function toggleArchive() {
  if (!question.value) return;
  const archive = question.value.status === "active";
  try {
    question.value = await api.post<Question>(
      `/questions/${question.value.id}/${archive ? "archive" : "restore"}`
    );
    editing.value = false;
    message.value = archive ? "已归档" : "已恢复";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "操作失败";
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
      <span v-if="question?.status === 'archived'" class="badge">已归档</span>
      <div class="spacer" />
      <button v-if="question" class="btn ghost small" type="button" @click="toggleArchive">
        {{ question.status === "active" ? "归档" : "恢复" }}
      </button>
      <button class="btn danger small" type="button" @click="removeQuestion">删除</button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="question" class="detail-layout">
      <div class="pane">
        <div class="pane-head">
          <h2>题目</h2>
          <span class="spacer" />
          <button
            v-if="!editing && question.status === 'active'"
            class="btn ghost small"
            type="button"
            @click="startEdit"
          >
            编辑
          </button>
        </div>

        <form v-if="editing" class="edit-form" @submit.prevent="saveEdit">
          <label class="field">
            <span>科目</span>
            <select v-model.number="editForm.subjectId">
              <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <label class="field">
            <span>题干（支持 Markdown / LaTeX）</span>
            <textarea v-model="editForm.stemMd" rows="8" />
          </label>
          <label class="field">
            <span>来源</span>
            <input v-model="editForm.source" placeholder="教材 / 试卷 / 作业" />
          </label>
          <div class="field">
            <span>标签</span>
            <TagPicker v-model="editForm.tagIds" :tags="tags" />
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
            {{ uploadingAsset ? "上传中…" : "添加配图" }}
            <input type="file" accept="image/*" @change="onAssetFile" />
          </label>
          <div v-if="question.tags.length" class="tag-row" style="margin-top: 12px">
            <span v-for="tag in question.tags" :key="tag.id" class="tag">{{ tag.name }}</span>
          </div>
          <p class="muted small" style="margin-top: 12px">
            错误 {{ question.wrongCount }} 次 · 订正 {{ question.attemptCount }} 次
            <span v-if="question.source"> · 来源：{{ question.source }}</span>
          </p>
        </template>
      </div>

      <div v-if="question.status === 'active'" class="pane">
        <h2>答题区</h2>
        <HandwritingCanvas ref="canvas" :question-id="question.id" />
        <label class="field" style="margin-top: 12px">
          <span>订正备注（可选）</span>
          <input v-model="note" placeholder="例如：错在移项没变号" maxlength="200" />
        </label>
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
        <AttemptTimeline :attempts="attempts" @remove="removeAttempt" />
      </div>
      <div v-else class="pane">
        <h2>答题区</h2>
        <p class="muted">这道题已归档，恢复后才能继续订正。</p>
        <h2 style="margin-top: 18px">订正记录</h2>
        <AttemptTimeline :attempts="attempts" @remove="removeAttempt" />
      </div>
    </div>

    <div v-if="question" class="pane" style="margin-top: 16px">
      <div class="pane-head">
        <h2>AI 讲题</h2>
        <span class="spacer" />
        <button
          class="btn small"
          type="button"
          :disabled="question.status !== 'active'"
          @click="tutorOpen = !tutorOpen"
        >
          {{ tutorOpen ? "收起" : "打开讲题" }}
        </button>
      </div>
      <div v-if="tutorOpen" class="tutor-panel">
        <div v-if="tutorMessages.length === 0" class="muted small">
          可以问「这一步为什么这样变形？」「还有别的解法吗？」
        </div>
        <div
          v-for="(item, index) in tutorMessages"
          :key="index"
          class="tutor-message"
          :class="item.role"
        >
          <MarkdownView v-if="item.role === 'assistant'" :source="item.content" />
          <span v-else>{{ item.content }}</span>
        </div>
        <p v-if="tutorError" class="error" role="alert">{{ tutorError }}</p>
        <div class="search-row" style="margin: 0">
          <input
            v-model="tutorInput"
            placeholder="继续追问…"
            :disabled="tutorBusy"
            @keyup.enter="sendTutor"
          />
          <button class="btn primary" type="button" :disabled="tutorBusy" @click="sendTutor">
            {{ tutorBusy ? "思考中…" : "发送" }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="question" class="pane" style="margin-top: 16px">
      <div class="pane-head">
        <h2>举一反三</h2>
        <span class="spacer" />
        <button
          class="btn primary small"
          type="button"
          :disabled="generating || question.status !== 'active'"
          @click="generateAiVariants"
        >
          {{ generating ? "生成中…" : "AI 生成变式题" }}
        </button>
      </div>
      <p v-if="variantError" class="error" role="alert">{{ variantError }}</p>
      <p v-if="variants.length === 0" class="muted small">还没有变式题。点右上角生成。</p>
      <div v-for="variant in variants" :key="variant.id" class="variant-card">
        <MarkdownView :source="variant.stemMd" />
        <details class="variant-answer">
          <summary>答案与解析</summary>
          <MarkdownView :source="variant.answerMd" />
          <MarkdownView :source="variant.explanationMd" />
        </details>
        <div v-if="variant.knowledgePoints.length" class="tag-row">
          <span v-for="point in variant.knowledgePoints" :key="point" class="tag">
            {{ point }}
          </span>
        </div>
        <div class="form-actions">
          <router-link class="btn small" :to="`/practice/${variant.id}`">练习</router-link>
          <button class="btn danger small" type="button" @click="removeVariant(variant.id)">
            删除
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
