export type Point = [number, number, number];

export interface Stroke {
  points: Point[];
  color: string;
  size: number;
}

export interface StrokeState {
  strokes: Stroke[];
  redo: Stroke[];
}

export function emptyState(): StrokeState {
  return { strokes: [], redo: [] };
}

export function pushStroke(state: StrokeState, stroke: Stroke): StrokeState {
  return { strokes: [...state.strokes, stroke], redo: [] };
}

export function undo(state: StrokeState): StrokeState {
  if (state.strokes.length === 0) return state;
  const last = state.strokes[state.strokes.length - 1];
  return { strokes: state.strokes.slice(0, -1), redo: [last, ...state.redo] };
}

export function redo(state: StrokeState): StrokeState {
  if (state.redo.length === 0) return state;
  const [first, ...rest] = state.redo;
  return { strokes: [...state.strokes, first], redo: rest };
}

export function clearStrokes(): StrokeState {
  return emptyState();
}

export function serializeStrokes(strokes: Stroke[]): string {
  return JSON.stringify(strokes);
}

export function deserializeStrokes(raw: string | null | undefined): Stroke[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (s): s is Stroke =>
        !!s &&
        Array.isArray(s.points) &&
        typeof s.color === "string" &&
        typeof s.size === "number"
    );
  } catch {
    return [];
  }
}
