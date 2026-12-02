import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("api request", () => {
  it("超时会转成 TIMEOUT", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError"))
            );
          })
      )
    );
    const promise = api.get("/slow", 20);
    const expectation = expect(promise).rejects.toMatchObject({ code: "TIMEOUT" });
    await vi.advanceTimersByTimeAsync(20);
    await expectation;
  });

  it("网络异常会转成 NETWORK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("failed to fetch");
      })
    );
    await expect(api.get("/x")).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("服务器返回非 JSON 时报 BAD_RESPONSE", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("oops", { status: 502 }))
    );
    await expect(api.get("/x")).rejects.toMatchObject({
      code: "BAD_RESPONSE",
      message: "请求失败（502）"
    });
  });
});
