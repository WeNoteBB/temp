<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, ApiError } from "@/api";
import TagPicker from "@/components/TagPicker.vue";
import QuestionCard from "@/components/QuestionCard.vue";
import type { Question, Subject, Tag } from "@shared/types";

const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const questions = ref<Question[]>([]);
const loading = ref(true);
const error = ref("");

const subjectId = ref<number | null>(null);
const keyword = ref("");
const selectedTagIds = ref<string[]>([]);
const sort = ref<"recent" | "errors" | "recentAttempt">("recent");
const mastery = ref<"" | "new" | "learning" | "mastered">("");
const range = ref<"all" | "7" | "30">("all");
const viewStatus = ref<"active" | "archived">("active");

const subjectMap = computed(() => new Map(subjects.value.map((s) => [s.id, s.name])));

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
  loadQuestions();
}

function onTagsChange(value: string[]) {
  selectedTagIds.value = value;
  loadQuestions();
}

onMounted(loadBase);
</script>

<template>
  <section>
    <div class="page-head">
      <h1>错题</h1>
      <div class="spacer" />
      <router-link class="btn ghost small" to="/captures">拍题记录</router-link>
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

    <div class="filter-panel">
      <div class="filter-group">
        <span class="filter-label">状态</span>
        <button
          class="tag-option"
          :class="{ active: viewStatus === 'active' }"
          type="button"
          @click="viewStatus = 'active'; loadQuestions()"
        >
          在学
        </button>
        <button
          class="tag-option"
          :class="{ active: viewStatus === 'archived' }"
          type="button"
          @click="viewStatus = 'archived'; loadQuestions()"
        >
          归档
        </button>
        <span class="filter-label">排序</span>
        <button class="tag-option" :class="{ active: sort === 'recent' }" type="button" @click="sort = 'recent'; loadQuestions()">
          最近添加
        </button>
        <button class="tag-option" :class="{ active: sort === 'errors' }" type="button" @click="sort = 'errors'; loadQuestions()">
          错误最多
        </button>
        <button class="tag-option" :class="{ active: sort === 'recentAttempt' }" type="button" @click="sort = 'recentAttempt'; loadQuestions()">
          最近订正
        </button>
        <button class="btn ghost small" type="button" @click="resetFilters">重置</button>
      </div>
      <div class="filter-group">
        <span class="filter-label">掌握</span>
        <select v-model="mastery" class="btn small" @change="loadQuestions">
          <option value="">全部</option>
          <option value="new">未订正</option>
          <option value="learning">待巩固</option>
          <option value="mastered">已掌握</option>
        </select>
        <span class="filter-label">时间</span>
        <select v-model="range" class="btn small" @change="loadQuestions">
          <option value="all">全部</option>
          <option value="7">最近 7 天</option>
          <option value="30">最近 30 天</option>
        </select>
      </div>
      <TagPicker :tags="tags" :model-value="selectedTagIds" @update:model-value="onTagsChange" />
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
  </section>
</template>
