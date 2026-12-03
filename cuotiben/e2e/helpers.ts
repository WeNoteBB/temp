import { expect, type Page } from "@playwright/test";

export async function loginNewUser(page: Page, workerIndex = 0) {
  const phone = `1390000${String(1000 + workerIndex)}`;
  await page.goto("/login");
  await page.getByPlaceholder("11 位手机号").fill(phone);
  await page.getByPlaceholder("至少 6 位").fill("test123456");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await expect(page).toHaveURL(/\/$/);
}

export async function createNotebook(page: Page, title = "数学错题本") {
  await page.getByRole("link", { name: "新建错题本" }).first().click();
  await expect(page).toHaveURL(/\/notebooks\/new$/);
  await page.getByLabel("错题本名称").fill(title);
  await page.getByLabel("科目").selectOption({ label: "数学" });
  await page.getByLabel("学段").selectOption({ label: "小学" });
  await page.getByLabel("年级（可选）").selectOption({ label: "1年级" });
  const edition = page.getByLabel("教材版本");
  await expect(edition.locator("option", { hasText: "人教版" })).toBeAttached();
  await edition.selectOption({ label: "人教版" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "创建错题本" }).click();
  await expect(page).toHaveURL(/\/notebooks\/[0-9a-f-]+$/);
}
