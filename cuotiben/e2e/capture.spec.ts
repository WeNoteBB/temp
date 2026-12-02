import sharp from "sharp";
import { test, expect } from "@playwright/test";
import { loginNewUser } from "./helpers";

test("拍整页 → Mock 切题 → 调整 → 批量入库", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);

  await page.getByRole("link", { name: "拍题", exact: true }).click();
  await expect(page).toHaveURL(/\/captures\/new$/);

  const png = await sharp({
    create: { width: 600, height: 800, channels: 3, background: "#ffffff" }
  })
    .png()
    .toBuffer();
  await page.locator('input[type="file"]').setInputFiles({
    name: "page.png",
    mimeType: "image/png",
    buffer: png
  });

  // 等科目加载完成，避免上传早于 /subjects 返回而报「请选择图片和科目」。
  await expect(page.locator(".capture-form select option").first()).toBeAttached();

  await page.getByRole("button", { name: "上传并切题" }).click();
  await expect(page).toHaveURL(/\/captures\/[0-9a-f-]+$/);

  await expect(page.locator(".capture-question")).toHaveCount(3, { timeout: 15_000 });
  await page.locator(".capture-question").nth(2).getByRole("button", { name: "删除" }).click();
  await page.locator(".capture-question textarea").first().fill("E2E 拍题入库题干");
  await page.locator(".capture-toolbar .tag-trigger").click();
  const tagOption = page.locator(".modal .tag-option").first();
  const tagName = (await tagOption.innerText()).trim().replace(/^✓\s*/, "");
  await tagOption.click();
  await page.getByRole("button", { name: "完成" }).click();

  await page.getByRole("button", { name: "批量入库" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.locator(".question-card")).toHaveCount(2);
  await expect(page.locator(".question-thumb")).toHaveCount(2);
  await expect(page.getByText("E2E 拍题入库题干")).toBeVisible();
  const card = page.locator(".question-card").filter({ hasText: "E2E 拍题入库题干" });
  await expect(card.locator(".tag").first()).toHaveText(tagName);
});
