<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { BBox, CaptureQuestion } from "@shared/types";
import { clampBbox, MAX_CAPTURE_QUESTIONS, MIN_BOX_SIZE } from "@shared/geometry";
import { moveBox, resizeBox, toPercentStyle, type Corner } from "@/lib/boxes";

const props = defineProps<{
  imageUrl: string;
  questions: CaptureQuestion[];
  selectedId: string | null;
  figureOwnerId: string | null;
}>();

const emit = defineEmits<{
  "update:questions": [questions: CaptureQuestion[]];
  "update:selectedId": [id: string | null];
  create: [bbox: BBox];
  "create-figure": [questionId: string, bbox: BBox];
  "remove-figure": [questionId: string, index: number];
  remove: [id: string];
}>();

const layer = ref<HTMLDivElement | null>(null);
const drawing = ref(false);
const draft = ref<BBox | null>(null);
const corners: Corner[] = ["nw", "ne", "sw", "se"];
const atMax = computed(() => props.questions.length >= MAX_CAPTURE_QUESTIONS);
const selectedFigures = computed(
  () => props.questions.find((question) => question.clientId === props.selectedId)?.figures ?? []
);
const figureTargetId = computed(() => props.figureOwnerId ?? props.selectedId);

let mode: "move" | "resize" | "draw" | null = null;
let activeId = "";
let activeCorner: Corner = "se";
let startX = 0;
let startY = 0;
let startBox: BBox = [0, 0, MIN_BOX_SIZE, MIN_BOX_SIZE];
let pointerId = -1;
let moved = false;
let drawingFigureId: string | null = null;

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
  window.addEventListener("pointercancel", onCancel);
}

function endPointer() {
  mode = null;
  draft.value = null;
  pointerId = -1;
  window.removeEventListener("pointermove", onMove);
  window.removeEventListener("pointerup", onUp);
  window.removeEventListener("pointercancel", onCancel);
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
  emit("update:selectedId", props.figureOwnerId ?? null);
  const canDraw = drawing.value || Boolean(props.figureOwnerId);
  if (!canDraw) return;
  if (!props.figureOwnerId && atMax.value) return;
  const point = pointOf(event);
  mode = "draw";
  drawingFigureId = props.figureOwnerId;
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
    const box = clampBbox(draft.value);
    if (drawingFigureId) emit("create-figure", drawingFigureId, box);
    else emit("create", box);
  }
  drawingFigureId = null;
  endPointer();
}

function onCancel(event: PointerEvent) {
  if (event.pointerId !== pointerId) return;
  endPointer();
}

function addDefaultBox() {
  if (atMax.value) return;
  const index = props.questions.length % 5;
  emit("create", clampBbox([0.08, 0.08 + index * 0.16, 0.84, 0.14]));
}

function onBoxFocus(question: CaptureQuestion) {
  emit("update:selectedId", question.clientId);
}

function onBoxKeydown(event: KeyboardEvent, question: CaptureQuestion) {
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    emit("remove", question.clientId);
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    emit("update:selectedId", question.clientId);
    return;
  }

  const step = event.shiftKey ? 0.05 : 0.01;
  if (event.shiftKey) {
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step]
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    emit(
      "update:questions",
      props.questions.map((item) =>
        item.clientId === question.clientId
          ? { ...item, bbox: resizeBox(item.bbox, "se", delta[0], delta[1]) }
          : item
      )
    );
    return;
  }

  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step]
  };
  const delta = moves[event.key];
  if (!delta) return;
  event.preventDefault();
  updateBox(question.clientId, moveBox(question.bbox, delta[0], delta[1]));
}

onBeforeUnmount(() => {
  window.removeEventListener("pointermove", onMove);
  window.removeEventListener("pointerup", onUp);
  window.removeEventListener("pointercancel", onCancel);
});
</script>

<template>
  <div class="box-editor">
    <div class="box-editor-tools">
      <button
        class="btn small"
        :class="{ active: drawing }"
        type="button"
        :disabled="atMax"
        @click="drawing = !drawing"
      >
        {{ drawing ? "画框中…" : "补画框" }}
      </button>
      <button class="btn small" type="button" :disabled="atMax" @click="addDefaultBox">
        新增题框
      </button>
      <span class="muted small">
        拖动框移动，四角缩放；方向键移动，Shift+方向键缩放；共 {{ questions.length }} /
        {{ MAX_CAPTURE_QUESTIONS }} 个框
      </span>
    </div>

    <div class="box-editor-stage">
      <img class="box-page" :src="imageUrl" alt="整页试卷" draggable="false" />
      <div
        ref="layer"
        class="box-layer"
        :class="{ drawing: drawing || figureOwnerId, 'figure-drawing': figureOwnerId }"
        @pointerdown="onLayerPointerDown"
      >
        <div
          v-for="(question, index) in questions"
          :key="question.clientId"
          class="capture-box"
          :class="{
            selected: question.clientId === selectedId,
            low: question.confidence < 0.6
          }"
          :style="toPercentStyle(question.bbox)"
          tabindex="0"
          role="group"
          :aria-label="`第 ${index + 1} 题框：方向键移动，Shift 加方向键缩放，Delete 删除`"
          @pointerdown="onBoxPointerDown($event, question)"
          @focus="onBoxFocus(question)"
          @keydown="onBoxKeydown($event, question)"
        >
          <span
            v-for="corner in corners"
            :key="corner"
            class="box-handle"
            :class="corner"
            @pointerdown="onHandlePointerDown($event, question, corner)"
          />
        </div>
        <div
          v-for="(figure, index) in selectedFigures"
          :key="`figure-${index}`"
          class="figure-box"
          :style="toPercentStyle(figure.bbox)"
        >
          <button
            class="figure-remove"
            type="button"
            aria-label="删除配图"
            @pointerdown.stop
            @click.stop="figureTargetId && emit('remove-figure', figureTargetId, index)"
          >
            ×
          </button>
        </div>
        <div
          v-if="draft"
          class="capture-box drafting"
          :class="{ 'figure-box': figureOwnerId }"
          :style="toPercentStyle(draft)"
        />
      </div>
    </div>
  </div>
</template>
