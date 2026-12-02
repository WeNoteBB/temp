import OpenAI from "openai";
import type { BBox, PageExtraction, SubjectCode } from "../../shared/types";
import { pageExtractionSchema } from "../../shared/schemas";
import { clampBbox } from "../../shared/geometry";
import type { OcrInput, OcrProvider } from "./ocr";

const SUBJECT_LABEL: Record<SubjectCode, string> = {
  chinese: "语文",
  math: "数学",
  english: "英语"
};

function buildPrompt(subject: SubjectCode) {
  return `你是试卷切题助手，当前科目是${SUBJECT_LABEL[subject]}。
请识别整页试卷图片，按题目切分，并只输出一个 JSON 对象，不要输出 Markdown、代码块或任何解释。

JSON 结构：
{
  "questions": [
    {
      "no": "1",
      "bbox": { "left": 0.08, "top": 0.06, "right": 0.92, "bottom": 0.18 },
      "stemMd": "题干原文，数学公式用 $...$ LaTeX",
      "questionType": "choice",
      "blankCount": 0,
      "options": [{ "label": "A", "textMd": "选项内容" }],
      "subquestions": [{ "no": "(1)", "stemMd": "小问内容" }],
      "figures": [
        { "bbox": { "left": 0.1, "top": 0.5, "right": 0.5, "bottom": 0.7 }, "kind": "figure" }
      ],
      "confidence": 0.92
    }
  ]
}

要求：
- bbox 是相对整页图片的归一化坐标，左上角为原点，left/top/right/bottom 都在 0–1。
- 一道题一个框，框住题干及其选项、小问、配图；不要把整页框成一道题。
- questionType 只能是 choice（选择题）、fill（填空题）、subjective（主观题）。
- 有选项时 questionType=choice 并提取 options；题干中有横线或括号空位时 questionType=fill，blankCount 为空的个数；其余为 subjective。
- options / subquestions / figures 没有就省略。
- confidence 表示切题和识别可信度，范围 0–1；无法判断时给 0.8。
- 只输出 JSON 对象本身。`;
}

export function parseQwenOcrOutput(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Qwen OCR 未返回 JSON");
  return JSON.parse(trimmed.slice(start, end + 1));
}

export function normalizeQwenBbox(raw: unknown): BBox {
  const round = (value: number) => Math.round(value * 1e5) / 1e5;
  if (Array.isArray(raw) && raw.length === 4 && raw.every((v) => typeof v === "number")) {
    const [left, top, right, bottom] = raw as [number, number, number, number];
    if (right > left && bottom > top) {
      return clampBbox([left, top, right - left, bottom - top]).map(round) as BBox;
    }
    return clampBbox([left, top, right, bottom]).map(round) as BBox;
  }
  if (raw && typeof raw === "object") {
    const box = raw as Record<string, unknown>;
    if (
      typeof box.left === "number" &&
      typeof box.top === "number" &&
      typeof box.right === "number" &&
      typeof box.bottom === "number"
    ) {
      return clampBbox([
        box.left,
        box.top,
        box.right - box.left,
        box.bottom - box.top
      ]).map(round) as BBox;
    }
    if (
      typeof box.x === "number" &&
      typeof box.y === "number" &&
      typeof box.w === "number" &&
      typeof box.h === "number"
    ) {
      return clampBbox([box.x, box.y, box.w, box.h]).map(round) as BBox;
    }
  }
  throw new Error("Qwen OCR 返回的 bbox 不合法");
}

export function normalizeQwenQuestions(raw: unknown): unknown[] {
  const list = Array.isArray(raw) ? raw : (raw as { questions?: unknown })?.questions;
  if (!Array.isArray(list)) throw new Error("Qwen OCR 返回缺少 questions");
  return list.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Qwen OCR 返回的题目不合法");
    const question = item as Record<string, unknown>;
    const subquestions = Array.isArray(question.subquestions)
      ? question.subquestions.map((sub) => {
          if (!sub || typeof sub !== "object") return sub;
          const value = sub as Record<string, unknown>;
          return value.bbox == null
            ? value
            : { ...value, bbox: normalizeQwenBbox(value.bbox) };
        })
      : question.subquestions;
    const figures = Array.isArray(question.figures)
      ? question.figures.map((figure) => {
          if (!figure || typeof figure !== "object") return figure;
          const value = figure as Record<string, unknown>;
          return { ...value, bbox: normalizeQwenBbox(value.bbox) };
        })
      : question.figures;
    return {
      ...question,
      bbox: normalizeQwenBbox(question.bbox),
      confidence:
        typeof question.confidence === "number" ? question.confidence : 0.8,
      subquestions,
      figures
    };
  });
}

export interface QwenOcrOptions {
  apiKey: string;
  baseURL: string;
  model: string;
  timeoutMs?: number;
}

export class QwenOcrProvider implements OcrProvider {
  private readonly client: OpenAI;

  constructor(private readonly options: QwenOcrOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      baseURL: options.baseURL,
      timeout: options.timeoutMs ?? 60_000,
      maxRetries: 1
    });
  }

  async extractPage(input: OcrInput): Promise<PageExtraction> {
    const dataUrl = `data:${input.mimeType};base64,${input.image.toString("base64")}`;
    const completion = await this.client.chat.completions.create({
      model: this.options.model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: buildPrompt(input.subjectCode) },
            { type: "image_url", image_url: { url: dataUrl } }
          ]
        }
      ],
      temperature: 0,
      max_tokens: 8192
    });

    const text = completion.choices[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new Error("Qwen OCR 返回为空");
    }
    const parsed = pageExtractionSchema.safeParse({
      questions: normalizeQwenQuestions(parseQwenOcrOutput(text)),
      provider: "qwen",
      raw: { model: this.options.model, text }
    });
    if (!parsed.success) {
      throw new Error(`Qwen OCR 返回格式不合法：${parsed.error.issues[0]?.message ?? "未知错误"}`);
    }
    return parsed.data;
  }
}
