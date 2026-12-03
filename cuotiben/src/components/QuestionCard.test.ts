// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import QuestionCard from "./QuestionCard.vue";
import type { Question } from "@shared/types";

const question: Question = {
  id: "q1",
  userId: "u1",
  subjectId: 1,
  notebookId: null,
  chapterId: null,
  stemMd: "1+1",
  stemPlain: "1+1",
  source: null,
  captureId: null,
  pageNo: null,
  pageBbox: null,
  thumbKey: "u/u1/questions/q1/thumb.webp",
  originalKey: null,
  answerKey: null,
  answerText: null,
  questionType: "subjective",
  options: null,
  blankCount: 0,
  retellMd: null,
  summaryMd: null,
  retellAudioKey: null,
  aiGrade: null,
  status: "active",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  tags: [],
  assets: [],
  attemptCount: 0,
  wrongCount: 0,
  lastAttempt: null,
  mastery: "new"
};

describe("QuestionCard", () => {
  it("有 thumbKey 时渲染题图缩略图", () => {
    const wrapper = mount(QuestionCard, {
      props: { question, subjectName: "数学" }
    });
    expect(wrapper.get(".question-thumb").attributes("src")).toBe(
      "/files/u/u1/questions/q1/thumb.webp"
    );
  });

  it("没有 thumbKey 时不渲染图片", () => {
    const wrapper = mount(QuestionCard, {
      props: { question: { ...question, thumbKey: null }, subjectName: "数学" }
    });
    expect(wrapper.find(".question-thumb").exists()).toBe(false);
  });
});
