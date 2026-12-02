import type { z } from "zod";
import type { AppConfig } from "../config";
import type { Question } from "../../shared/types";
import type { variantDraftSchema } from "../../shared/schemas";
import { MockAiProvider } from "./mock-ai";
import { QwenAiProvider } from "./qwen-ai";

export type VariantDraft = z.infer<typeof variantDraftSchema>;

export interface VariantGeneration {
  variants: VariantDraft[];
  usage?: {
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
}

export interface AiInput {
  question: Question;
  subjectName: string;
  count: number;
  difficulty?: number;
}

export interface TutorInput {
  question: Question;
  subjectName: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  message: string;
}

export interface TutorResult {
  text: string;
  usage?: {
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
}

export interface GradeInput {
  question: Question;
  subjectName: string;
  answerText?: string;
  image?: {
    data: Buffer;
    mimeType: string;
  };
}

export interface GradeResult {
  result: "correct" | "wrong" | "partial";
  feedback: string;
  usage?: {
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
}

export interface AiProvider {
  generateVariants(input: AiInput): Promise<VariantGeneration>;
  tutor(input: TutorInput): Promise<TutorResult>;
  gradeAnswer(input: GradeInput): Promise<GradeResult>;
}

export function createAiProvider(config: AppConfig): AiProvider {
  if (config.aiProvider === "mock") return new MockAiProvider();
  if (config.aiProvider === "qwen") {
    if (!config.dashscopeApiKey) {
      throw new Error("缺少 DASHSCOPE_API_KEY，无法启用 Qwen AI");
    }
    return new QwenAiProvider({
      apiKey: config.dashscopeApiKey,
      baseURL: config.dashscopeBaseUrl,
      model: config.qwenAiModel
    });
  }
  throw new Error(`未知 AI Provider：${config.aiProvider}`);
}
