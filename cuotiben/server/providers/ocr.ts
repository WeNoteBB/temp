import type { AppConfig } from "../config";
import type { PageExtraction, SubjectCode } from "../../shared/types";
import { MockOcrProvider } from "./mock-ocr";
import { QwenOcrProvider } from "./qwen-ocr";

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
  if (config.ocrProvider === "qwen") {
    if (!config.dashscopeApiKey) {
      throw new Error("缺少 DASHSCOPE_API_KEY，无法启用 Qwen OCR");
    }
    return new QwenOcrProvider({
      apiKey: config.dashscopeApiKey,
      baseURL: config.dashscopeBaseUrl,
      model: config.qwenOcrModel
    });
  }
  throw new Error(`未知 OCR Provider：${config.ocrProvider}`);
}
