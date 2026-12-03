<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { api, ApiError } from "@/api";
import QuestionCard from "@/components/QuestionCard.vue";
import type {
  CurriculumEdition,
  Notebook,
  NotebookChapter,
  Question,
  Subject
} from "@shared/types";

type NotebookDetail = Notebook & { chapters: NotebookChapter[] };

interface FlatChapter {
  id: string;
  name: string;
  depth: number;
}

const route = useRoute();
const id = computed(() => String(route.params.id));
const notebook = ref<NotebookDetail | null>(null);
const questions = ref<Question[]>([]);
const subjects = ref<Subject[]>([]);
const loading = ref(true);
const error = ref("");
const view = ref<"card" | "list">((localStorage.getItem("notebook-view") as "card" | "list") || "card");
const selectedChapterId = ref<string | null>(null);
const showAddChapter = ref(false);
const newChapterName = ref("");
const newChapterParent = ref("");
const addingChapter = ref(false);
const settingsOpen = ref(false);
const savingSettings = ref(false);
const editions = ref<CurriculumEdition[]>([]);

const COLORS = [
  { name: "红", value: "#ef4444" },
  { name: "橙", value: "#f97316" },
  { name: "黄", value: "#eab308" },
  { name: "绿", value: "#22c55e" },
  { name: "青", value: "#06b6d4" },
  { name: "蓝", value: "#3b82f6" },
  { name: "紫", value: "#8b5cf6" }
];

const settingsForm = reactive({
  title: "",
  subjectId: null as number | null,
  stage: "primary" as "primary" | "junior" | "senior" | "other",
  grade: null as number | null,
  editionId: "",
  color: COLORS[5].value,
  intro: ""
});

const gradeOptions = computed(() => {
  if (settingsForm.stage === "primary") return [1, 2, 3, 4, 5, 6];
  if (settingsForm.stage === "junior") return [7, 8, 9];
  if (settingsForm.stage === "senior") return [10, 11, 12];
  return [];
});

async function loadEditions() {
  if (settingsForm.stage === "other" || !settingsForm.subjectId) {
    editions.value = [];
    settingsForm.editionId = "";
    return;
  }
  try {
    editions.value = await api.get<CurriculumEdition[]>(
      `/curriculum/editions?stage=${settingsForm.stage}&subjectId=${settingsForm.subjectId}`
    );
    if (!editions.value.some((edition) => edition.id === settingsForm.editionId)) {
      settingsForm.editionId = editions.value[0]?.id ?? "";
    }
  } catch {
    editions.value = [];
  }
}

watch(
  () => [settingsForm.stage, settingsForm.subjectId],
  async () => {
    if (!settingsOpen.value) return;
    if (!gradeOptions.value.includes(settingsForm.grade ?? 0)) {
      settingsForm.grade = gradeOptions.value[0] ?? null;
    }
    await loadEditions();
  }
);

function openSettings() {
  if (!notebook.value) return;
  settingsForm.title = notebook.value.title;
  settingsForm.subjectId = notebook.value.subjectId;
  settingsForm.stage = notebook.value.stage === "other" ? "other" : notebook.value.stage;
  settingsForm.grade = notebook.value.grade;
  settingsForm.editionId = notebook.value.editionId ?? "";
  settingsForm.color = notebook.value.color;
  settingsForm.intro = notebook.value.intro ?? "";
  settingsOpen.value = true;
  void loadEditions();
}

async function saveSettings() {
  if (!notebook.value || !settingsForm.title.trim() || !settingsForm.subjectId) return;
  savingSettings.value = true;
  error.value = "";
  try {
    await api.patch<Notebook>(`/notebooks/${notebook.value.id}`, {
      title: settingsForm.title.trim(),
      subjectId: settingsForm.subjectId,
      stage: settingsForm.stage,
      grade: settingsForm.stage === "other" ? null : settingsForm.grade,
      editionId: settingsForm.editionId || null,
      color: settingsForm.color,
      intro: settingsForm.intro.trim() || null
    });
    settingsOpen.value = false;
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    savingSettings.value = false;
  }
}

const subjectName = computed(
  () => subjects.value.find((subject) => subject.id === notebook.value?.subjectId)?.name ?? "未分类"
);
const stageLabel = computed(() => {
  const stage = notebook.value?.stage;
  if (stage === "primary") return "小学";
  if (stage === "junior") return "初中";
  if (stage === "senior") return "高中";
  return "其他";
});

const flatChapters = computed<FlatChapter[]>(() => {
  const chapters = notebook.value?.chapters ?? [];
  const children = new Map<string | null, NotebookChapter[]>();
  for (const chapter of chapters) {
    const list = children.get(chapter.parentId) ?? [];
    list.push(chapter);
    children.set(chapter.parentId, list);
  }
  for (const list of children.values()) list.sort((a, b) => a.sort - b.sort);
  const result: FlatChapter[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const chapter of children.get(parentId) ?? []) {
      result.push({ id: chapter.id, name: chapter.name, depth });
      walk(chapter.id, depth + 1);
    }
  };
  walk(null, 0);
  return result;
});

const selectedChapterName = computed(
  () => flatChapters.value.find((chapter) => chapter.id === selectedChapterId.value)?.name ?? "全部错题"
);

const chapterFilter = computed(() => {
  if (!selectedChapterId.value) return null;
  const ids = new Set([selectedChapterId.value]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const chapter of notebook.value?.chapters ?? []) {
      if (chapter.parentId && ids.has(chapter.parentId) && !ids.has(chapter.id)) {
        ids.add(chapter.id);
        changed = true;
      }
    }
  }
  return ids;
});

const filteredQuestions = computed(() => {
  const filter = chapterFilter.value;
  if (!filter) return questions.value;
  return questions.value.filter((question) => question.chapterId && filter.has(question.chapterId));
});

function dateKey(ts: number) {
  const date = new Date(ts);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function dateLabel(ts: number) {
  const key = dateKey(ts);
  const today = dateKey(Date.now());
  const yesterday = dateKey(Date.now() - 24 * 3600 * 1000);
  if (key === today) return "今天";
  if (key === yesterday) return "昨天";
  return key;
}

const groups = computed(() => {
  const map = new Map<string, Question[]>();
  for (const question of filteredQuestions.value) {
    const key = dateKey(question.createdAt);
    const list = map.get(key) ?? [];
    list.push(question);
    map.set(key, list);
  }
  return [...map.entries()].map(([key, list]) => ({
    key,
    label: dateLabel(list[0].createdAt),
    questions: list
  }));
});

function setView(next: "card" | "list") {
  view.value = next;
  localStorage.setItem("notebook-view", next);
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [detail, list, subjectList] = await Promise.all([
      api.get<NotebookDetail>(`/notebooks/${id.value}`),
      api.get<Question[]>(`/questions?notebookId=${id.value}&limit=200`),
      api.get<Subject[]>("/subjects")
    ]);
    notebook.value = detail;
    questions.value = list;
    subjects.value = subjectList;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function addChapter() {
  if (!newChapterName.value.trim()) return;
  addingChapter.value = true;
  error.value = "";
  try {
    await api.post(`/notebooks/${id.value}/chapters`, {
      name: newChapterName.value.trim(),
      parentId: newChapterParent.value || null
    });
    newChapterName.value = "";
    newChapterParent.value = "";
    showAddChapter.value = false;
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "添加章节失败";
  } finally {
    addingChapter.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="notebook-detail">
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>{{ notebook?.title ?? "错题本" }}</h1>
      <div class="spacer" />
      <button class="btn ghost small" type="button" @click="openSettings">设置</button>
      <router-link class="btn primary small" :to="`/captures/new?notebookId=${id}`">+ 拍题</router-link>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading" class="muted">加载中…</p>

    <template v-else-if="notebook">
      <div class="notebook-banner" :style="{ '--cover': notebook.color }">
        <div>
          <p class="banner-meta">
            {{ subjectName }} · {{ stageLabel }}
            <span v-if="notebook.grade"> · {{ notebook.grade }}年级</span>
          </p>
          <h2>{{ notebook.title }}</h2>
          <p class="banner-count">{{ notebook.questionCount ?? 0 }} 道错题</p>
        </div>
        <div class="view-toggle">
          <button class="btn ghost small" :class="{ active: view === 'card' }" type="button" @click="setView('card')">
            卡片
          </button>
          <button class="btn ghost small" :class="{ active: view === 'list' }" type="button" @click="setView('list')">
            列表
          </button>
        </div>
      </div>

      <div class="notebook-layout">
        <aside class="chapter-panel card">
          <div class="chapter-head">
            <strong>章节</strong>
            <button class="btn ghost small" type="button" @click="showAddChapter = !showAddChapter">
              + 添加
            </button>
          </div>

          <button
            class="chapter-item"
            :class="{ active: selectedChapterId === null }"
            type="button"
            @click="selectedChapterId = null"
          >
            全部错题
            <span>{{ questions.length }}</span>
          </button>

          <button
            v-for="chapter in flatChapters"
            :key="chapter.id"
            class="chapter-item"
            :class="{ active: selectedChapterId === chapter.id }"
            :style="{ paddingLeft: `${10 + chapter.depth * 12}px` }"
            type="button"
            @click="selectedChapterId = chapter.id"
          >
            {{ chapter.name }}
          </button>

          <p v-if="flatChapters.length === 0" class="muted small">
            还没有章节。可以手动添加，或在创建错题本时选择教材版本自动带入。
          </p>

          <form v-if="showAddChapter" class="chapter-form" @submit.prevent="addChapter">
            <input v-model="newChapterName" maxlength="60" placeholder="章节名称" />
            <select v-model="newChapterParent">
              <option value="">作为一级章节</option>
              <option v-for="chapter in flatChapters" :key="chapter.id" :value="chapter.id">
                {{ "　".repeat(chapter.depth) }}{{ chapter.name }}
              </option>
            </select>
            <button class="btn primary small" type="submit" :disabled="addingChapter">
              {{ addingChapter ? "添加中…" : "保存章节" }}
            </button>
          </form>
        </aside>

        <div class="question-area">
          <div class="question-area-head">
            <h2>{{ selectedChapterName }}</h2>
            <span class="muted small">{{ filteredQuestions.length }} 道</span>
          </div>

          <div v-if="filteredQuestions.length === 0" class="empty-questions card">
            <p>这个错题本还没有错题。</p>
            <router-link class="btn primary" :to="`/captures/new?notebookId=${id}`">拍一道错题</router-link>
          </div>

          <template v-else>
            <div v-if="view === 'card'" class="question-groups">
              <section v-for="group in groups" :key="group.key">
                <h3 class="date-heading">{{ group.label }}</h3>
                <div class="card-grid">
                  <router-link
                    v-for="question in group.questions"
                    :key="question.id"
                    class="question-link"
                    :to="`/questions/${question.id}`"
                  >
                    <QuestionCard :question="question" :subject-name="subjectName" />
                  </router-link>
                </div>
              </section>
            </div>

            <div v-else class="question-list">
              <section v-for="group in groups" :key="group.key">
                <h3 class="date-heading">{{ group.label }}</h3>
                <router-link
                  v-for="question in group.questions"
                  :key="question.id"
                  class="question-row card"
                  :to="`/questions/${question.id}`"
                >
                  <img
                    v-if="question.thumbKey"
                    class="question-row-thumb"
                    :src="`/files/${question.thumbKey}`"
                    :alt="question.stemPlain"
                  />
                  <div class="question-row-body">
                    <p class="question-row-stem">{{ question.stemPlain || question.stemMd }}</p>
                    <div v-if="question.tags.length" class="tag-row">
                      <span v-for="tag in question.tags" :key="tag.id" class="tag">{{ tag.name }}</span>
                    </div>
                  </div>
                  <div class="question-row-meta">
                    <span v-if="question.wrongCount" class="badge wrong">错 {{ question.wrongCount }}</span>
                    <span class="badge" :class="{ mastered: question.mastery === 'mastered' }">
                      {{ question.mastery === "mastered" ? "已掌握" : question.mastery === "learning" ? "待巩固" : "未订正" }}
                    </span>
                  </div>
                </router-link>
              </section>
            </div>
          </template>
        </div>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="settingsOpen" class="modal-backdrop" @click.self="settingsOpen = false">
        <div class="modal" role="dialog" aria-modal="true" aria-label="错题本设置">
          <div class="modal-head">
            <h2>错题本设置</h2>
            <span class="spacer" />
            <button class="btn ghost small modal-close" type="button" aria-label="关闭" @click="settingsOpen = false">
              ×
            </button>
          </div>
          <form class="edit-form" @submit.prevent="saveSettings">
            <label class="field">
              <span>名称</span>
              <input v-model="settingsForm.title" maxlength="40" />
            </label>
            <div class="form-row" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
              <label class="field">
                <span>科目</span>
                <select v-model.number="settingsForm.subjectId">
                  <option v-for="subject in subjects" :key="subject.id" :value="subject.id">
                    {{ subject.name }}
                  </option>
                </select>
              </label>
              <label class="field">
                <span>学段</span>
                <select v-model="settingsForm.stage">
                  <option value="primary">小学</option>
                  <option value="junior">初中</option>
                  <option value="senior">高中</option>
                  <option value="other">其他</option>
                </select>
              </label>
            </div>
            <div v-if="settingsForm.stage !== 'other'" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
              <label class="field">
                <span>年级</span>
                <select v-model.number="settingsForm.grade">
                  <option :value="null">不指定</option>
                  <option v-for="grade in gradeOptions" :key="grade" :value="grade">{{ grade }} 年级</option>
                </select>
              </label>
              <label class="field">
                <span>教材版本</span>
                <select v-model="settingsForm.editionId">
                  <option value="">不指定</option>
                  <option v-for="edition in editions" :key="edition.id" :value="edition.id">
                    {{ edition.name }}
                  </option>
                </select>
              </label>
            </div>
            <div class="field">
              <span>封面颜色</span>
              <div style="display: flex; gap: 10px; flex-wrap: wrap">
                <button
                  v-for="color in COLORS"
                  :key="color.value"
                  class="color-dot"
                  :class="{ active: settingsForm.color === color.value }"
                  :style="{ background: color.value }"
                  type="button"
                  :aria-label="color.name"
                  @click="settingsForm.color = color.value"
                />
              </div>
            </div>
            <label class="field">
              <span>简介</span>
              <input v-model="settingsForm.intro" maxlength="200" />
            </label>
            <p v-if="error" class="error">{{ error }}</p>
            <div class="modal-actions">
              <button class="btn ghost" type="button" @click="settingsOpen = false">取消</button>
              <button class="btn primary" type="submit" :disabled="savingSettings">
                {{ savingSettings ? "保存中…" : "保存设置" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.notebook-banner {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: 20px;
  border-radius: 18px;
  color: #fff;
  background: linear-gradient(135deg, var(--cover, #2f6fed), color-mix(in srgb, var(--cover, #2f6fed) 60%, #111));
  margin-bottom: 16px;
}
.notebook-banner h2 {
  margin: 4px 0;
  font-size: 24px;
}
.banner-meta,
.banner-count {
  margin: 0;
  color: rgba(255, 255, 255, 0.85);
}
.view-toggle {
  display: flex;
  gap: 6px;
}
.view-toggle .btn.active {
  background: rgba(255, 255, 255, 0.25);
  color: #fff;
}
.notebook-layout {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.chapter-panel {
  position: sticky;
  top: 78px;
  max-height: calc(100vh - 100px);
  overflow: auto;
  padding: 12px;
}
.chapter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.chapter-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  text-align: left;
  cursor: pointer;
  font-size: 13px;
  line-height: 1.35;
}
.chapter-item:hover {
  background: var(--card-muted);
}
.chapter-item.active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}
.chapter-form {
  display: grid;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}
.chapter-form input,
.chapter-form select {
  width: 100%;
  padding: 7px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
}
.question-area-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}
.question-area-head h2 {
  margin: 0;
  font-size: 18px;
}
.date-heading {
  margin: 18px 0 8px;
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.question-link {
  color: inherit;
  text-decoration: none;
}
.question-list {
  display: grid;
  gap: 4px;
}
.question-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  color: inherit;
  text-decoration: none;
}
.question-row-thumb {
  width: 64px;
  height: 64px;
  object-fit: contain;
  border-radius: 8px;
  background: var(--card-muted);
  flex: none;
}
.question-row-body {
  min-width: 0;
  flex: 1;
}
.question-row-stem {
  margin: 0 0 4px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.question-row-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-end;
}
.empty-questions {
  padding: 32px;
  text-align: center;
}
@media (max-width: 760px) {
  .notebook-layout {
    grid-template-columns: 1fr;
  }
  .chapter-panel {
    position: static;
    max-height: 280px;
  }
}
</style>
