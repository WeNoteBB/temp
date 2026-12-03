<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import type { CurriculumEdition, Notebook, Subject } from "@shared/types";

const router = useRouter();
const subjects = ref<Subject[]>([]);
const editions = ref<CurriculumEdition[]>([]);
const loading = ref(true);
const saving = ref(false);
const error = ref("");

const COLORS = [
  { name: "红", value: "#ef4444" },
  { name: "橙", value: "#f97316" },
  { name: "黄", value: "#eab308" },
  { name: "绿", value: "#22c55e" },
  { name: "青", value: "#06b6d4" },
  { name: "蓝", value: "#3b82f6" },
  { name: "紫", value: "#8b5cf6" }
];

const form = reactive({
  title: "",
  subjectId: null as number | null,
  stage: "primary" as "primary" | "junior" | "senior" | "other",
  grade: null as number | null,
  editionId: "",
  color: COLORS[5].value,
  intro: ""
});

const stageOptions = [
  { value: "primary", label: "小学" },
  { value: "junior", label: "初中" },
  { value: "senior", label: "高中" },
  { value: "other", label: "其他" }
];

const gradeOptions = computed(() => {
  if (form.stage === "primary") return [1, 2, 3, 4, 5, 6];
  if (form.stage === "junior") return [7, 8, 9];
  if (form.stage === "senior") return [10, 11, 12];
  return [];
});

const selectedSubject = computed(() => subjects.value.find((s) => s.id === form.subjectId));
const lastAutoTitle = ref("");

async function loadEditions() {
  if (form.stage === "other" || !form.subjectId) {
    editions.value = [];
    form.editionId = "";
    return;
  }
  try {
    editions.value = await api.get<CurriculumEdition[]>(
      `/curriculum/editions?stage=${form.stage}&subjectId=${form.subjectId}`
    );
    if (!editions.value.some((edition) => edition.id === form.editionId)) {
      form.editionId = editions.value[0]?.id ?? "";
    }
  } catch {
    editions.value = [];
  }
}

watch(
  () => [form.stage, form.subjectId],
  async () => {
    form.grade = gradeOptions.value[0] ?? null;
    await loadEditions();
    const nextTitle = selectedSubject.value ? `${selectedSubject.value.name}错题本` : "";
    if (!form.title || form.title === lastAutoTitle.value) form.title = nextTitle;
    lastAutoTitle.value = nextTitle;
  }
);

watch(
  () => form.stage,
  () => {
    if (!gradeOptions.value.includes(form.grade ?? 0)) form.grade = gradeOptions.value[0] ?? null;
  }
);

async function submit() {
  error.value = "";
  if (!form.title.trim()) {
    error.value = "请输入错题本名称";
    return;
  }
  if (!form.subjectId) {
    error.value = "请选择科目";
    return;
  }
  saving.value = true;
  try {
    const notebook = await api.post<Notebook>("/notebooks", {
      title: form.title.trim(),
      subjectId: form.subjectId,
      stage: form.stage,
      grade: form.stage === "other" ? null : form.grade,
      editionId: form.editionId || null,
      color: form.color,
      intro: form.intro.trim() || null
    });
    router.replace(`/notebooks/${notebook.id}`);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "创建失败，请重试";
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    subjects.value = await api.get<Subject[]>("/subjects");
    form.subjectId = subjects.value[0]?.id ?? null;
    if (selectedSubject.value) {
      form.title = `${selectedSubject.value.name}错题本`;
      lastAutoTitle.value = form.title;
    }
    await loadEditions();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="notebook-new">
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>新建错题本</h1>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading" class="muted">加载中…</p>

    <form v-else class="form-card" @submit.prevent="submit">
      <label class="field">
        <span>错题本名称</span>
        <input v-model="form.title" maxlength="40" placeholder="例如：数学错题本" />
      </label>

      <div class="form-row">
        <label class="field">
          <span>科目</span>
          <select v-model.number="form.subjectId">
            <option v-for="subject in subjects" :key="subject.id" :value="subject.id">
              {{ subject.name }}
            </option>
          </select>
        </label>
        <label class="field">
          <span>学段</span>
          <select v-model="form.stage">
            <option v-for="stage in stageOptions" :key="stage.value" :value="stage.value">
              {{ stage.label }}
            </option>
          </select>
        </label>
      </div>

      <div v-if="form.stage !== 'other'" class="form-row">
        <label class="field">
          <span>年级（可选）</span>
          <select v-model="form.grade">
            <option :value="null">不指定</option>
            <option v-for="grade in gradeOptions" :key="grade" :value="grade">
              {{ grade }}年级
            </option>
          </select>
        </label>
        <label class="field">
          <span>教材版本</span>
          <select v-model="form.editionId">
            <option v-if="editions.length === 0" value="">暂无目录，创建后手动加章节</option>
            <option v-for="edition in editions" :key="edition.id" :value="edition.id">
              {{ edition.name }}
            </option>
          </select>
        </label>
      </div>

      <p v-if="form.stage !== 'other' && editions.length === 0" class="muted small">
        这个学段/科目还没有内置教材目录，创建后可以手动添加章节。
      </p>
      <p v-if="form.stage === 'other'" class="muted small">
        选择「其他」不会自动带章节，创建后自己录入章节标签。
      </p>

      <div class="field">
        <span>封面颜色</span>
        <div class="color-row">
          <button
            v-for="color in COLORS"
            :key="color.value"
            class="color-dot"
            :class="{ active: form.color === color.value }"
            :style="{ background: color.value }"
            type="button"
            :aria-label="color.name"
            @click="form.color = color.value"
          />
        </div>
      </div>

      <label class="field">
        <span>简介（可选）</span>
        <input v-model="form.intro" maxlength="200" placeholder="例如：五年级下册，重点复习分数" />
      </label>

      <div class="form-actions">
        <router-link class="btn ghost" to="/">取消</router-link>
        <button class="btn primary" type="submit" :disabled="saving">
          {{ saving ? "创建中…" : "创建错题本" }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.notebook-new {
  max-width: 760px;
}
.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.color-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.color-dot {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 3px solid transparent;
  cursor: pointer;
}
.color-dot.active {
  border-color: var(--text);
  box-shadow: 0 0 0 3px var(--card) inset;
}
@media (max-width: 560px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
