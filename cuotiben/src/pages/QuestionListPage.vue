<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { api, ApiError } from "@/api";
import TagPicker from "@/components/TagPicker.vue";
import QuestionCard from "@/components/QuestionCard.vue";
import { listUnits } from "@shared/curriculum";
import type { Question, Subject, SubjectCode, Tag } from "@shared/types";

const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const questions = ref<Question[]>([]);
const loading = ref(true);
const error = ref("");
const showFilters = ref(false);

const subjectId = ref<number | null>(null);
const keyword = ref("");
const selectedTagIds = ref<string[]>([]);
const sort = ref<"recent" | "errors" | "recentAttempt">("recent");
const mastery = ref<"" | "new" | "learning" | "mastered">("");
const range = ref<"all" | "7" | "30">("all");
const viewStatus = ref<"active" | "archived">("active");
const grade = ref<number | null>(null);
const term = ref<1 | 2 | null>(null);
const unit = ref("");

const subjectMap = computed(() => new Map(subjects.value.map((s) => [s.id, s.name])));
const subjectCode = computed<SubjectCode>(
  () => subjects.value.find((s) => s.id === subjectId.value)?.code ?? "chinese"
);
const units = computed(() => listUnits(subjectCode.value, grade.value, term.value));

watch(subjectCode, () => {
  grade.value = null;
  term.value = null;
  unit.value = "";
});

watch(grade, () => {
  unit.value = "";
});

watch(term, () => {
  unit.value = "";
});

async function loadQuestions() {
  loading.value = true;
  error.value = "";
  try {
    const params = new URLSearchParams();
    if (subjectId.value) params.set("subjectId", String(subjectId.value));
    if (keyword.value.trim()) params.set("q", keyword.value.trim());
    if (selectedTagIds.value.length) params.set("tagIds", selectedTagIds.value.join(","));
    if (mastery.value) params.set("mastery", mastery.value);
    if (viewStatus.value === "archived") params.set("status", "archived");
    if (grade.value) params.set("grade", String(grade.value));
    if (term.value) params.set("term", String(term.value));
    if (unit.value) params.set("unit", unit.value);
    if (range.value !== "all") {
      const days = range.value === "7" ? 7 : 30;
      params.set("from", String(Date.now() - days * 24 * 3600 * 1000));
    }
    params.set("sort", sort.value);
    questions.value = await api.get<Question[]>(`/questions?${params.toString()}`);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function loadBase() {
  try {
    const [s, t] = await Promise.all([api.get<Subject[]>("/subjects"), api.get<Tag[]>("/tags")]);
    subjects.value = s;
    tags.value = t;
    await loadQuestions();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
    loading.value = false;
  }
}

function selectSubject(id: number | null) {
  subjectId.value = id;
  grade.value = null;
  term.value = null;
  unit.value = "";
  loadQuestions();
}

function resetFilters() {
  subjectId.value = null;
  keyword.value = "";
  selectedTagIds.value = [];
  sort.value = "recent";
  mastery.value = "";
  range.value = "all";
  viewStatus.value = "active";
  grade.value = null;
  term.value = null;
  unit.value = "";
  loadQuestions();
}

function onTagsChange(value: string[]) {
  selectedTagIds.value = value;
  loadQuestions();
}

function applyFilters() {
  showFilters.value = false;
  loadQuestions();
}

onMounted(loadBase);
</script>

<template>
  <section>
    <div class="page-head">
      <h1>错题</h1>
      <div class="spacer" />
      <button
        class="btn ghost small icon-btn"
        type="button"
        aria-label="筛选与设置"
        @click="showFilters = true"
      >
        ⚙
      </button>
      <router-link class="btn primary" to="/questions/new">手动新增</router-link>
    </div>

    <div class="search-row">
      <input
        v-model="keyword"
        type="search"
        placeholder="搜索题干关键词"
        @keyup.enter="loadQuestions"
      />
      <button class="btn" type="button" @click="loadQuestions">搜索</button>
    </div>

    <div class="tabs">
      <button class="tab" :class="{ active: subjectId === null }" type="button" @click="selectSubject(null)">
        全部
      </button>
      <button
        v-for="s in subjects"
        :key="s.id"
        class="tab"
        :class="{ active: subjectId === s.id }"
        type="button"
        @click="selectSubject(s.id)"
      >
        {{ s.name }}
      </button>
    </div>

    <div v-if="grade || term || unit || mastery || selectedTagIds.length" class="tag-row" style="margin-bottom: 12px">
      <span v-if="grade" class="badge">{{ grade }} 年级</span>
      <span v-if="term" class="badge">{{ term === 1 ? "上册" : "下册" }}</span>
      <span v-if="unit" class="badge">{{ unit }}</span>
      <span v-if="mastery" class="badge">{{ mastery === "new" ? "未订正" : mastery === "learning" ? "待巩固" : "已掌握" }}</span>
      <span v-for="tagId in selectedTagIds" :key="tagId" class="badge">
        {{ tags.find((tag) => tag.id === tagId)?.name ?? "标签" }}
      </span>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="questions.length === 0" class="empty">
      {{ viewStatus === "archived" ? "还没有归档错题。" : "还没有错题。点右下角或「手动新增」开始。" }}
    </div>
    <div v-else class="question-grid">
      <router-link v-for="q in questions" :key="q.id" :to="`/questions/${q.id}`">
        <QuestionCard :question="q" :subject-name="subjectMap.get(q.subjectId) ?? '未分类'" />
      </router-link>
    </div>

    <div class="fab-stack">
      <router-link class="fab fab-capture" to="/captures/new" aria-label="拍题">拍</router-link>
      <router-link class="fab" to="/questions/new" aria-label="新增错题">+</router-link>
    </div>

    <Teleport to="body">
      <div v-if="showFilters" class="modal-backdrop" @click.self="showFilters = false">
        <div class="modal filter-sheet" role="dialog" aria-modal="true" aria-label="筛选错题">
          <div class="modal-head">
            <h2>筛选与设置</h2>
            <span class="spacer" />
            <button class="btn ghost small modal-close" type="button" aria-label="关闭" @click="showFilters = false">
              ×
            </button>
          </div>

          <div class="filter-group">
            <span class="filter-label">状态</span>
            <button class="tag-option" :class="{ active: viewStatus === 'active' }" type="button" @click="viewStatus = 'active'">
              在学
            </button>
            <button class="tag-option" :class="{ active: viewStatus === 'archived' }" type="button" @click="viewStatus = 'archived'">
              归档
            </button>
          </div>

          <div class="curriculum-row">
            <label class="field">
              <span>年级</span>
              <select v-model.number="grade" class="blank-input">
                <option :value="null">全部</option>
                <option v-for="item in [1, 2, 3, 4, 5, 6]" :key="item" :value="item">{{ item }} 年级</option>
              </select>
            </label>
            <label class="field">
              <span>学期</span>
              <select v-model.number="term" class="blank-input">
                <option :value="null">全部</option>
                <option :value="1">上册</option>
                <option :value="2">下册</option>
              </select>
            </label>
            <label class="field unit-field">
              <span>单元</span>
              <select v-model="unit" class="blank-input" :disabled="!grade || !term">
                <option value="">全部</option>
                <option v-for="item in units" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
          </div>

          <div class="filter-group">
            <span class="filter-label">排序</span>
            <button class="tag-option" :class="{ active: sort === 'recent' }" type="button" @click="sort = 'recent'">
              最近添加
            </button>
            <button class="tag-option" :class="{ active: sort === 'errors' }" type="button" @click="sort = 'errors'">
              错误最多
            </button>
            <button class="tag-option" :class="{ active: sort === 'recentAttempt' }" type="button" @click="sort = 'recentAttempt'">
              最近答题
            </button>
          </div>

          <div class="filter-group">
            <span class="filter-label">掌握</span>
            <select v-model="mastery" class="btn small">
              <option value="">全部</option>
              <option value="new">未订正</option>
              <option value="learning">待巩固</option>
              <option value="mastered">已掌握</option>
            </select>
            <span class="filter-label">时间</span>
            <select v-model="range" class="btn small">
              <option value="all">全部</option>
              <option value="7">最近 7 天</option>
              <option value="30">最近 30 天</option>
            </select>
          </div>

          <div class="filter-group" style="display: block">
            <span class="filter-label" style="display: block; margin-bottom: 8px">标签</span>
            <TagPicker :tags="tags" :model-value="selectedTagIds" @update:model-value="onTagsChange" />
          </div>

          <div class="modal-actions">
            <button class="btn ghost" type="button" @click="resetFilters">重置全部</button>
            <button class="btn primary" type="button" @click="applyFilters">完成</button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
