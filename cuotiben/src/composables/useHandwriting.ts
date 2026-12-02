import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { getStroke } from "perfect-freehand";
import { pushStroke, redo as redoState, undo as undoState, type Point, type Stroke } from "@/lib/strokes";

export type Tool = "pen" | "eraser" | "pan";
export type Background = "blank" | "lined" | "grid";

export function useHandwriting(canvasRef: Ref<HTMLCanvasElement | null>) {
  const strokes = ref<Stroke[]>([]);
  const redoStack = ref<Stroke[]>([]);
  const tool = ref<Tool>("pen");
  const color = ref("#1d2433");
  const size = ref(3);
  const eraserSize = ref(16);
  const allowFinger = ref(false);
  const background = ref<Background>("blank");
  const drawing = ref(false);
  const scale = ref(1);
  const panX = ref(0);
  const panY = ref(0);

  let current: Stroke | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panOriginX = 0;
  let panOriginY = 0;

  const canUndo = computed(() => strokes.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);
  const isEmpty = computed(() => strokes.value.length === 0);

  function ctx() {
    const canvas = canvasRef.value;
    if (!canvas) return null;
    return canvas.getContext("2d");
  }

  function resize() {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    const c = ctx();
    if (c) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    render();
  }

  function drawStroke(c: CanvasRenderingContext2D, stroke: Stroke) {
    if (stroke.points.length === 0) return;
    const outline = getStroke(stroke.points, {
      size: stroke.size,
      thinning: 0.5,
      smoothing: 0.5,
      streamline: 0.5,
      simulatePressure: false
    });
    if (outline.length === 0) return;
    c.beginPath();
    outline.forEach(([x, y], i) => {
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    });
    c.closePath();
    c.fillStyle = stroke.color;
    c.fill();
  }

  function drawBackground(c: CanvasRenderingContext2D, width: number, height: number) {
    if (background.value === "blank") return;
    const left = -panX.value / scale.value;
    const top = -panY.value / scale.value;
    const right = left + width / scale.value;
    const bottom = top + height / scale.value;
    const startX = Math.floor(left / 36) * 36;
    const startY = Math.floor(top / 36) * 36;
    c.save();
    c.strokeStyle = "#e5e7eb";
    c.lineWidth = 1 / scale.value;
    for (let y = startY; y <= bottom; y += 36) {
      c.beginPath();
      c.moveTo(left, y);
      c.lineTo(right, y);
      c.stroke();
    }
    if (background.value === "grid") {
      for (let x = startX; x <= right; x += 36) {
        c.beginPath();
        c.moveTo(x, top);
        c.lineTo(x, bottom);
        c.stroke();
      }
    }
    c.restore();
  }

  function render() {
    const canvas = canvasRef.value;
    const c = ctx();
    if (!canvas || !c) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, width, height);
    c.translate(panX.value, panY.value);
    c.scale(scale.value, scale.value);
    drawBackground(c, width, height);
    for (const stroke of strokes.value) drawStroke(c, stroke);
    c.restore();
  }

  function pointOf(e: PointerEvent): Point {
    const canvas = canvasRef.value!;
    const rect = canvas.getBoundingClientRect();
    const pressure = e.pressure > 0 ? e.pressure : 0.5;
    return [
      (e.clientX - rect.left - panX.value) / scale.value,
      (e.clientY - rect.top - panY.value) / scale.value,
      pressure
    ];
  }

  function canDraw(e: PointerEvent) {
    if (e.pointerType === "pen" || e.pointerType === "mouse") return true;
    return allowFinger.value && e.pointerType === "touch";
  }

  function eraseAt(e: PointerEvent) {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - panX.value) / scale.value;
    const y = (e.clientY - rect.top - panY.value) / scale.value;
    const radius = eraserSize.value / scale.value;
    for (let i = strokes.value.length - 1; i >= 0; i--) {
      const hit = strokes.value[i].points.some(
        ([px, py]) => Math.hypot(px - x, py - y) <= radius
      );
      if (hit) {
        strokes.value = strokes.value.filter((_, index) => index !== i);
        redoStack.value = [];
        render();
        return;
      }
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (tool.value === "pan") {
      e.preventDefault();
      panning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panOriginX = panX.value;
      panOriginY = panY.value;
      canvasRef.value?.setPointerCapture?.(e.pointerId);
      return;
    }
    if (!canDraw(e)) return;
    e.preventDefault();
    if (tool.value === "eraser") {
      eraseAt(e);
      return;
    }
    drawing.value = true;
    canvasRef.value?.setPointerCapture?.(e.pointerId);
    current = { points: [pointOf(e)], color: color.value, size: size.value };
    strokes.value = pushStroke({ strokes: strokes.value, redo: redoStack.value }, current).strokes;
    redoStack.value = [];
    render();
  }

  function onPointerMove(e: PointerEvent) {
    if (panning) {
      panX.value = panOriginX + (e.clientX - panStartX);
      panY.value = panOriginY + (e.clientY - panStartY);
      render();
      return;
    }
    if (tool.value === "eraser" && (e.buttons || e.pointerType === "pen")) {
      eraseAt(e);
      return;
    }
    if (!drawing.value || !current) return;
    if (!canDraw(e)) return;
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
    for (const ev of events) current.points.push(pointOf(ev));
    render();
  }

  function onPointerUp() {
    drawing.value = false;
    panning = false;
    current = null;
  }

  function zoomBy(factor: number) {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const oldScale = scale.value;
    const next = Math.min(4, Math.max(0.5, oldScale * factor));
    if (next === oldScale) return;
    const rect = canvas.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    panX.value = centerX - ((centerX - panX.value) / oldScale) * next;
    panY.value = centerY - ((centerY - panY.value) / oldScale) * next;
    scale.value = next;
    render();
  }

  function resetView() {
    scale.value = 1;
    panX.value = 0;
    panY.value = 0;
    render();
  }

  function undo() {
    const next = undoState({ strokes: strokes.value, redo: redoStack.value });
    strokes.value = next.strokes;
    redoStack.value = next.redo;
    render();
  }

  function redo() {
    const next = redoState({ strokes: strokes.value, redo: redoStack.value });
    strokes.value = next.strokes;
    redoStack.value = next.redo;
    render();
  }

  function clear() {
    strokes.value = [];
    redoStack.value = [];
    render();
  }

  function setStrokes(next: Stroke[]) {
    strokes.value = next;
    redoStack.value = [];
    render();
  }

  async function toBlob(): Promise<Blob | null> {
    const canvas = canvasRef.value;
    if (!canvas) return null;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.floor(width * 2));
    off.height = Math.max(1, Math.floor(height * 2));
    const c = off.getContext("2d");
    if (!c) return null;
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, off.width, off.height);
    c.scale(2, 2);
    c.translate(panX.value, panY.value);
    c.scale(scale.value, scale.value);
    drawBackground(c, width, height);
    for (const stroke of strokes.value) drawStroke(c, stroke);
    return new Promise((resolve) => {
      off.toBlob((blob) => resolve(blob), "image/webp", 0.85);
    });
  }

  onMounted(() => {
    resizeObserver = new ResizeObserver(() => resize());
    if (canvasRef.value) resizeObserver.observe(canvasRef.value);
    resize();
  });

  onBeforeUnmount(() => {
    resizeObserver?.disconnect();
  });

  return {
    strokes,
    tool,
    color,
    size,
    eraserSize,
    allowFinger,
    background,
    scale,
    panX,
    panY,
    canUndo,
    canRedo,
    isEmpty,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    undo,
    redo,
    clear,
    setStrokes,
    zoomBy,
    resetView,
    toBlob
  };
}
