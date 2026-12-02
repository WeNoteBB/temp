<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, ApiError } from "@/api";
import type { Capture, Subject } from "@shared/types";

const captures = ref<Capture[]>([]);
const subjects = ref<Subject[]>([]);
const loading = ref(true);
const error = ref("");

const subjectMap = computed(() => new Map(subjects.value.map((s) => [s.id, s.name])));
const STATUS: Record<string, string> = {
  uploaded: "等待处理",
  processing: "切题中",
  review: "待确认",
  confirmed: "已入库",
  failed: "切题失败"
};

function formatTime(ts: number) {
  const date = new Date(ts);
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, subjectList] = await Promise.all([
      api.get<Capture[]>("/captures"),
      api.get<Subject[]>("/subjects")
    ]);
    captures.value = list;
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
      <h1>拍题记录</h1>
      <div class="spacer" />
      <router-link class="btn primary small" to="/captures/new">继续拍</router-link>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="captures.length === 0" class="empty">
      还没有拍题记录。<router-link to="/captures/new">去拍一页</router-link>
    </div>
    <div v-else class="capture-list">
      <router-link
        v-for="capture in captures"
        :key="capture.id"
        class="list-row capture-list-row"
        :to="`/captures/${capture.id}`"
      >
        <span class="badge">{{ subjectMap.get(capture.subjectId) ?? "未分类" }}</span>
        <span class="badge" :class="{ wrong: capture.status === 'failed', mastered: capture.status === 'confirmed' }">
          {{ STATUS[capture.status] ?? capture.status }}
        </span>
        <span class="spacer" />
        <span class="muted small">{{ formatTime(capture.createdAt) }}</span>
      </router-link>
    </div>
  </section>
</template>
