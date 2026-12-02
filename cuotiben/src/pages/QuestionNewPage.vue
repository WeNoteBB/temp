<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { api, ApiError } from "@/api";
import TagPickerModal from "@/components/TagPickerModal.vue";
import { listUnits } from "@shared/curriculum";
import type { Question, QuestionOption, QuestionType, Subject, SubjectCode, Tag } from "@shared/types";

const router = useRouter();
const subjects = ref<Subject[]>([]);
const tags = ref<Tag[]>([]);
const loading = ref(false);
const tagModalOpen = ref(false);
const error = ref("");

const form = reactive({
  subjectId: null as number | null,
  stemMd: "",
  source: "",
  tagIds: [] as string[],
  questionType: "subjective" as QuestionType,
  options: [
    { label: "A", textMd: "" },
    { label: "B", textMd: "" },
    { label: "C", textMd: "" },
    { label: "D", textMd: "" }
  ] as QuestionOption[],
  blankCount: 1,
  blankAnswers: [""] as string[],
  answerKey: "",
  grade: null as number | null,
  term: 1 as number | null,
  unitName: ""
});

const subject = computed(() => subjects.value.find((item) => item.id === form.subjectId));
const subjectCode = computed<SubjectCode>(() => subject.value?.code ?? "chinese");
const units = computed(() => listUnits(subjectCode.value, form.grade, form.term as 1 | 2 | null));
const selectedTags = computed(() => tags.value.filter((tag) => form.tagIds.includes(tag.id)));

const TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: "choice", label: "选择题" },
  { value: "fill", label: "填空题" },
  { value: "subjective", label: "主观题" }
];

watch(
  () => form.blankCount,
  (count) => {
    const size = Math.max(1, Math.min(20, Math.round(count || 1)));
    form.blankCount = size;
    form.blankAnswers = Array.from({ length: size }, (_, index) => form.blankAnswers[index] ?? "");
  }
);

watch(
  () => form.subjectId,
  () => {
    form.grade = null;
    form.term = 1;
    form.unitName = "";
  }
);

watch(
  () => form.unitName,
  (value) => {
    if (value) form.source = form.source || value;
  }
);

async function load() {
  try {
    const [s, t] = await Promise.all([api.get<Subject[]>("/subjects"), api.get<Tag[]>("/tags")]);
    subjects.value = s;
    tags.value = t;
    if (!form.subjectId && s.length) form.subjectId = s[0].id;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "加载失败";
  }
}

function addOption() {
  if (form.options.length >= 10) return;
  const label = String.fromCharCode(65 + form.options.length);
  form.options.push({ label, textMd: "" });
}

function removeOption(index: number) {
  if (form.options.length <= 2) return;
  form.options.splice(index, 1);
  form.options.forEach((option, i) => {
    option.label = String.fromCharCode(65 + i);
  });
}

function onTagCreated(tag: Tag) {
  tags.value = [...tags.value, tag];
}

async function submit() {
  error.value = "";
  if (!form.subjectId) {
    error.value = "请选择科目";
    return;
  }
  if (!form.stemMd.trim()) {
    error.value = "请填写题干";
    return;
  }
  if (form.questionType === "choice") {
    const valid = form.options.filter((option) => option.textMd.trim());
    if (valid.length < 2) {
      error.value = "选择题至少填写两个选项";
      return;
    }
  }
  loading.value = true;
  try {
    const options =
      form.questionType === "choice"
        ? form.options.filter((option) => option.textMd.trim())
        : null;
    const answerKey =
      form.questionType === "choice"
        ? form.answerKey.trim() || null
        : form.questionType === "fill"
          ? form.blankAnswers.map((item) => item.trim()).join("||")
          : null;
    const question = await api.post<Question>("/questions", {
      subjectId: form.subjectId,
      stemMd: form.stemMd,
      source: form.source || null,
      tagIds: form.tagIds,
      questionType: form.questionType,
      options,
      blankCount: form.questionType === "fill" ? form.blankCount : 0,
      answerKey,
      grade: form.grade,
      term: form.term,
      unitName: form.unitName || null
    });
    router.push(`/questions/${question.id}`);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "保存失败";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section>
    <div class="page-head">
      <router-link class="btn ghost small" to="/">返回</router-link>
      <h1>新增错题</h1>
    </div>

    <form class="form-card" @submit.prevent="submit">
      <div class="curriculum-row">
        <label class="field">
          <span>科目</span>
          <select v-model.number="form.subjectId">
            <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </label>
        <label class="field">
          <span>年级</span>
          <select v-model.number="form.grade">
            <option :value="null">不指定</option>
            <option v-for="grade in [1, 2, 3, 4, 5, 6]" :key="grade" :value="grade">{{ grade }} 年级</option>
          </select>
        </label>
        <label class="field unit-field">
          <span>单元</span>
          <select v-model="form.unitName" :disabled="!form.grade">
            <option value="">不指定</option>
            <option v-for="unit in units" :key="unit" :value="unit">{{ unit }}</option>
          </select>
        </label>
      </div>

      <div class="field">
        <span>题型</span>
        <div class="segmented">
          <button
            v-for="item in TYPE_OPTIONS"
            :key="item.value"
            type="button"
            :class="{ active: form.questionType === item.value }"
            @click="form.questionType = item.value"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <label class="field">
        <span>题干（支持 Markdown / LaTeX）</span>
        <textarea v-model="form.stemMd" placeholder="例如：计算 1/2 + 1/3 = ?" />
      </label>

      <template v-if="form.questionType === 'choice'">
        <div class="field">
          <span>选项</span>
          <div class="option-list">
            <div v-for="(option, index) in form.options" :key="index" style="display: flex; gap: 8px">
              <span class="option-label" style="margin-top: 4px">{{ option.label }}</span>
              <input
                v-model="option.textMd"
                class="blank-input"
                :placeholder="`选项 ${option.label}`"
                style="flex: 1"
              />
              <button
                class="btn ghost small"
                type="button"
                style="flex: none"
                @click="removeOption(index)"
              >
                删除
              </button>
            </div>
          </div>
          <button class="btn ghost small" type="button" style="align-self: flex-start" @click="addOption">
            + 添加选项
          </button>
        </div>
        <label class="field">
          <span>正确答案（单选）</span>
          <select v-model="form.answerKey" class="blank-input">
            <option value="">暂不设置</option>
            <option v-for="option in form.options" :key="option.label" :value="option.label">
              {{ option.label }}
            </option>
          </select>
        </label>
      </template>

      <template v-else-if="form.questionType === 'fill'">
        <label class="field">
          <span>空格数量</span>
          <input v-model.number="form.blankCount" type="number" min="1" max="20" />
        </label>
        <div class="field">
          <span>参考答案（每个空一行，可留空）</span>
          <div class="blank-list">
            <input
              v-for="(_, index) in form.blankAnswers"
              :key="index"
              v-model="form.blankAnswers[index]"
              class="blank-input"
              :placeholder="`第 ${index + 1} 空的答案`"
            />
          </div>
        </div>
      </template>

      <div class="curriculum-row">
        <label class="field">
          <span>学期</span>
          <select v-model.number="form.term">
            <option :value="1">上册</option>
            <option :value="2">下册</option>
          </select>
        </label>
        <label class="field">
          <span>来源（可选）</span>
          <input v-model="form.source" placeholder="教材 / 试卷 / 作业" />
        </label>
      </div>

      <div class="field">
        <span>标签</span>
        <button class="tag-trigger" type="button" @click="tagModalOpen = true">
          <template v-if="selectedTags.length">
            <span v-for="tag in selectedTags" :key="tag.id" class="tag-chip">{{ tag.name }}</span>
          </template>
          <span v-else class="placeholder">点击选择标签，可搜索或新增</span>
          <span class="spacer" style="flex: 1" />
          <span class="muted small">›</span>
        </button>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
      <div class="form-actions">
        <router-link class="btn ghost" to="/">取消</router-link>
        <button class="btn primary" type="submit" :disabled="loading">
          {{ loading ? "保存中…" : "保存" }}
        </button>
      </div>
    </form>

    <TagPickerModal
      v-model:open="tagModalOpen"
      v-model="form.tagIds"
      :tags="tags"
      title="选择标签"
      @created="onTagCreated"
    />
  </section>
</template>
