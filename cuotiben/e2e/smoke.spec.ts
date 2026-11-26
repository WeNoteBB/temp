import { test, expect } from "@playwright/test";

test("登录 → 手动建题 → 手写订正 → 统计", async ({ page }) => {
  const phone = `139${String(Date.now()).slice(-8)}`;

  await page.goto("/login");
  await page.fill('input[autocomplete="tel"]', phone);
  await page.fill('input[autocomplete="off"]', "FAMILY");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "手动新增" }).click();
  await page.fill("textarea", "1+1=?");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/questions\/.+/);

  const canvas = page.locator("canvas");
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
