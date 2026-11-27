import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";
import { createOcrProvider } from "../providers/ocr";
import { MockOcrProvider } from "../providers/mock-ocr";
import { QwenOcrProvider } from "../providers/qwen-ocr";
import {
  normalizeQwenBbox,
  normalizeQwenQuestions,
  parseQwenOcrOutput
} from "../providers/qwen-ocr";

describe("qwen ocr", () => {
  it("能从 Markdown 代码块里提取 JSON", () => {
    const parsed = parseQwenOcrOutput('```json\n{"questions":[]}\n```') as {
      questions: unknown[];
    };
    expect(parsed.questions).toEqual([]);
  });

  it("没有 JSON 时明确报错", () => {
    expect(() => parseQwenOcrOutput("识别失败")).toThrow("未返回 JSON");
  });

  it("兼容 left/top/right/bottom 与数组 bbox，缺 confidence 默认 0.8", () => {
    expect(normalizeQwenBbox({ left: 0.1, top: 0.2, right: 0.6, bottom: 0.5 })).toEqual([
      0.1, 0.2, 0.5, 0.3
    ]);
    expect(normalizeQwenBbox([0, 0.08, 1, 0.15])).toEqual([0, 0.08, 1, 0.07]);

    const questions = normalizeQwenQuestions([
      { bbox: [0, 0.08, 1, 0.15], stemMd: "题" }
    ]) as Array<{ bbox: number[]; confidence: number }>;
    expect(questions[0].confidence).toBe(0.8);
    expect(questions[0].bbox).toEqual([0, 0.08, 1, 0.07]);
  });

  it("工厂按配置返回 Mock / Qwen，缺少 key 时报错", () => {
    const config = loadConfig();
    expect(createOcrProvider({ ...config, ocrProvider: "mock" })).toBeInstanceOf(MockOcrProvider);
    expect(
      createOcrProvider({ ...config, ocrProvider: "qwen", dashscopeApiKey: "sk-test" })
    ).toBeInstanceOf(QwenOcrProvider);
    expect(() =>
      createOcrProvider({ ...config, ocrProvider: "qwen", dashscopeApiKey: "" })
    ).toThrow("DASHSCOPE_API_KEY");
  });
});
