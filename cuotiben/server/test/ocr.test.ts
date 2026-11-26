import { describe, expect, it } from "vitest";
import { pageExtractionSchema } from "../../shared/schemas";
import { MockOcrProvider } from "../providers/mock-ocr";

describe("mock ocr", () => {
  it("输出合法的 3 题，最后一题低置信", async () => {
    const provider = new MockOcrProvider(0);
    const result = await provider.extractPage({
      image: Buffer.alloc(1),
      mimeType: "image/png",
      subjectCode: "math"
    });
    expect(pageExtractionSchema.safeParse(result).success).toBe(true);
    expect(result.provider).toBe("mock");
    expect(result.questions).toHaveLength(3);
    expect(result.questions[2].confidence).toBe(0.45);
  });
});
