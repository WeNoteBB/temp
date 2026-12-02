import { test, expect } from "@playwright/test";
import { loginNewUser } from "./helpers";

test("生成变式题并完成练习", async ({ page }) => {
  await loginNewUser(page, test.info().workerIndex);

  await page.getByRole("link", { name: "手动新增" }).click();
  await page.fill("textarea", "1+1=?");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/questions\/.+/);

  await page.getByRole("link", { name: "进入练习" }).click();
  await expect(page).toHaveURL(/\/questions\/.+\/variants$/);
  await page.getByRole("button", { name: "AI 生成变式题" }).click();
  await expect(page.locator(".variant-card")).toHaveCount(2);

  await page.locator(".variant-card").first().getByRole("link", { name: "练习" }).click();
  await expect(page).toHaveURL(/\/practice\/.+/);

  const canvas = page.locator("canvas");
  await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not found");
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 90, { steps: 6 });
  await page.mouse.up();

  await page.getByRole("button", { name: "提交并查看答案" }).click();
  await expect(page.getByText("答案", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "我答对了" }).click();
  await expect(page.getByText("已记录：正确")).toBeVisible();
});
