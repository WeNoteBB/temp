// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import AttemptTimeline from "./AttemptTimeline.vue";
import type { Attempt } from "@shared/types";

const attempt: Attempt = {
  id: "a1",
  userId: "u1",
  targetType: "question",
  targetId: "q1",
  result: "correct",
  durationMs: 1000,
  imageKey: null,
  mode: null,
  note: null,
  answerText: null,
  audioKey: null,
  transcript: null,
  gradeSource: "manual",
  aiFeedback: null,
  createdAt: Date.now()
};

describe("AttemptTimeline", () => {
  it("点击删除会向父组件发出 remove 事件", async () => {
    const wrapper = mount(AttemptTimeline, { props: { attempts: [attempt] } });
    await wrapper.get(".attempt-remove").trigger("click");
    expect(wrapper.emitted("remove")?.[0]).toEqual(["a1"]);
  });

  it("没有记录时显示空状态", () => {
    const wrapper = mount(AttemptTimeline, { props: { attempts: [] } });
    expect(wrapper.text()).toContain("还没有历史答题");
  });
});
