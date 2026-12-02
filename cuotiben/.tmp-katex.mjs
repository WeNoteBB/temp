import { chromium } from "@playwright/test";
const base = "http://8.138.161.122:8080";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(base + "/login", { waitUntil: "networkidle" });
  await page.fill('input[autocomplete="tel"]', "19900000004");
  await page.fill('input[autocomplete="off"]', "123456");
  await page.getByRole("button", { name: "进入错题本" }).click();
  await page.waitForURL(base + "/", { timeout: 15000 });
  await page.goto(base + "/questions/0d9443ce-ef84-4259-beb9-ca8aad1183d3", { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  console.log("katex nodes", await page.locator(".katex").count());
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p3-katex.png", fullPage: true });
  console.log("errors", errors.length ? errors.join("\n") : "none");
} finally {
  await browser.close();
}
