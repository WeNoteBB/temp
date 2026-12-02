import { chromium } from "@playwright/test";
const base = "http://8.138.161.122:8080";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
try {
  await page.goto(base + "/login", { waitUntil: "networkidle" });
  await page.fill('input[autocomplete="tel"]', "19900000004");
  await page.fill('input[autocomplete="off"]', "123456");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await page.waitForURL(base + "/", { timeout: 15000 });
  await page.goto(base + "/questions/0d9443ce-ef84-4259-beb9-ca8aad1183d3", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p3-detail-fixed.png", fullPage: true });
  console.log("label text", (await page.locator(".answer-actions label").textContent())?.trim());
  // delete modal test
  const trash = page.locator(".attempt-trash").first();
  if (await trash.count()) {
    await trash.click();
    await page.waitForTimeout(200);
    console.log("confirm modal", await page.getByRole("dialog", { name: "删除答题记录" }).count());
    await page.getByRole("button", { name: "取消" }).click();
  }
  console.log("ok");
} finally {
  await browser.close();
}
