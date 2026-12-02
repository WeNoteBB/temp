<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, ApiError } from "@/api";
import type { Stats } from "@shared/types";

const stats = ref<Stats | null>(null);
const loading = ref(true);
const error = ref("");

const maxTrend = computed(() =>
  Math.max(1, ...(stats.value?.trend.map((t) => t.attempts) ?? [1]))
);

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    stats.value = await api.get<Stats>("/stats");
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
      <h1>统计</h1>
      <div class="spacer" />
      <button class="btn ghost small" type="button" @click="load">刷新</button>
    </div>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="empty">加载中…</div>
    <template v-else-if="stats">
      <div class="stats-grid">
        <div class="stat-card">
          <span class="muted small">错题数</span>
          <strong>{{ stats.totalQuestions }}</strong>
        </div>
        <div class="stat-card">
          <span class="muted small">订正次数</span>
          <strong>{{ stats.totalAttempts }}</strong>
        </div>
        <div class="stat-card">
          <span class="muted small">正确率</span>
          <strong>{{ pct(stats.correctRate) }}</strong>
        </div>
        <div class="stat-card">
          <span class="muted small">连续订正</span>
          <strong>{{ stats.streakDays }} 天</strong>
        </div>
      </div>

      <div class="pane" style="margin-bottom: 16px">
        <h2>按科目</h2>
        <div v-if="stats.bySubject.length === 0" class="muted small">暂无数据</div>
        <div v-for="s in stats.bySubject" :key="s.subjectId" class="bar-row">
          <span>{{ s.name }}</span>
          <div class="bar-track">
            <div class="bar-fill" :style="{ width: pct(s.correctRate) }" />
          </div>
          <span class="muted small">{{ s.questions }} 题 / {{ s.attempts }} 次</span>
        </div>
      </div>

      <div class="pane" style="margin-bottom: 16px">
        <h2>按标签正确率</h2>
        <div v-if="stats.byTag.length === 0" class="muted small">还没有打标签的错题</div>
        <div v-for="t in stats.byTag" :key="t.tagId" class="bar-row">
          <span>{{ t.name }}</span>
          <div class="bar-track">
            <div class="bar-fill" :style="{ width: pct(t.correctRate) }" />
          </div>
          <span class="muted small">{{ t.questions }} 题</span>
        </div>
      </div>

      <div class="pane">
        <h2>最近 30 天订正</h2>
        <div class="trend">
          <div
            v-for="d in stats.trend"
            :key="d.date"
            class="trend-bar"
            :style="{ height: `${Math.max(4, (d.attempts / maxTrend) * 100)}%` }"
            :title="`${d.date}：${d.attempts} 次订正，${d.questions} 道新错题`"
          />
        </div>
      </div>
    </template>
  </section>
</template>
