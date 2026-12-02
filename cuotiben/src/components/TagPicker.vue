<script setup lang="ts">
import { computed } from "vue";
import type { Tag } from "@shared/types";

const props = defineProps<{
  tags: Tag[];
  modelValue: string[];
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string[]];
}>();

const DIM_LABELS: Record<string, string> = {
  grade: "年级",
  unit: "单元",
  type: "题型",
  error_reason: "错因",
  difficulty: "难度",
  source: "来源"
};

const grouped = computed(() => {
  const map = new Map<string, Tag[]>();
  for (const tag of props.tags) {
    const list = map.get(tag.dimension) ?? [];
    list.push(tag);
    map.set(tag.dimension, list);
  }
  return [...map.entries()];
});

function toggle(id: string) {
  const set = new Set(props.modelValue);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  emit("update:modelValue", [...set]);
}
</script>

<template>
  <div>
    <div v-for="[dim, list] in grouped" :key="dim" class="filter-group">
      <span class="filter-label">{{ DIM_LABELS[dim] ?? dim }}</span>
      <button
        v-for="tag in list"
        :key="tag.id"
        type="button"
        class="tag-option"
        :class="{ active: modelValue.includes(tag.id) }"
        @click="toggle(tag.id)"
      >
        {{ tag.name }}
      </button>
    </div>
    <p v-if="tags.length === 0" class="muted small">暂无标签，去设置页新增。</p>
  </div>
</template>
