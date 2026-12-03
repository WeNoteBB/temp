import { test, expect } from "@playwright/test";
import { createNotebook, loginNewUser } from "./helpers";

test("登录 → 建错题本 → 章节带出 → 打开我的", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);
  await createNotebook(page, `数学错题本-${test.info().workerIndex}`);

  await expect(page.getByText("章节")).toBeVisible();
  expect(await page.locator(".chapter-item").count()).toBeGreaterThan(1);
  await expect(page.getByRole("button", { name: "全部错题" })).toBeVisible();

  await page.getByRole("link", { name: "我的" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByText("拍题记录")).toBeVisible();
  await expect(page.getByText("复习", { exact: true })).toBeVisible();
  await expect(page.getByText("统计", { exact: true })).toBeVisible();
});
