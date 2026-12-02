<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import TagPicker from "@/components/TagPicker.vue";
import type { Question, Subject, Tag } from "@shared/types";

const router = useRouter();
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const loading = ref(false);
const error = ref("");

const form = reactive({
  subjectId: null as number | null,
  stemMd: "",
  source: "",
  tagIds: [] as string[]
});

async function load() {
  try {
    const [s, t] = await Promise.all([api.get<Subject[]>("/subjects"), api.get<Tag[]>("/tags")]);
    subjects.value = s;
    tags.value = t;
    if (!form.subjectId && s.length) form.subjectId = s[0].id;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  }
}

async function submit() {
  error.value = "";
  if (!form.subjectId) {
    error.value = "请选择科目";
    return;
  }
  if (!form.stemMd.trim()) {
    error.value = "请填写题干";
    return;
  }
  loading.value = true;
  try {
    const question = await api.post<Question>("/questions", {
      subjectId: form.subjectId,
      stemMd: form.stemMd,
      source: form.source || null,
      tagIds: form.tagIds
    });
    router.push(`/questions/${question.id}`);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>手动新增错题</h1>
    </div>

    <form class="form-card" @submit.prevent="submit">
      <label class="field">
        <span>科目</span>
        <select v-model.number="form.subjectId">
          <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
      <label class="field">
        <span>题干（支持 Markdown）</span>
        <textarea v-model="form.stemMd" placeholder="例如：计算 1/2 + 1/3 = ?" />
      </label>
      <label class="field">
        <span>来源（可选）</span>
        <input v-model="form.source" placeholder="教材 / 试卷 / 作业" />
      </label>
      <div class="field">
        <span>标签</span>
        <TagPicker :tags="tags" v-model="form.tagIds" />
      </div>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="form-actions">
        <router-link class="btn ghost" to="/">取消</router-link>
        <button class="btn primary" type="submit" :disabled="loading">
          {{ loading ? "保存中…" : "保存" }}
        </button>
      </div>
    </form>
  </section>
</template>
