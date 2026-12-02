import OpenAI from "openai";
import { variantDraftListSchema } from "../../shared/schemas";
import type { AiInput, AiProvider, TutorInput, TutorResult, VariantGeneration } from "./ai";

function buildPrompt(input: AiInput) {
  const tags = input.question.tags.map((tag) => tag.name).join("、") || "无";
  return `你是一位 K12 ${input.subjectName}老师。请根据下面的错题，生成 ${input.count} 道同知识点的变式练习题。
要求：
- 不要改变知识点，但可以换数字、情境或问法。
- 每题给出题干、答案和逐步解析；数学公式用 $...$ LaTeX。
- 难度 1–5，${input.difficulty ? `目标难度 ${input.difficulty}` : "默认中等"}。
- 只输出 JSON 对象，不要 Markdown 代码块或解释。

JSON 结构：
{"variants":[{"stemMd":"题干","answerMd":"答案","explanationMd":"解析","difficulty":3,"knowledgePoints":["知识点"]}]}

原题：
${input.question.stemMd}
标签：${tags}`;
}

function parseJson(text: string) {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Qwen AI 未返回 JSON");
  return JSON.parse(trimmed.slice(start, end + 1));
}

export interface QwenAiOptions {
  apiKey: string;
  baseURL: string;
  model: string;
  timeoutMs?: number;
}

export class QwenAiProvider implements AiProvider {
  private readonly client: OpenAI;

  constructor(private readonly options: QwenAiOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      baseURL: options.baseURL,
      timeout: options.timeoutMs ?? 90_000,
      maxRetries: 1
    });
  }

  async generateVariants(input: AiInput): Promise<VariantGeneration> {
    const completion = await this.client.chat.completions.create({
      model: this.options.model,
      messages: [{ role: "user", content: buildPrompt(input) }],
      temperature: 0.7,
      max_tokens: 4096
    });
    const text = completion.choices[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new Error("Qwen AI 返回为空");
    }
    const parsed = variantDraftListSchema.safeParse(parseJson(text));
    if (!parsed.success) {
      throw new Error(`Qwen AI 返回格式不合法：${parsed.error.issues[0]?.message ?? "未知错误"}`);
    }
    const usage = completion.usage;
    return {
      variants: parsed.data.variants,
      usage: usage
        ? {
            model: this.options.model,
            inputTokens: usage.prompt_tokens ?? 0,
            outputTokens: usage.completion_tokens ?? 0
          }
        : undefined
    };
  }

  async tutor(input: TutorInput): Promise<TutorResult> {
    const completion = await this.client.chat.completions.create({
      model: this.options.model,
      messages: [
        {
          role: "system",
          content: `你是耐心、严谨的${input.subjectName}老师。学生正在订正错题，请优先用提问和提示引导，不要一上来直接给最终答案。数学公式用 $...$ LaTeX。原题：${input.question.stemMd}`
        },
        ...input.history.map((item) => ({ role: item.role, content: item.content })),
        { role: "user", content: input.message }
      ],
      temperature: 0.6,
      max_tokens: 2048
    });
    const text = completion.choices[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new Error("Qwen 讲题返回为空");
    }
    const usage = completion.usage;
    return {
      text,
      usage: usage
        ? {
            model: this.options.model,
            inputTokens: usage.prompt_tokens ?? 0,
            outputTokens: usage.completion_tokens ?? 0
          }
        : undefined
    };
  }
}
