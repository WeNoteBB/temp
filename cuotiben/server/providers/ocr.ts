import type { AppConfig } from "../config";
import type { PageExtraction, SubjectCode } from "../../shared/types";
import { MockOcrProvider } from "./mock-ocr";

export interface OcrInput {
  image: Buffer;
  mimeType: string;
  subjectCode: SubjectCode;
}

export interface OcrProvider {
  extractPage(input: OcrInput): Promise<PageExtraction>;
}

export function createOcrProvider(config: AppConfig): OcrProvider {
  if (config.ocrProvider === "mock") return new MockOcrProvider();
  throw new Error("Qwen OCR Provider 尚未接入");
}
