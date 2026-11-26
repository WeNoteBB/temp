import { expect, type Page } from "@playwright/test";

export async function loginNewUser(page: Page, workerIndex = 0) {
  const suffix = `${String(workerIndex % 10)}${String(Date.now()).slice(-7)}`;
  const phone = `139${suffix}`;
  await page.goto("/login");
  await page.fill('input[autocomplete="tel"]', phone);
  await page.fill('input[autocomplete="off"]', "FAMILY");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await expect(page).toHaveURL(/\/$/);
}
