<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { api, ApiError } from "@/api";
import { useAuthStore } from "@/stores/auth";
import type { Tag } from "@shared/types";

const auth = useAuthStore();
const tags = ref<Tag[]>([]);
const loading = ref(true);
const error = ref("");

const DIMENSIONS: Array<{ value: Tag["dimension"]; label: string }> = [
  { value: "grade", label: "年级" },
  { value: "unit", label: "单元" },
  { value: "type", label: "题型" },
  { value: "error_reason", label: "错因" },
  { value: "difficulty", label: "难度" },
  { value: "source", label: "来源" }
];

const form = reactive<{ dimension: Tag["dimension"]; name: string }>({
  dimension: "unit",
  name: ""
});

const customTags = computed(() => tags.value.filter((t) => t.userId));
const presetTags = computed(() => tags.value.filter((t) => !t.userId));

function dimensionLabel(dimension: string) {
  return DIMENSIONS.find((d) => d.value === dimension)?.label ?? dimension;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    tags.value = await api.get<Tag[]>("/tags");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function addTag() {
  if (!form.name.trim()) {
    error.value = "请输入标签名";
    return;
  }
  error.value = "";
  try {
    await api.post<Tag>("/tags", { dimension: form.dimension, name: form.name.trim() });
    form.name = "";
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "新增失败";
  }
}

async function removeTag(id: string) {
  if (!window.confirm("删除这个自定义标签？")) return;
  try {
    await api.del(`/tags/${id}`);
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "删除失败";
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <h1>设置</h1>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="pane settings-section">
      <h2>账号</h2>
      <div class="list-row">
        <span>手机号</span>
        <span class="spacer" />
        <span class="muted">{{ auth.user?.phone }}</span>
      </div>
    </div>

    <div class="pane settings-section">
      <h2>新增自定义标签</h2>
      <div class="search-row" style="margin-bottom: 0">
        <select v-model="form.dimension" class="btn" style="max-width: 140px">
          <option v-for="d in DIMENSIONS" :key="d.value" :value="d.value">{{ d.label }}</option>
        </select>
        <input v-model="form.name" placeholder="标签名，例如：第一单元" @keyup.enter="addTag" />
        <button class="btn primary" type="button" @click="addTag">新增</button>
      </div>
    </div>

    <div class="pane settings-section">
      <h2>我的标签</h2>
      <div v-if="loading" class="muted small">加载中…</div>
      <div v-else-if="customTags.length === 0" class="muted small">还没有自定义标签。</div>
      <div v-for="tag in customTags" :key="tag.id" class="list-row">
        <span class="badge">{{ dimensionLabel(tag.dimension) }}</span>
        <span>{{ tag.name }}</span>
        <span class="spacer" />
        <button class="btn danger small" type="button" @click="removeTag(tag.id)">删除</button>
      </div>
    </div>

    <div class="pane settings-section">
      <h2>预置标签（只读）</h2>
      <div class="tag-row">
        <span v-for="tag in presetTags" :key="tag.id" class="tag">{{ tag.name }}</span>
      </div>
    </div>
  </section>
</template>
