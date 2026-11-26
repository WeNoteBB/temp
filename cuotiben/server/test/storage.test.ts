import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LocalStorageProvider } from "../providers/local-storage";

describe("local storage getObject", () => {
  it("写入后可读回同样内容", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cuotiben-storage-"));
    const storage = new LocalStorageProvider(dir);
    await storage.putObject("u/u1/capture/a.png", Buffer.from("abc"), "image/png");
    const data = await storage.getObject("u/u1/capture/a.png");
    expect(data.toString()).toBe("abc");
    rmSync(dir, { recursive: true, force: true });
  });
});
