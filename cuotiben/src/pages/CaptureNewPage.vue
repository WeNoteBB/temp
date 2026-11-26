<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { api, ApiError, uploadImage } from "@/api";
import { compressImage } from "@/lib/image";
import type { Capture, Subject } from "@shared/types";

const router = useRouter();
const subjects = ref<Subject[]>([]);
const subjectId = ref<number | null>(null);
const file = ref<File | null>(null);
const previewUrl = ref("");
const busy = ref(false);
const step = ref("");
const error = ref("");

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0] ?? null;
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  file.value = selected;
  previewUrl.value = selected ? URL.createObjectURL(selected) : "";
}

async function submit() {
  error.value = "";
  if (!file.value || !subjectId.value) {
    error.value = "请选择图片和科目";
    return;
  }
  busy.value = true;
  try {
    step.value = "压缩图片…";
    const blob = await compressImage(file.value);
    step.value = "上传原图…";
    const pageKey = await uploadImage(blob, "capture");
    step.value = "创建拍题记录…";
    const capture = await api.post<Capture>("/captures", {
      pageKey,
      subjectId: subjectId.value
    });
    step.value = "排队切题…";
    await api.post(`/captures/${capture.id}/process`);
    router.push(`/captures/${capture.id}`);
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
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  }
});

onUnmounted(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
});
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>拍题</h1>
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
        <span>整页拍照 / 选图</span>
        <input type="file" accept="image/*" capture="environment" @change="onFileChange" />
      </label>

      <p class="muted small">拍照前先裁掉姓名、学校等无关信息。</p>

      <img v-if="previewUrl" class="capture-preview" :src="previewUrl" alt="整页预览" />

      <p v-if="busy" class="capture-steps">{{ step }}</p>

      <div class="form-actions">
        <router-link class="btn ghost" to="/">取消</router-link>
        <button class="btn primary" type="submit" :disabled="busy || !file">
          {{ busy ? "处理中…" : "上传并切题" }}
        </button>
      </div>
    </form>
  </section>
</template>
