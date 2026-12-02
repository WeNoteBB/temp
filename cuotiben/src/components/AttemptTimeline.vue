<script setup lang="ts">
import type { Attempt } from "@shared/types";

const props = defineProps<{ attempts: Attempt[] }>();
const emit = defineEmits<{ remove: [id: string] }>();

function formatDateTime(ts: number) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function duration(ms: number | null) {
  if (!ms) return "";
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

const SOURCE_LABEL: Record<string, string> = {
  manual: "自评",
  auto: "自动判分",
  ai: "AI 批改"
};
</script>

<template>
  <div v-if="props.attempts.length === 0" class="muted small">还没有历史答题。</div>
  <div v-else class="attempt-list">
    <div v-for="a in props.attempts" :key="a.id" class="attempt-item">
      <img v-if="a.imageKey" class="attempt-thumb" :src="`/files/${a.imageKey}`" alt="手写答题" />
      <div style="min-width: 0; flex: 1">
        <div class="meta-row">
          <span class="badge" :class="a.result === 'wrong' ? 'wrong' : 'mastered'">
            {{ a.result === "correct" ? "正确" : "错误" }}
          </span>
          <span class="badge">{{ SOURCE_LABEL[a.gradeSource] ?? a.gradeSource }}</span>
          <span>{{ formatDateTime(a.createdAt) }}</span>
          <span v-if="a.durationMs">{{ duration(a.durationMs) }}</span>
        </div>
        <p v-if="a.answerText" class="muted small" style="margin: 6px 0 0">
          答案：{{ a.answerText }}
        </p>
        <p v-if="a.transcript" class="muted small" style="margin: 4px 0 0">
          语音：{{ a.transcript }}
        </p>
        <p v-if="a.aiFeedback" class="muted small" style="margin: 4px 0 0">
          AI：{{ a.aiFeedback }}
        </p>
        <p v-if="a.note" class="muted small" style="margin: 4px 0 0">{{ a.note }}</p>
        <audio
          v-if="a.audioKey"
          class="audio-player"
          style="margin-top: 8px"
          :src="`/files/${a.audioKey}`"
          controls
        />
      </div>
      <button class="btn ghost small attempt-remove" type="button" @click="emit('remove', a.id)">
        删除
      </button>
    </div>
  </div>
</template>
