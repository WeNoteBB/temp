<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { compressImage } from "@/lib/image";
import { newId } from "@/lib/id";
import ImageEraser from "@/components/ImageEraser.vue";
import type { Capture, Notebook, Subject } from "@shared/types";

const route = useRoute();
const router = useRouter();
const notebookId = route.query.notebookId ? String(route.query.notebookId) : null;
const subjects = ref<Subject[]>([]);
const subjectId = ref<number | null>(null);
const files = ref<File[]>([]);
const previewUrl = ref("");
const busy = ref(false);
const step = ref("");
const error = ref("");
const batchKey = ref("");
const eraseOpen = ref(false);
const eraseIndex = ref(0);
const eraseSrc = ref("");

function refreshPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  previewUrl.value = files.value[0] ? URL.createObjectURL(files.value[0]) : "";
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = Array.from(input.files ?? []);
  files.value = selected;
  refreshPreview();
  batchKey.value = selected.length ? newId() : "";
}

function openErase(index: number) {
  const file = files.value[index];
  if (!file) return;
  if (eraseSrc.value) URL.revokeObjectURL(eraseSrc.value);
  eraseIndex.value = index;
  eraseSrc.value = URL.createObjectURL(file);
  eraseOpen.value = true;
}

function saveErased(blob: Blob) {
  const file = files.value[eraseIndex.value];
  if (!file) return;
  const replaced = new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
    type: "image/jpeg"
  });
  files.value = files.value.map((item, index) => (index === eraseIndex.value ? replaced : item));
  refreshPreview();
  batchKey.value = newId();
}

async function submit() {
  error.value = "";
  if (!files.value.length || !subjectId.value) {
    error.value = "请选择图片和科目";
    return;
  }
  busy.value = true;
  try {
    const created: Capture[] = [];
    for (let index = 0; index < files.value.length; index++) {
      const prefix = files.value.length > 1 ? `第 ${index + 1}/${files.value.length} 页：` : "";
      step.value = `${prefix}压缩图片…`;
      const blob = await compressImage(files.value[index]);
      step.value = `${prefix}上传原图…`;
      const pageKey = await uploadImage(blob, "capture");
      step.value = `${prefix}创建并排队切题…`;
      const capture = await api.post<Capture>("/captures", {
        pageKey,
        subjectId: subjectId.value,
        notebookId,
        clientKey: `${batchKey.value}-${index}`
      });
      created.push(capture);
    }
    router.push(created.length > 1 ? "/captures" : `/captures/${created[0].id}`);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "上传失败，请重试";
    step.value = "";
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    subjects.value = await api.get<Subject[]>("/subjects");
    subjectId.value = subjects.value[0]?.id ?? null;
    if (notebookId) {
      const notebook = await api.get<Notebook>(`/notebooks/${notebookId}`);
      subjectId.value = notebook.subjectId;
    }
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  }
});

onUnmounted(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  if (eraseSrc.value) URL.revokeObjectURL(eraseSrc.value);
});
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>拍题</h1>
      <div class="spacer" />
      <router-link class="btn ghost small" to="/captures">拍题记录</router-link>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <form class="form-card capture-form" @submit.prevent="submit">
      <label class="field">
        <span>科目</span>
        <select v-model.number="subjectId">
          <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>

      <label class="field">
        <span>整页拍照 / 选图（可多选）</span>
        <input type="file" accept="image/*" capture="environment" multiple @change="onFileChange" />
      </label>

      <p class="muted small">拍照前先裁掉姓名、学校等无关信息；多选会按页分别切题。</p>

      <img v-if="previewUrl" class="capture-preview" :src="previewUrl" alt="整页预览" />
      <p v-if="files.length > 1" class="muted small">已选 {{ files.length }} 页，当前预览第 1 页。</p>

      <div v-if="files.length" class="entry-list">
        <div v-for="(file, index) in files" :key="`${file.name}-${index}`" class="entry-row">
          <span class="entry-icon">{{ index + 1 }}</span>
          <span class="muted small" style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
            {{ file.name }}
          </span>
          <span class="spacer" />
          <button class="btn ghost small" type="button" @click="openErase(index)">擦除手写</button>
        </div>
      </div>

      <p v-if="busy" class="capture-steps">{{ step }}</p>

      <div class="form-actions">
        <router-link class="btn ghost" to="/">取消</router-link>
        <button class="btn primary" type="submit" :disabled="busy || !files.length">
          {{ busy ? "处理中…" : "上传并切题" }}
        </button>
      </div>
    </form>

    <ImageEraser v-model:open="eraseOpen" :src="eraseSrc" @save="saveErased" />
  </section>
</template>
