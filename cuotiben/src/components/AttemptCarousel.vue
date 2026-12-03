<script setup lang="ts">
import { ref } from "vue";
import type { Attempt } from "@shared/types";

const props = defineProps<{ attempts: Attempt[] }>();
const emit = defineEmits<{ remove: [id: string] }>();
const pending = ref<Attempt | null>(null);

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

function confirmDelete() {
  if (pending.value) emit("remove", pending.value.id);
  pending.value = null;
}
</script>

<template>
  <div v-if="props.attempts.length === 0" class="muted small">还没有订正记录。</div>
  <div v-else class="attempt-carousel" role="list">
    <article v-for="attempt in props.attempts" :key="attempt.id" class="attempt-slide" role="listitem">
      <button
        class="attempt-trash"
        type="button"
        aria-label="删除这条答题记录"
        @click="pending = attempt"
      >
        🗑
      </button>
      <div class="attempt-image-wrap">
        <img
          v-if="attempt.imageKey"
          class="attempt-image"
          :src="`/files/${attempt.imageKey}`"
          alt="答题记录"
        />
        <div v-else class="attempt-image-empty">没有答题图</div>
      </div>
      <div class="attempt-meta">
        <span class="badge" :class="attempt.result === 'wrong' ? 'wrong' : 'mastered'">
          {{ attempt.result === "correct" ? "正确" : "错误" }}
        </span>
        <span class="muted small">{{ formatDateTime(attempt.createdAt) }}</span>
        <span v-if="attempt.durationMs" class="muted small">{{ duration(attempt.durationMs) }}</span>
        <span v-if="attempt.mode" class="badge">
          {{ attempt.mode === "original" ? "原题作答" : "白板" }}
        </span>
        <span v-if="attempt.gradeSource" class="badge">
          {{ attempt.gradeSource === "auto" ? "自动判分" : attempt.gradeSource === "ai" ? "AI 批改" : "自评" }}
        </span>
      </div>
      <p v-if="attempt.answerText" class="muted small attempt-note">答案：{{ attempt.answerText }}</p>
      <p v-if="attempt.transcript" class="muted small attempt-note">语音：{{ attempt.transcript }}</p>
      <p v-if="attempt.aiFeedback" class="muted small attempt-note">AI：{{ attempt.aiFeedback }}</p>
      <audio v-if="attempt.audioKey" class="audio-player" style="width: 100%; margin-top: 8px" :src="`/files/${attempt.audioKey}`" controls />
      <p v-if="attempt.note" class="muted small attempt-note">{{ attempt.note }}</p>
    </article>
  </div>

  <div v-if="pending" class="confirm-mask" @click.self="pending = null">
    <div class="confirm-card" role="dialog" aria-modal="true" aria-label="删除答题记录">
      <h3>删除这条答题记录？</h3>
      <p class="muted small">删除后无法恢复。</p>
      <div class="form-actions">
        <button class="btn ghost" type="button" @click="pending = null">取消</button>
        <button class="btn danger" type="button" @click="confirmDelete">删除</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.attempt-carousel {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  padding: 4px 2px 12px;
  -webkit-overflow-scrolling: touch;
}
.attempt-slide {
  position: relative;
  flex: 0 0 min(78%, 560px);
  scroll-snap-align: start;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--card);
  padding: 12px;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.05);
}
.attempt-trash {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.72);
  color: var(--card);
  font-size: 15px;
  cursor: pointer;
}
.attempt-image-wrap {
  display: grid;
  place-items: center;
  min-height: 220px;
  max-height: 420px;
  overflow: hidden;
  border-radius: 10px;
  background: var(--card-muted);
}
.attempt-image {
  display: block;
  max-width: 100%;
  max-height: 420px;
  object-fit: contain;
}
.attempt-image-empty {
  color: var(--muted);
  font-size: 13px;
}
.attempt-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.attempt-note {
  margin: 6px 0 0;
}
.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.45);
  padding: 20px;
}
.confirm-card {
  width: min(380px, 100%);
  border-radius: 16px;
  background: var(--card);
  padding: 20px;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
}
.confirm-card h3 {
  margin: 0 0 4px;
}
</style>
