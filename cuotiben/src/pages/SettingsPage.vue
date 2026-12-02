<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import { useAuthStore } from "@/stores/auth";
import { useThemeStore, type ThemeMode } from "@/stores/theme";
import type { Tag } from "@shared/types";

const auth = useAuthStore();
const theme = useThemeStore();
const router = useRouter();
const tags = ref<Tag[]>([]);
const loading = ref(true);
const error = ref("");
const editingId = ref<string | null>(null);
const editName = ref("");
const storage = ref<{ files: number; bytes: number } | null>(null);
const exporting = ref(false);
const deleting = ref(false);
const loggingOut = ref(false);

const THEMES: Array<{ value: ThemeMode; label: string; icon: string }> = [
  { value: "system", label: "跟随系统", icon: "◐" },
  { value: "light", label: "浅色", icon: "☀" },
  { value: "dark", label: "深色", icon: "☾" }
];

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

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function loadStorage() {
  try {
    storage.value = await api.get<{ files: number; bytes: number }>("/stats/storage");
  } catch {
    storage.value = null;
  }
}

async function exportData() {
  exporting.value = true;
  error.value = "";
  try {
    const res = await fetch("/api/account/export", { credentials: "include" });
    if (!res.ok) throw new Error(`导出失败（${res.status}）`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cuotiben-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    error.value = e instanceof Error ? e.message : "导出失败";
  } finally {
    exporting.value = false;
  }
}

async function logout() {
  loggingOut.value = true;
  error.value = "";
  try {
    await auth.logout();
    await router.replace("/login");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "退出失败";
  } finally {
    loggingOut.value = false;
  }
}

async function deleteAccount() {
  if (!window.confirm("注销会永久删除所有错题、订正记录和图片，确定继续？")) return;
  if (!window.confirm("此操作不可恢复，确认注销？")) return;
  deleting.value = true;
  error.value = "";
  try {
    await api.del("/account");
    auth.user = null;
    await router.replace("/login");
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "注销失败";
  } finally {
    deleting.value = false;
  }
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    tags.value = await api.get<Tag[]>("/tags?includeInactive=1");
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

function startRename(tag: Tag) {
  editingId.value = tag.id;
  editName.value = tag.name;
}

function cancelRename() {
  editingId.value = null;
  editName.value = "";
}

async function saveRename(tag: Tag) {
  const name = editName.value.trim();
  if (!name) {
    error.value = "标签名不能为空";
    return;
  }
  if (name === tag.name) {
    cancelRename();
    return;
  }
  try {
    await api.patch(`/tags/${tag.id}`, { name });
    cancelRename();
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "重命名失败";
  }
}

async function toggleActive(tag: Tag) {
  try {
    await api.patch(`/tags/${tag.id}`, { active: !tag.active });
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "更新失败";
  }
}

async function moveTag(tag: Tag, direction: -1 | 1) {
  const siblings = tags.value
    .filter((item) => item.userId && item.dimension === tag.dimension)
    .sort((a, b) => a.sort - b.sort);
  const index = siblings.findIndex((item) => item.id === tag.id);
  const target = siblings[index + direction];
  if (index < 0 || !target) return;
  const ids = siblings.map((item) => item.id);
  [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
  try {
    await Promise.all(ids.map((id, sort) => api.patch(`/tags/${id}`, { sort })));
    await load();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "排序失败";
  }
}

onMounted(async () => {
  await Promise.all([load(), loadStorage()]);
});
</script>

<template>
  <section>
    <div class="page-head">
      <h1>我的</h1>
      <span class="badge">{{ auth.user?.phone }}</span>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="pane settings-section">
      <h2>外观</h2>
      <div class="theme-switch">
        <button
          v-for="item in THEMES"
          :key="item.value"
          type="button"
          :class="{ active: theme.mode === item.value }"
          @click="theme.setMode(item.value)"
        >
          {{ item.icon }} {{ item.label }}
        </button>
      </div>
      <p class="muted small" style="margin: 10px 0 0">
        当前显示：{{ theme.resolved === "dark" ? "深色" : "浅色" }}。跟随系统会自动响应设备设置。
      </p>
    </div>

    <div class="pane settings-section">
      <h2>学习</h2>
      <div class="entry-list">
        <router-link class="entry-row" to="/captures">
          <span class="entry-icon">拍</span>
          <span>拍题记录</span>
          <span class="spacer" />
          <span class="muted small">›</span>
        </router-link>
        <router-link class="entry-row" to="/review">
          <span class="entry-icon">复</span>
          <span>复习</span>
          <span class="spacer" />
          <span class="muted small">›</span>
        </router-link>
        <router-link class="entry-row" to="/stats">
          <span class="entry-icon">统</span>
          <span>统计</span>
          <span class="spacer" />
          <span class="muted small">›</span>
        </router-link>
      </div>
    </div>

    <div class="pane settings-section">
      <h2>账号</h2>
      <div class="list-row">
        <span>手机号</span>
        <span class="spacer" />
        <span class="muted">{{ auth.user?.phone }}</span>
      </div>
      <div class="list-row">
        <span>存储用量</span>
        <span class="spacer" />
        <span class="muted">
          {{ storage ? `${storage.files} 个文件 · ${formatBytes(storage.bytes)}` : "加载中…" }}
        </span>
      </div>
      <div class="form-actions" style="margin-top: 12px">
        <button class="btn" type="button" :disabled="exporting" @click="exportData">
          {{ exporting ? "导出中…" : "导出数据" }}
        </button>
        <button class="btn" type="button" :disabled="loggingOut" @click="logout">
          {{ loggingOut ? "退出中…" : "退出登录" }}
        </button>
        <button class="btn danger" type="button" :disabled="deleting" @click="deleteAccount">
          {{ deleting ? "注销中…" : "注销账号" }}
        </button>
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
      <div
        v-for="tag in customTags"
        :key="tag.id"
        class="list-row tag-manage-row"
        :class="{ inactive: !tag.active }"
      >
        <span class="badge">{{ dimensionLabel(tag.dimension) }}</span>
        <template v-if="editingId === tag.id">
          <input
            v-model="editName"
            class="tag-rename-input"
            maxlength="40"
            @keyup.enter="saveRename(tag)"
            @keyup.esc="cancelRename"
          />
          <button class="btn primary small" type="button" @click="saveRename(tag)">保存</button>
          <button class="btn ghost small" type="button" @click="cancelRename">取消</button>
        </template>
        <template v-else>
          <span>{{ tag.name }}</span>
          <span v-if="!tag.active" class="badge">已停用</span>
          <span class="spacer" />
          <button class="btn ghost small" type="button" @click="startRename(tag)">改名</button>
          <button class="btn ghost small" type="button" @click="moveTag(tag, -1)">上移</button>
          <button class="btn ghost small" type="button" @click="moveTag(tag, 1)">下移</button>
          <button class="btn ghost small" type="button" @click="toggleActive(tag)">
            {{ tag.active ? "停用" : "启用" }}
          </button>
          <button class="btn danger small" type="button" @click="removeTag(tag.id)">删除</button>
        </template>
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
