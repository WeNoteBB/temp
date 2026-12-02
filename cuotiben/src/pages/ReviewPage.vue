<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, ApiError } from "@/api";
import QuestionCard from "@/components/QuestionCard.vue";
import type { Question, Subject } from "@shared/types";

const questions = ref<Question[]>([]);
const subjects = ref<Subject[]>([]);
const loading = ref(true);
const error = ref("");

const subjectMap = computed(() => new Map(subjects.value.map((s) => [s.id, s.name])));

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, subjectList] = await Promise.all([
      api.get<Question[]>("/review"),
      api.get<Subject[]>("/subjects")
    ]);
    questions.value = list;
    subjects.value = subjectList;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/me">返回我的</router-link>
      <h1>复习</h1>
      <span class="badge">{{ questions.length }} 题待复习</span>
      <div class="spacer" />
      <button class="btn ghost small" type="button" @click="load">刷新</button>
    </div>

    <p class="muted small">优先显示未订正、最近答错或超过 3 天没订正的错题。</p>
    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="questions.length === 0" class="empty">今天没有待复习的错题。</div>
    <div v-else class="question-grid">
      <router-link v-for="q in questions" :key="q.id" :to="`/questions/${q.id}`">
        <QuestionCard :question="q" :subject-name="subjectMap.get(q.subjectId) ?? '未分类'" />
      </router-link>
    </div>
  </section>
</template>
