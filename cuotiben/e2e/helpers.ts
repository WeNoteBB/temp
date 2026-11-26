import { expect, type Page } from "@playwright/test";

export async function loginNewUser(page: Page) {
  const phone = `139${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await page.goto("/login");
  await page.fill('input[autocomplete="tel"]', phone);
  await page.fill('input[autocomplete="off"]', "FAMILY");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await expect(page).toHaveURL(/\/$/);
}
