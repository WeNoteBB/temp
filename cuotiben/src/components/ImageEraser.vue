<script setup lang="ts">
import { nextTick, ref, watch } from "vue";

const props = defineProps<{
  open: boolean;
  src: string;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
  save: [blob: Blob];
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const brushSize = ref(36);
const drawing = ref(false);
const error = ref("");
let image: HTMLImageElement | null = null;
let lastX = 0;
let lastY = 0;

async function drawOriginal() {
  const canvas = canvasRef.value;
  if (!canvas || !image) return;
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);
}

watch(
  () => [props.open, props.src],
  async ([open]) => {
    if (!open) return;
    error.value = "";
    await nextTick();
    image = new Image();
    image.onload = () => {
      void drawOriginal();
    };
    image.onerror = () => {
      error.value = "图片加载失败";
    };
    image.src = props.src;
  },
  { immediate: true }
);

function point(event: PointerEvent) {
  const canvas = canvasRef.value;
  if (!canvas) return { x: 0, y: 0, scale: 1 };
  const rect = canvas.getBoundingClientRect();
  const scale = canvas.width / rect.width;
  return {
    x: (event.clientX - rect.left) * scale,
    y: (event.clientY - rect.top) * scale,
    scale
  };
}

function stroke(event: PointerEvent) {
  const canvas = canvasRef.value;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  const current = point(event);
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = brushSize.value * current.scale;
  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(current.x, current.y);
  ctx.stroke();
  lastX = current.x;
  lastY = current.y;
}

function onPointerDown(event: PointerEvent) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const current = point(event);
  lastX = current.x;
  lastY = current.y;
  drawing.value = true;
  canvas.setPointerCapture?.(event.pointerId);
  stroke(event);
}

function onPointerMove(event: PointerEvent) {
  if (!drawing.value) return;
  stroke(event);
}

function onPointerUp() {
  drawing.value = false;
}

function reset() {
  void drawOriginal();
}

function close() {
  emit("update:open", false);
}

function save() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  canvas.toBlob(
    (blob) => {
      if (!blob) {
        error.value = "导出图片失败";
        return;
      }
      emit("save", blob);
      close();
    },
    "image/jpeg",
    0.92
  );
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="close">
      <div class="modal" role="dialog" aria-modal="true" aria-label="擦除手写痕迹">
        <div class="modal-head">
          <h2>擦除手写痕迹</h2>
          <span class="spacer" />
          <button class="btn ghost small modal-close" type="button" aria-label="关闭" @click="close">
            ×
          </button>
        </div>
        <p class="muted small" style="margin-top: 0">
          用白色笔刷涂掉原图上的手写答案，保存后会替换当前页再上传切题。
        </p>
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px">
          <span class="muted small">笔刷</span>
          <input v-model.number="brushSize" type="range" min="8" max="120" step="4" style="flex: 1" />
          <button class="btn ghost small" type="button" @click="reset">重置</button>
        </div>
        <div style="max-height: 64vh; overflow: auto; border-radius: 14px; background: #fff">
          <canvas
            ref="canvasRef"
            style="display: block; width: 100%; height: auto; touch-action: none; cursor: crosshair"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
            @pointerleave="onPointerUp"
          />
        </div>
        <p v-if="error" class="error">{{ error }}</p>
        <div class="modal-actions">
          <button class="btn ghost" type="button" @click="close">取消</button>
          <button class="btn primary" type="button" @click="save">保存并替换</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
