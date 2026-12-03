import type {
  AiInput,
  AiProvider,
  GradeInput,
  GradeResult,
  TutorInput,
  TutorResult,
  VariantGeneration
} from "./ai";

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

  async gradeAnswer(input: GradeInput): Promise<GradeResult> {
    return {
      result: "partial",
      feedback: `这是 Mock 批改。学生答案：${input.answerText ?? "（手写图片）"}。配置 AI_PROVIDER=qwen 后可获得真实批改。`
    };
  }
}
