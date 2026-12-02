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
</script>

<template>
  <div v-if="props.attempts.length === 0" class="muted small">还没有订正记录。</div>
  <div v-else class="attempt-list">
    <div v-for="a in props.attempts" :key="a.id" class="attempt-item">
      <img v-if="a.imageKey" class="attempt-thumb" :src="`/files/${a.imageKey}`" alt="手写答题" />
      <div>
        <div class="meta-row">
          <span class="badge" :class="a.result === 'wrong' ? 'wrong' : 'mastered'">
            {{ a.result === "correct" ? "正确" : "错误" }}
          </span>
          <span>{{ formatDateTime(a.createdAt) }}</span>
          <span v-if="a.durationMs">{{ duration(a.durationMs) }}</span>
        </div>
        <p v-if="a.note" class="muted small">{{ a.note }}</p>
      </div>
      <span class="spacer" />
      <button class="btn ghost small attempt-remove" type="button" @click="emit('remove', a.id)">
        删除
      </button>
    </div>
  </div>
</template>
