<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, ApiError } from "@/api";
import type { Notebook, Subject } from "@shared/types";

const notebooks = ref<Notebook[]>([]);
const subjects = ref<Subject[]>([]);
const loading = ref(true);
const error = ref("");

const subjectMap = computed(() => new Map(subjects.value.map((s) => [s.id, s.name])));
const STAGE_LABEL: Record<string, string> = {
  primary: "小学",
  junior: "初中",
  senior: "高中",
  other: "其他"
};

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, subjectList] = await Promise.all([
      api.get<Notebook[]>("/notebooks"),
      api.get<Subject[]>("/subjects")
    ]);
    notebooks.value = list;
    subjects.value = subjectList;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function subtitle(notebook: Notebook) {
  const subject = subjectMap.value.get(notebook.subjectId) ?? "未分类";
  const stage = STAGE_LABEL[notebook.stage] ?? "其他";
  const grade = notebook.grade ? ` · ${notebook.grade}年级` : "";
  return `${subject} · ${stage}${grade}`;
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <h1>错题本</h1>
      <div class="spacer" />
      <router-link class="btn ghost small" to="/captures">拍题记录</router-link>
      <router-link class="btn ghost small" to="/review">复习</router-link>
      <router-link class="btn ghost small" to="/stats">统计</router-link>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading" class="muted">加载中…</p>

    <div v-else-if="notebooks.length === 0" class="notebook-empty">
      <router-link class="notebook-add-large" to="/notebooks/new" aria-label="创建错题本">+</router-link>
      <h2>还没有错题本</h2>
      <p class="muted">点上面的 +，先建一个语文、数学或英语错题本。</p>
    </div>

    <div v-else class="notebook-grid">
      <router-link
        v-for="notebook in notebooks"
        :key="notebook.id"
        class="notebook-card"
        :to="`/notebooks/${notebook.id}`"
        :style="{ '--cover': notebook.color }"
      >
        <div class="notebook-cover">
          <span class="notebook-color" />
          <span v-if="notebook.intro" class="notebook-intro">{{ notebook.intro }}</span>
        </div>
        <div class="notebook-body">
          <h2>{{ notebook.title }}</h2>
          <p class="muted small">{{ subtitle(notebook) }}</p>
          <p class="notebook-count">{{ notebook.questionCount ?? 0 }} 道错题</p>
        </div>
      </router-link>

      <router-link class="notebook-card notebook-card-add" to="/notebooks/new">
        <span class="notebook-plus">+</span>
        <span>新建错题本</span>
      </router-link>
    </div>
  </section>
</template>

<style scoped>
.notebook-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
.notebook-card {
  display: flex;
  flex-direction: column;
  min-height: 180px;
  border-radius: 18px;
  overflow: hidden;
  background: #fff;
  border: 1px solid #e5e7eb;
  color: inherit;
  text-decoration: none;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.notebook-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.12);
}
.notebook-cover {
  position: relative;
  height: 86px;
  background: linear-gradient(135deg, var(--cover, #2f6fed), color-mix(in srgb, var(--cover, #2f6fed) 65%, #111));
  padding: 10px 12px;
}
.notebook-color {
  display: block;
  width: 34px;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.75);
}
.notebook-intro {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 8px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  line-height: 1.3;
  max-height: 32px;
  overflow: hidden;
}
.notebook-body {
  padding: 12px 14px 14px;
}
.notebook-body h2 {
  font-size: 17px;
  margin: 0 0 4px;
}
.notebook-count {
  margin: 10px 0 0;
  font-weight: 600;
  color: #2f6fed;
}
.notebook-card-add {
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 2px dashed #cbd5e1;
  background: #f8fafc;
  color: #475569;
  font-weight: 600;
}
.notebook-plus,
.notebook-add-large {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: #2f6fed;
  color: #fff;
  font-size: 36px;
  line-height: 1;
}
.notebook-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 64px 20px;
  text-align: center;
}
.notebook-empty h2 {
  margin: 8px 0 0;
}
.notebook-add-large {
  width: 84px;
  height: 84px;
  font-size: 48px;
  box-shadow: 0 12px 28px rgba(47, 111, 237, 0.3);
}
</style>
