import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { getStroke } from "perfect-freehand";
import { pushStroke, redo as redoState, undo as undoState, type Point, type Stroke } from "@/lib/strokes";

export type Tool = "pen" | "eraser";
export type Background = "blank" | "lined" | "grid";

export function useHandwriting(canvasRef: Ref<HTMLCanvasElement | null>) {
  const strokes = ref<Stroke[]>([]);
  const redoStack = ref<Stroke[]>([]);
  const tool = ref<Tool>("pen");
  const color = ref("#1d2433");
  const size = ref(3);
  const allowFinger = ref(false);
  const background = ref<Background>("blank");
  const drawing = ref(false);

  let current: Stroke | null = null;
  let resizeObserver: ResizeObserver | null = null;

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
    c.save();
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, width, height);
    if (background.value !== "blank") {
      c.strokeStyle = "#e5e7eb";
      c.lineWidth = 1;
      for (let y = 36; y < height; y += 36) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(width, y);
        c.stroke();
      }
      if (background.value === "grid") {
        for (let x = 36; x < width; x += 36) {
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, height);
          c.stroke();
        }
      }
    }
    c.restore();
  }

  function render() {
    const canvas = canvasRef.value;
    const c = ctx();
    if (!canvas || !c) return;
    const dpr = window.devicePixelRatio || 1;
    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    c.clearRect(0, 0, width, height);
    drawBackground(c, width, height);
    for (const stroke of strokes.value) drawStroke(c, stroke);
    c.restore();
  }

  function pointOf(e: PointerEvent): Point {
    const canvas = canvasRef.value!;
    const rect = canvas.getBoundingClientRect();
    const pressure = e.pressure > 0 ? e.pressure : 0.5;
    return [e.clientX - rect.left, e.clientY - rect.top, pressure];
  }

  function canDraw(e: PointerEvent) {
    if (e.pointerType === "pen" || e.pointerType === "mouse") return true;
    return allowFinger.value && e.pointerType === "touch";
  }

  function eraseAt(e: PointerEvent) {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const radius = 14;
    for (let i = strokes.value.length - 1; i >= 0; i--) {
      const hit = strokes.value[i].points.some(([px, py]) => Math.hypot(px - x, py - y) <= radius);
      if (hit) {
        strokes.value = strokes.value.filter((_, index) => index !== i);
        redoStack.value = [];
        render();
        return;
      }
    }
  }

  function onPointerDown(e: PointerEvent) {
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
    current = null;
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
    allowFinger,
    background,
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
    toBlob
  };
}
