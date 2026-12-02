import type { BBox } from "./types";

export const MIN_BOX_SIZE = 0.02;
export const MAX_CAPTURE_QUESTIONS = 20;

export function clampBbox(bbox: BBox): BBox {
  let [x, y, w, h] = bbox;
  if (w < 0) {
    x += w;
    w = -w;
  }
  if (h < 0) {
    y += h;
    h = -h;
  }
  w = Math.min(Math.max(w, MIN_BOX_SIZE), 1);
  h = Math.min(Math.max(h, MIN_BOX_SIZE), 1);
  x = Math.min(Math.max(x, 0), 1 - w);
  y = Math.min(Math.max(y, 0), 1 - h);
  return [x, y, w, h];
}
