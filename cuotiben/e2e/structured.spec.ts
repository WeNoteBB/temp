import { test, expect } from "@playwright/test";
import { loginNewUser } from "./helpers";

test("选择题答题自动判分 + 标签弹框", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);

  await page.getByRole("link", { name: "手动新增" }).click();
  await page.getByRole("button", { name: "选择题" }).click();
  await page.locator('input[placeholder="选项 A"]').fill("1");
  await page.locator('input[placeholder="选项 B"]').fill("2");
  await page.getByLabel("正确答案（单选）").selectOption("B");
  await page.fill("textarea", "1+1=?");
  await page.locator("form").getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/questions\/.+/);

  await page.locator("button.option-row").nth(1).click();
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByText("已记录：正确")).toBeVisible();
  await expect(page.locator(".attempt-item")).toHaveCount(1);
  await expect(page.locator(".attempt-item")).toContainText("自动判分");

  await page.locator(".tag-trigger").click();
  const tagOption = page.locator(".modal .tag-option").first();
  const tagName = (await tagOption.innerText()).trim().replace(/^✓\s*/, "");
  await tagOption.click();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.locator(".tag-chip").filter({ hasText: tagName })).toBeVisible();
});
