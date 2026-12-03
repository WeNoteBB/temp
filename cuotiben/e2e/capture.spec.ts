import sharp from "sharp";
import { test, expect } from "@playwright/test";
import { createNotebook, loginNewUser } from "./helpers";

test("拍整页 → 选择题入库 → 订正自动判分", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);
  await createNotebook(page, `数学错题本-拍题-${test.info().workerIndex}`);

  await page.getByRole("link", { name: "+ 拍题" }).click();
  await expect(page).toHaveURL(/\/captures\/new/);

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
  await expect(page.locator(".capture-form select option").first()).toBeAttached();
  await page.getByRole("button", { name: "上传并切题" }).click();
  await expect(page).toHaveURL(/\/captures\/[0-9a-f-]+$/);

  await expect(page.locator(".capture-question")).toHaveCount(3, { timeout: 15_000 });
  const first = page.locator(".capture-question").first();
  await first.locator("textarea").fill("E2E 选择题题干");
  await first.getByRole("button", { name: "选择题" }).click();
  await first.locator('input[placeholder="选项 A"]').fill("1");
  await first.locator('input[placeholder="选项 B"]').fill("2");
  await first.locator("select").filter({ hasText: "标准答案" }).selectOption("B");

  await page.getByRole("button", { name: "批量入库" }).click();
  await expect(page).toHaveURL(/\/notebooks\/[0-9a-f-]+$/, { timeout: 20_000 });
  await expect(page.locator(".question-card").filter({ hasText: "E2E 选择题题干" })).toBeVisible();

  await page.locator(".question-card").filter({ hasText: "E2E 选择题题干" }).first().click();
  await expect(page).toHaveURL(/\/questions\/.+/);
  await page.getByRole("link", { name: "订正" }).first().click();
  await expect(page).toHaveURL(/\/questions\/.+\/correct$/);

  await page.locator("button.option-row").nth(1).click();
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByText("已记录：本次答对")).toBeVisible();
});
