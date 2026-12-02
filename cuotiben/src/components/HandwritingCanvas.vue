<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { get, set } from "idb-keyval";
import { useHandwriting } from "@/composables/useHandwriting";
import { deserializeStrokes, serializeStrokes } from "@/lib/strokes";

const props = defineProps<{
  questionId?: string;
  height?: number;
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const hw = useHandwriting(canvasRef);
const {
  tool,
  color,
  size,
  eraserSize,
  allowFinger,
  background,
  scale,
  canUndo,
  canRedo,
  strokes
} = hw;
const fullscreen = ref(false);
const COLORS = ["#1d2433", "#2f6fed", "#d64545", "#1f8a5b"];

let timer: number | undefined;

function draftKey() {
  return props.questionId ? `draft:question:${props.questionId}` : "";
}

async function saveDraft() {
  const key = draftKey();
  if (!key) return;
  await set(key, serializeStrokes(strokes.value));
}

async function loadDraft() {
  const key = draftKey();
  if (!key) return;
  const raw = await get<string>(key);
  if (raw) hw.setStrokes(deserializeStrokes(raw));
}

onMounted(async () => {
  await loadDraft();
  timer = window.setInterval(saveDraft, 3000);
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
  saveDraft();
});

defineExpose({
  toBlob: hw.toBlob,
  clear: hw.clear,
  isEmpty: () => hw.isEmpty.value
});
</script>

<template>
  <div>
    <div class="canvas-toolbar">
      <button class="btn" :class="{ active: tool === 'pen' }" type="button" @click="tool = 'pen'">笔</button>
      <button class="btn" :class="{ active: tool === 'eraser' }" type="button" @click="tool = 'eraser'">橡皮</button>
      <button class="btn" :class="{ active: tool === 'pan' }" type="button" @click="tool = 'pan'">移动</button>
      <button class="btn" type="button" :disabled="!canUndo" @click="hw.undo">撤销</button>
      <button class="btn" type="button" :disabled="!canRedo" @click="hw.redo">重做</button>
      <button class="btn" type="button" @click="hw.clear">清空</button>
      <button class="btn" :class="{ active: allowFinger }" type="button" @click="allowFinger = !allowFinger">
        手指绘制
      </button>
      <button class="btn" :class="{ active: background === 'blank' }" type="button" @click="background = 'blank'">
        空白
      </button>
      <button class="btn" :class="{ active: background === 'lined' }" type="button" @click="background = 'lined'">
        横线
      </button>
      <button class="btn" :class="{ active: background === 'grid' }" type="button" @click="background = 'grid'">
        方格
      </button>
      <button class="btn" type="button" @click="hw.zoomBy(0.8)">－</button>
      <span class="muted small">{{ Math.round(scale * 100) }}%</span>
      <button class="btn" type="button" @click="hw.zoomBy(1.25)">＋</button>
      <button class="btn" type="button" @click="hw.resetView">复位</button>
      <button class="btn" type="button" @click="fullscreen = !fullscreen">
        {{ fullscreen ? "退出全屏" : "全屏" }}
      </button>
      <span v-for="preset in COLORS" :key="preset" class="color-dot-wrap">
        <button
          class="color-dot"
          :class="{ active: color === preset }"
          :style="{ background: preset }"
          type="button"
          :aria-label="`笔色 ${preset}`"
          @click="color = preset"
        />
      </span>
      <input v-model="color" type="color" aria-label="笔迹颜色" />
      <label class="muted small">
        粗细
        <input v-model.number="size" type="range" min="1" max="20" step="0.5" aria-label="笔迹粗细" />
      </label>
      <label v-if="tool === 'eraser'" class="muted small">
        橡皮
        <input v-model.number="eraserSize" type="range" min="4" max="40" step="1" aria-label="橡皮大小" />
      </label>
    </div>
    <div class="canvas-wrap" :class="{ fullscreen }">
      <button
        v-if="fullscreen"
        class="btn small fullscreen-exit"
        type="button"
        @click="fullscreen = false"
      >
        退出全屏
      </button>
      <canvas
        ref="canvasRef"
        class="handwriting-canvas"
        :style="{ height: `${height ?? 360}px` }"
        @pointerdown="hw.onPointerDown"
        @pointermove="hw.onPointerMove"
        @pointerup="hw.onPointerUp"
        @pointercancel="hw.onPointerUp"
        @pointerleave="hw.onPointerUp"
      />
    </div>
  </div>
</template>
