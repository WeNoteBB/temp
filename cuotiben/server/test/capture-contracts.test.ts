import { describe, expect, it } from "vitest";
import { clampBbox, MAX_CAPTURE_QUESTIONS } from "../../shared/geometry";
import {
  captureBoxesSchema,
  captureConfirmSchema,
  captureQuestionSchema,
  pageExtractionSchema
} from "../../shared/schemas";

const base = {
  clientId: "c1",
  bbox: [0.1, 0.2, 0.3, 0.4] as [number, number, number, number],
  stemMd: "题干",
  confidence: 0.9
};

describe("capture contracts", () => {
  it("clampBbox 把越界框收回页面内", () => {
    expect(clampBbox([1.2, 0.9, 0.5, 0.5])).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(clampBbox([0.1, 0.1, 0, 0])).toEqual([0.1, 0.1, 0.02, 0.02]);
    expect(clampBbox([0.5, 0.5, -0.2, -0.1])).toEqual([0.3, 0.4, 0.2, 0.1]);
  });

  it("captureQuestionSchema 拒绝非法置信度与空 clientId", () => {
    expect(captureQuestionSchema.safeParse(base).success).toBe(true);
    expect(captureQuestionSchema.safeParse({ ...base, confidence: 2 }).success).toBe(false);
    expect(captureQuestionSchema.safeParse({ ...base, clientId: "" }).success).toBe(false);
  });

  it("confirm 至少 1 题，boxes 允许 0 题", () => {
    expect(captureBoxesSchema.safeParse({ questions: [] }).success).toBe(true);
    expect(
      captureConfirmSchema.safeParse({ subjectId: 1, tagIds: [], questions: [] }).success
    ).toBe(false);
    expect(
      captureConfirmSchema.safeParse({ subjectId: 1, tagIds: [], questions: [base] }).success
    ).toBe(true);
  });

  it("一页题数上限由共享常量控制", () => {
    const tooMany = Array.from({ length: MAX_CAPTURE_QUESTIONS + 1 }, (_, index) => ({
      ...base,
      clientId: `c${index}`
    }));
    expect(captureBoxesSchema.safeParse({ questions: tooMany }).success).toBe(false);
  });

  it("pageExtractionSchema 不接受空题列表", () => {
    const ok = pageExtractionSchema.safeParse({
      questions: [{ bbox: base.bbox, stemMd: "题干", confidence: 0.8 }],
      provider: "mock",
      raw: {}
    });
    expect(ok.success).toBe(true);
    expect(pageExtractionSchema.safeParse({ questions: [], provider: "mock", raw: {} }).success).toBe(
      false
    );
  });
});
