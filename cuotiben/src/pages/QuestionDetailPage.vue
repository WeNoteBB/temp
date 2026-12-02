<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { compressImage } from "@/lib/image";
import MarkdownView from "@/components/MarkdownView.vue";
import AttemptCarousel from "@/components/AttemptCarousel.vue";
import TagPicker from "@/components/TagPicker.vue";
import type { Attempt, Question, Subject, Tag, Variant } from "@shared/types";

const route = useRoute();
const router = useRouter();
const question = ref<Question | null>(null);
const attempts = ref<Attempt[]>([]);
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const variants = ref<Variant[]>([]);
const loading = ref(true);
const submittingEdit = ref(false);
const editing = ref(false);
const uploadingAsset = ref(false);
const uploadingAnswer = ref(false);
const generating = ref(false);
const tutorOpen = ref(false);
const tutorBusy = ref(false);
const tutorInput = ref("");
const tutorError = ref("");
const tutorMessages = ref<Array<{ role: "user" | "assistant"; content: string }>>([]);
const error = ref("");
const variantError = ref("");
const message = ref("");
const editForm = reactive({
  subjectId: null as number | null,
  stemMd: "",
  source: "",
  answerText: "",
  tagIds: [] as string[]
});

const id = computed(() => String(route.params.id));
const subjectName = computed(
  () => subjects.value.find((s) => s.id === question.value?.subjectId)?.name ?? "未分类"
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
  editForm.answerText = question.value.answerText ?? "";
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
  submittingEdit.value = true;
  error.value = "";
  try {
    const updated = await api.patch<Question>(`/questions/${question.value.id}`, {
      subjectId: editForm.subjectId,
      stemMd: editForm.stemMd,
      source: editForm.source.trim() || null,
      answerText: editForm.answerText.trim() || null,
      tagIds: editForm.tagIds
    });
    question.value = updated;
    editing.value = false;
    message.value = "已保存";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    submittingEdit.value = false;
  }
}

async function removeAttempt(attemptId: string) {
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

async function onAnswerFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !question.value) return;
  uploadingAnswer.value = true;
  error.value = "";
  try {
    const blob = await compressImage(file, { maxEdge: 2000 });
    const key = await uploadImage(blob, "asset");
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, { answerKey: key });
    message.value = "答案已保存";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "答案上传失败";
  } finally {
    uploadingAnswer.value = false;
    input.value = "";
  }
}

async function removeAnswerImage() {
  if (!question.value || !window.confirm("删除答案图片？")) return;
  try {
    question.value = await api.patch<Question>(`/questions/${question.value.id}`, { answerKey: null });
    message.value = "答案图片已删除";
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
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
  const text = tutorInput.value.trim();
  const history = [...tutorMessages.value];
  tutorMessages.value.push({ role: "user", content: text });
  tutorInput.value = "";
  tutorBusy.value = true;
  tutorError.value = "";
  try {
    const result = await api.post<{ reply: string }>(
      `/questions/${question.value.id}/tutor`,
      { message: text, history },
      90_000
    );
    tutorMessages.value.push({ role: "assistant", content: result.reply });
  } catch (e) {
    tutorError.value = e instanceof ApiError ? e.message : "讲题失败，请重试";
  } finally {
    tutorBusy.value = false;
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
      <span v-if="question" class="badge">{{ subjectName }}</span>
      <span v-if="question?.status === 'archived'" class="badge">已归档</span>
      <div class="spacer" />
      <router-link
        v-if="question && question.status === 'active'"
        class="btn primary small"
        :to="`/questions/${question.id}/correct`"
      >
        订正
      </router-link>
      <button v-if="question" class="btn ghost small" type="button" @click="toggleArchive">
        {{ question.status === "active" ? "归档" : "恢复" }}
      </button>
      <button class="btn danger small" type="button" @click="removeQuestion">删除</button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="message" class="muted small">{{ message }}</p>
    <div v-if="loading" class="empty">加载中…</div>

    <template v-else-if="question">
      <div class="detail-grid">
        <section class="pane original-pane">
          <div class="pane-head">
            <h2>原题</h2>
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
              <textarea v-model="editForm.stemMd" rows="6" />
            </label>
            <label class="field">
              <span>正确答案文字（可选）</span>
              <textarea v-model="editForm.answerText" rows="3" />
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
              <button class="btn primary" type="submit" :disabled="submittingEdit">
                {{ submittingEdit ? "保存中…" : "保存" }}
              </button>
            </div>
          </form>

          <template v-else>
            <MarkdownView :source="question.stemMd" />
            <div v-if="figureAssets.length" class="asset-grid">
              <div v-for="asset in figureAssets" :key="asset.id" class="asset-item">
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
            <p v-if="originalKey" class="muted small" style="margin-top: 10px">
              原卷（含手写）：
              <a :href="`/files/${originalKey}`" target="_blank" rel="noreferrer">查看原图</a>
            </p>
            <p class="muted small" style="margin-top: 12px">
              错误 {{ question.wrongCount }} 次 · 订正 {{ question.attemptCount }} 次
              <span v-if="question.source"> · 来源：{{ question.source }}</span>
            </p>
          </template>
        </section>

        <aside class="side-pane">
          <section class="pane">
            <div class="pane-head">
              <h2>正确答案</h2>
              <span class="spacer" />
              <router-link
                v-if="question.status === 'active'"
                class="btn primary small"
                :to="`/questions/${question.id}/correct`"
              >
                订正
              </router-link>
            </div>
            <img
              v-if="question.answerKey"
              class="answer-image"
              :src="`/files/${question.answerKey}`"
              alt="正确答案"
            />
            <MarkdownView v-else-if="question.answerText" :source="question.answerText" />
            <p v-else class="muted small">还没有录入正确答案，可以拍照或留空。</p>
            <div v-if="question.status === 'active'" class="answer-actions">
              <label class="btn ghost small">
                {{ uploadingAnswer ? "上传中…" : question.answerKey ? "替换答案图" : "拍照/上传答案" }}
                <input type="file" accept="image/*" @change="onAnswerFile" />
              </label>
              <button
                v-if="question.answerKey"
                class="btn danger small"
                type="button"
                @click="removeAnswerImage"
              >
                删除答案图
              </button>
            </div>
          </section>

          <section class="pane">
            <h2>标签</h2>
            <div v-if="question.tags.length" class="tag-row">
              <span v-for="tag in question.tags" :key="tag.id" class="tag">{{ tag.name }}</span>
            </div>
            <p v-else class="muted small">还没有标签。</p>
            <button
              v-if="question.status === 'active' && !editing"
              class="btn ghost small"
              type="button"
              style="margin-top: 10px"
              @click="startEdit"
            >
              编辑标签
            </button>
          </section>
        </aside>
      </div>

      <section class="pane history-pane">
        <div class="pane-head">
          <h2>答题历史</h2>
          <span class="muted small">左右滑动查看，右上角可删除</span>
        </div>
        <AttemptCarousel :attempts="attempts" @remove="removeAttempt" />
      </section>

      <section class="pane" style="margin-top: 16px">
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
      </section>

      <section class="pane" style="margin-top: 16px">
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
      </section>
    </template>
  </section>
</template>

<style scoped>
.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(280px, 0.8fr);
  gap: 16px;
  align-items: start;
}
.side-pane {
  display: grid;
  gap: 16px;
}
.original-pane {
  min-height: 320px;
}
.answer-image {
  display: block;
  max-width: 100%;
  max-height: 520px;
  object-fit: contain;
  border-radius: 10px;
  background: #f8fafc;
}
.answer-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.answer-actions label {
  white-space: nowrap;
}
.answer-actions input[type="file"] {
  display: none;
}
.history-pane {
  margin-top: 16px;
}
.asset-upload input {
  display: none;
}
@media (max-width: 860px) {
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
