<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, ApiError } from "@/api";
import type { Tag } from "@shared/types";

const props = defineProps<{
  open: boolean;
  tags: Tag[];
  modelValue: string[];
  title?: string;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
  "update:modelValue": [value: string[]];
  created: [tag: Tag];
}>();

const DIM_LABELS: Record<string, string> = {
  grade: "年级",
  unit: "单元",
  type: "题型",
  error_reason: "错因",
  difficulty: "难度",
  source: "来源"
};

const DIMENSIONS: Array<{ value: Tag["dimension"]; label: string }> = [
  { value: "grade", label: "年级" },
  { value: "unit", label: "单元" },
  { value: "type", label: "题型" },
  { value: "error_reason", label: "错因" },
  { value: "difficulty", label: "难度" },
  { value: "source", label: "来源" }
];

const keyword = ref("");
const newName = ref("");
const newDimension = ref<Tag["dimension"]>("unit");
const adding = ref(false);
const error = ref("");

const visibleTags = computed(() => {
  const value = keyword.value.trim().toLowerCase();
  if (!value) return props.tags.filter((tag) => tag.active);
  return props.tags.filter((tag) => tag.active && tag.name.toLowerCase().includes(value));
});

const grouped = computed(() => {
  const map = new Map<string, Tag[]>();
  for (const tag of visibleTags.value) {
    const list = map.get(tag.dimension) ?? [];
    list.push(tag);
    map.set(tag.dimension, list);
  }
  return [...map.entries()];
});

const selected = computed(() => new Set(props.modelValue));

watch(
  () => props.open,
  (open) => {
    if (open) {
      keyword.value = "";
      error.value = "";
      newName.value = "";
    }
  }
);

function close() {
  emit("update:open", false);
}

function toggle(id: string) {
  const next = new Set(props.modelValue);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  emit("update:modelValue", [...next]);
}

async function addTag() {
  const name = newName.value.trim();
  if (!name) {
    error.value = "请输入标签名";
    return;
  }
  adding.value = true;
  error.value = "";
  try {
    const tag = await api.post<Tag>("/tags", { dimension: newDimension.value, name });
    newName.value = "";
    emit("created", tag);
    if (!selected.value.has(tag.id)) {
      emit("update:modelValue", [...props.modelValue, tag.id]);
    }
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "新增失败";
  } finally {
    adding.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="close">
      <div class="modal" role="dialog" aria-modal="true" :aria-label="title ?? '选择标签'">
        <div class="modal-head">
          <h2>{{ title ?? "选择标签" }}</h2>
          <span class="spacer" />
          <button class="btn ghost small modal-close" type="button" aria-label="关闭" @click="close">
            ×
          </button>
        </div>

        <input
          v-model="keyword"
          type="search"
          placeholder="搜索标签"
          style="width: 100%; padding: 11px 13px; border: 1px solid var(--border); border-radius: 13px; background: var(--card-muted); color: var(--text); outline: none"
        />

        <div v-if="grouped.length === 0" class="empty" style="padding: 28px 10px">没有匹配的标签。</div>
        <div v-for="[dim, list] in grouped" :key="dim" class="tag-modal-group" style="margin-top: 14px">
          <span class="filter-label">{{ DIM_LABELS[dim] ?? dim }}</span>
          <div class="tag-modal-list">
            <button
              v-for="tag in list"
              :key="tag.id"
              type="button"
              class="tag-option"
              :class="{ active: selected.has(tag.id) }"
              @click="toggle(tag.id)"
            >
              {{ selected.has(tag.id) ? "✓ " : "" }}{{ tag.name }}
            </button>
          </div>
        </div>

        <div class="tag-modal-add" style="margin-top: 16px">
          <select v-model="newDimension" class="btn" style="max-width: 110px">
            <option v-for="d in DIMENSIONS" :key="d.value" :value="d.value">{{ d.label }}</option>
          </select>
          <input
            v-model="newName"
            placeholder="新增标签"
            maxlength="40"
            @keyup.enter="addTag"
          />
          <button class="btn primary small" type="button" :disabled="adding" @click="addTag">
            {{ adding ? "…" : "添加" }}
          </button>
        </div>
        <p v-if="error" class="error" style="margin-top: 10px">{{ error }}</p>

        <div class="modal-actions">
          <button class="btn primary" type="button" @click="close">完成</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
