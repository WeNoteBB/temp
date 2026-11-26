<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import type { BBox, CaptureQuestion } from "@shared/types";
import { clampBbox, MIN_BOX_SIZE } from "@shared/geometry";
import { moveBox, resizeBox, toPercentStyle, type Corner } from "@/lib/boxes";

const props = defineProps<{
  imageUrl: string;
  questions: CaptureQuestion[];
  selectedId: string | null;
}>();

const emit = defineEmits<{
  "update:questions": [questions: CaptureQuestion[]];
  "update:selectedId": [id: string | null];
  create: [bbox: BBox];
}>();

const layer = ref<HTMLDivElement | null>(null);
const drawing = ref(false);
const draft = ref<BBox | null>(null);
const corners: Corner[] = ["nw", "ne", "sw", "se"];

let mode: "move" | "resize" | "draw" | null = null;
let activeId = "";
let activeCorner: Corner = "se";
let startX = 0;
let startY = 0;
let startBox: BBox = [0, 0, MIN_BOX_SIZE, MIN_BOX_SIZE];
let pointerId = -1;
let moved = false;

function pointOf(event: PointerEvent) {
  const rect = layer.value!.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height
  };
}

function updateBox(id: string, bbox: BBox) {
  emit(
    "update:questions",
    props.questions.map((question) =>
      question.clientId === id ? { ...question, bbox } : question
    )
  );
}

function begin(event: PointerEvent) {
  pointerId = event.pointerId;
  moved = false;
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

function onBoxPointerDown(event: PointerEvent, question: CaptureQuestion) {
  event.stopPropagation();
  emit("update:selectedId", question.clientId);
  if (event.button !== 0 && event.pointerType === "mouse") return;
  mode = "move";
  activeId = question.clientId;
  startBox = question.bbox;
  const point = pointOf(event);
  startX = point.x;
  startY = point.y;
  begin(event);
}

function onHandlePointerDown(event: PointerEvent, question: CaptureQuestion, corner: Corner) {
  event.stopPropagation();
  emit("update:selectedId", question.clientId);
  mode = "resize";
  activeId = question.clientId;
  activeCorner = corner;
  startBox = question.bbox;
  const point = pointOf(event);
  startX = point.x;
  startY = point.y;
  begin(event);
}

function onLayerPointerDown(event: PointerEvent) {
  if (event.target !== layer.value) return;
  emit("update:selectedId", null);
  if (!drawing.value) return;
  const point = pointOf(event);
  mode = "draw";
  startX = point.x;
  startY = point.y;
  draft.value = clampBbox([point.x, point.y, MIN_BOX_SIZE, MIN_BOX_SIZE]);
  begin(event);
}

function onMove(event: PointerEvent) {
  if (event.pointerId !== pointerId || !layer.value) return;
  const point = pointOf(event);
  moved = moved || Math.abs(point.x - startX) > 0.001 || Math.abs(point.y - startY) > 0.001;
  if (mode === "move") {
    updateBox(activeId, moveBox(startBox, point.x - startX, point.y - startY));
  } else if (mode === "resize") {
    updateBox(activeId, resizeBox(startBox, activeCorner, point.x - startX, point.y - startY));
  } else if (mode === "draw") {
    const x = Math.min(startX, point.x);
    const y = Math.min(startY, point.y);
    draft.value = clampBbox([x, y, Math.abs(point.x - startX), Math.abs(point.y - startY)]);
  }
}

function onUp(event: PointerEvent) {
  if (event.pointerId !== pointerId) return;
  if (mode === "draw" && draft.value && moved) {
    emit("create", clampBbox(draft.value));
  }
  mode = null;
  draft.value = null;
  pointerId = -1;
  window.removeEventListener("pointermove", onMove);
  window.removeEventListener("pointerup", onUp);
  window.removeEventListener("pointercancel", onUp);
}

onBeforeUnmount(() => {
  window.removeEventListener("pointermove", onMove);
  window.removeEventListener("pointerup", onUp);
  window.removeEventListener("pointercancel", onUp);
});
</script>

<template>
  <div class="box-editor">
    <div class="box-editor-tools">
      <button class="btn small" :class="{ active: drawing }" type="button" @click="drawing = !drawing">
        {{ drawing ? "画框中…" : "补画框" }}
      </button>
      <span class="muted small">拖动框移动，四角缩放；共 {{ questions.length }} 个框</span>
    </div>

    <div class="box-editor-stage">
      <img class="box-page" :src="imageUrl" alt="整页试卷" draggable="false" />
      <div
        ref="layer"
        class="box-layer"
        :class="{ drawing }"
        @pointerdown="onLayerPointerDown"
      >
        <div
          v-for="question in questions"
          :key="question.clientId"
          class="capture-box"
          :class="{
            selected: question.clientId === selectedId,
            low: question.confidence < 0.6
          }"
          :style="toPercentStyle(question.bbox)"
          @pointerdown="onBoxPointerDown($event, question)"
        >
          <span
            v-for="corner in corners"
            :key="corner"
            class="box-handle"
            :class="corner"
            @pointerdown="onHandlePointerDown($event, question, corner)"
          />
        </div>
        <div v-if="draft" class="capture-box drafting" :style="toPercentStyle(draft)" />
      </div>
    </div>
  </div>
</template>
