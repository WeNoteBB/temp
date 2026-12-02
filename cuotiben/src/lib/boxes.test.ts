import { describe, expect, it } from "vitest";
import { moveBox, resizeBox, toPercentStyle, unionBox } from "./boxes";

describe("box math", () => {
  it("moveBox 移动且不越界", () => {
    expect(moveBox([0.1, 0.1, 0.2, 0.2], 0.05, -0.05)).toEqual([0.15, 0.05, 0.2, 0.2]);
    expect(moveBox([0.1, 0.1, 0.2, 0.2], -1, -1)).toEqual([0, 0, 0.2, 0.2]);
    expect(moveBox([0.7, 0.7, 0.2, 0.2], 1, 1)).toEqual([0.8, 0.8, 0.2, 0.2]);
  });

  it("resizeBox 四角缩放，保留最小尺寸", () => {
    expect(resizeBox([0.2, 0.2, 0.4, 0.4], "nw", -0.1, -0.1)).toEqual([0.1, 0.1, 0.5, 0.5]);
    expect(resizeBox([0.2, 0.2, 0.4, 0.4], "se", 0.1, 0.1)).toEqual([0.2, 0.2, 0.5, 0.5]);
    expect(resizeBox([0.2, 0.2, 0.4, 0.4], "ne", 0.1, -0.1)).toEqual([0.2, 0.1, 0.5, 0.5]);
    expect(resizeBox([0.2, 0.2, 0.4, 0.4], "sw", -0.1, 0.1)).toEqual([0.1, 0.2, 0.5, 0.5]);
    expect(resizeBox([0.2, 0.2, 0.4, 0.4], "nw", 1, 1)).toEqual([0.58, 0.58, 0.02, 0.02]);
  });

  it("toPercentStyle 输出 CSS 百分比", () => {
    expect(toPercentStyle([0.1, 0.25, 0.5, 0.4])).toEqual({
      left: "10%",
      top: "25%",
      width: "50%",
      height: "40%"
    });
  });

  it("unionBox 合并两个框", () => {
    expect(unionBox([0.1, 0.1, 0.2, 0.2], [0.4, 0.3, 0.3, 0.3])).toEqual([
      0.1, 0.1, 0.6, 0.5
    ]);
  });
});
