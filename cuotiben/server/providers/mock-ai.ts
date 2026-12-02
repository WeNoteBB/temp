import type { AiInput, AiProvider, TutorInput, TutorResult, VariantGeneration } from "./ai";

export class MockAiProvider implements AiProvider {
  async generateVariants(input: AiInput): Promise<VariantGeneration> {
    return {
      variants: Array.from({ length: input.count }, (_, index) => ({
        stemMd: `（变式 ${index + 1}）${input.question.stemMd}`,
        answerMd: "示例答案",
        explanationMd: "这是 Mock AI 生成的解析，用于开发和测试。",
        difficulty: input.difficulty ?? 3,
        knowledgePoints: ["示例知识点"]
      }))
    };
  }

  async tutor(input: TutorInput): Promise<TutorResult> {
    return {
      text: `（Mock 讲题）先看题目：${input.question.stemMd}\n\n你问的是：${input.message}`
    };
  }
}
