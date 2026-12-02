<script setup lang="ts">
import type { Question } from "@shared/types";

const props = defineProps<{
  question: Question;
  subjectName: string;
}>();

const MASTERY: Record<string, string> = {
  new: "未订正",
  learning: "待巩固",
  mastered: "已掌握"
};

const TYPE_LABEL: Record<string, string> = {
  choice: "选择",
  fill: "填空",
  subjective: "主观"
};

function formatDate(ts: number) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
</script>

<template>
  <article class="question-card card">
    <div class="meta-row">
      <span class="badge">{{ props.subjectName }}</span>
      <span class="badge">{{ TYPE_LABEL[props.question.questionType] ?? "主观" }}</span>
      <span v-if="props.question.wrongCount" class="badge wrong">错 {{ props.question.wrongCount }} 次</span>
      <span class="badge" :class="{ mastered: props.question.mastery === 'mastered' }">
        {{ MASTERY[props.question.mastery] }}
      </span>
    </div>
    <img
      v-if="props.question.thumbKey"
      class="question-thumb"
      :src="`/files/${props.question.thumbKey}`"
      alt="题目缩略图"
    />
    <div class="question-stem">{{ props.question.stemPlain || props.question.stemMd }}</div>
    <div v-if="props.question.options?.length" class="muted small">
      {{ props.question.options.map((option) => `${option.label}. ${option.textMd}`).join("　") }}
    </div>
    <div v-if="props.question.tags.length" class="tag-row">
      <span v-for="tag in props.question.tags" :key="tag.id" class="tag">{{ tag.name }}</span>
    </div>
    <div class="meta-row">
      <span v-if="props.question.grade">
        {{ props.question.grade }} 年级{{ props.question.term === 2 ? "下" : "上" }}
        <template v-if="props.question.unitName"> · {{ props.question.unitName }}</template>
      </span>
      <span>{{ formatDate(props.question.createdAt) }}</span>
      <span v-if="props.question.lastAttempt">
        最近：{{ props.question.lastAttempt.result === "correct" ? "对" : "错" }}
      </span>
    </div>
  </article>
</template>
