import { describe, expect, it } from "vitest";
import { loginSchema, questionCreateSchema } from "./schemas";

describe("shared schemas", () => {
  it("接受合法手机号", () => {
    expect(loginSchema.parse({ phone: "13800138000", password: "123456" }).phone).toBe("13800138000");
  });

  it("拒绝非法手机号", () => {
    expect(() => loginSchema.parse({ phone: "123", password: "123456" })).toThrow();
  });

  it("题目默认空标签", () => {
    const v = questionCreateSchema.parse({ subjectId: 1, stemMd: "1+1=?" });
    expect(v.tagIds).toEqual([]);
  });
});
