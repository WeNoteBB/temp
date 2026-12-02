import { test, expect } from "@playwright/test";
import { loginNewUser } from "./helpers";

test("登录 → 手动建题 → 手写订正 → 统计", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);

  await page.getByRole("link", { name: "手动新增" }).click();
  await page.fill("textarea", "1+1=?");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/questions\/.+/);

  await page.getByRole("button", { name: "编辑" }).click();
  await page.locator(".edit-form textarea").first().fill("E2E 编辑后的题干");
  await page.locator(".edit-form").getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("E2E 编辑后的题干")).toBeVisible();

  const canvas = page.locator("canvas");
  await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not found");
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 130, box.y + 90, { steps: 8 });
  await page.mouse.up();

  await page.getByRole("button", { name: "本次订正：正确" }).click();
  await expect(page.getByText("已记录：正确")).toBeVisible();
  await expect(page.locator(".attempt-item")).toHaveCount(1);

  await page.goto("/stats");
  await expect(page.getByText("订正次数")).toBeVisible();
  await expect(page.locator(".stat-card").nth(1)).toContainText("1");
});
