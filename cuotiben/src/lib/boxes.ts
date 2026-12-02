import type { BBox } from "@shared/types";
import { clampBbox, MIN_BOX_SIZE } from "@shared/geometry";

export type Corner = "nw" | "ne" | "sw" | "se";

function round(value: number) {
  return Math.round(value * 1e5) / 1e5;
}

export function moveBox(box: BBox, dx: number, dy: number): BBox {
  const [x, y, w, h] = clampBbox(box);
  return [
    round(Math.min(Math.max(x + dx, 0), 1 - w)),
    round(Math.min(Math.max(y + dy, 0), 1 - h)),
    w,
    h
  ];
}

export function resizeBox(box: BBox, corner: Corner, dx: number, dy: number): BBox {
  const [x, y, w, h] = clampBbox(box);
  let left = x;
  let top = y;
  let right = x + w;
  let bottom = y + h;

  if (corner === "nw" || corner === "sw") {
    left = Math.min(Math.max(x + dx, 0), right - MIN_BOX_SIZE);
  }
  if (corner === "ne" || corner === "se") {
    right = Math.max(Math.min(x + w + dx, 1), left + MIN_BOX_SIZE);
  }
  if (corner === "nw" || corner === "ne") {
    top = Math.min(Math.max(y + dy, 0), bottom - MIN_BOX_SIZE);
  }
  if (corner === "sw" || corner === "se") {
    bottom = Math.max(Math.min(y + h + dy, 1), top + MIN_BOX_SIZE);
  }

  return [round(left), round(top), round(right - left), round(bottom - top)];
}

export function toPercentStyle(box: BBox) {
  const [x, y, w, h] = clampBbox(box);
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${w * 100}%`,
    height: `${h * 100}%`
  };
}

export function unionBox(a: BBox, b: BBox): BBox {
  const [ax, ay, aw, ah] = clampBbox(a);
  const [bx, by, bw, bh] = clampBbox(b);
  const left = Math.min(ax, bx);
  const top = Math.min(ay, by);
  const right = Math.max(ax + aw, bx + bw);
  const bottom = Math.max(ay + ah, by + bh);
  return clampBbox([left, top, right - left, bottom - top]).map(round) as BBox;
}
