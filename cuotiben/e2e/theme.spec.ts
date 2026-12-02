import { test, expect } from "@playwright/test";
import { loginNewUser } from "./helpers";

test("深色模式可切换并持久化", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);
  await page.getByRole("link", { name: "我的" }).click();

  await page.getByRole("button", { name: /深色/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: /浅色/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
