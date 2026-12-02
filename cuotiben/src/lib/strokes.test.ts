import { describe, expect, it } from "vitest";
import {
  deserializeStrokes,
  pushStroke,
  redo,
  serializeStrokes,
  undo,
  type Stroke
} from "./strokes";

const stroke: Stroke = { points: [[1, 2, 0.5]], color: "#000", size: 3 };

describe("strokes", () => {
  it("撤销后重做恢复同一条笔迹", () => {
    let state = pushStroke({ strokes: [], redo: [] }, stroke);
    state = undo(state);
    expect(state.strokes).toHaveLength(0);
    state = redo(state);
    expect(state.strokes).toHaveLength(1);
    expect(state.strokes[0]).toEqual(stroke);
  });

  it("序列化往返一致", () => {
    const raw = serializeStrokes([stroke]);
    expect(deserializeStrokes(raw)).toEqual([stroke]);
  });

  it("坏数据返回空数组", () => {
    expect(deserializeStrokes("not-json")).toEqual([]);
    expect(deserializeStrokes("{}")).toEqual([]);
  });
});
