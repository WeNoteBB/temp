import type { BBox, PageExtraction, SubjectCode } from "../../shared/types";
import type { OcrInput, OcrProvider } from "./ocr";

const STEMS: Record<SubjectCode, string[]> = {
  math: [
    "计算：$12 \\times 8 = ?$",
    "解方程：$2x + 5 = 17$",
    "一个长方形长 $8\\text{cm}$、宽 $5\\text{cm}$，求它的面积。"
  ],
  chinese: [
    "给下列加点字注音：憧憬（　）（　）。",
    "阅读短文，概括第 2 自然段的主要内容。",
    "默写：____，江春入旧年。"
  ],
  english: [
    "Choose the correct answer: She ___ to school every day. A. go B. goes C. going",
    "Translate: 我昨天看了一部电影。",
    "Fill in the blank: There ___ some milk in the glass."
  ]
};

const BOXES: BBox[] = [
  [0.08, 0.06, 0.84, 0.22],
  [0.08, 0.32, 0.84, 0.24],
  [0.08, 0.6, 0.84, 0.28]
];

const CONFIDENCE = [0.92, 0.81, 0.45];

export class MockOcrProvider implements OcrProvider {
  constructor(private readonly delayMs = 150) {}

  async extractPage(input: OcrInput): Promise<PageExtraction> {
    if (this.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }
    return {
      questions: STEMS[input.subjectCode].map((stemMd, index) => ({
        no: String(index + 1),
        bbox: [...BOXES[index]] as BBox,
        stemMd,
        confidence: CONFIDENCE[index]
      })),
      provider: "mock",
      raw: { mock: true, subjectCode: input.subjectCode }
    };
  }
}
