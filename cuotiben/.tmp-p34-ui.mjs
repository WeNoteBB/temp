import { chromium } from "@playwright/test";

const base = "http://8.138.161.122:8080";
const phone = "19900000004";
const password = "123456";
const questionId = "0d9443ce-ef84-4259-beb9-ca8aad1183d3";

const loginRes = await fetch(base + "/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ phone, password })
});
const cookie = loginRes.headers.getSetCookie()[0].split(";")[0];
const variants = await fetch(base + `/api/questions/${questionId}/variants`, { headers: { cookie } }).then((r) => r.json());
const variantId = variants.data?.[0]?.id;
console.log("variant", variantId);
if (!variantId) process.exit(1);

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !m.text().includes("401")) errors.push("console: " + m.text());
});

async function draw(selector) {
  const canvas = page.locator(selector).first();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not visible");
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45, { steps: 12 });
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

try {
  await page.goto(base + "/login", { waitUntil: "networkidle" });
  await page.fill('input[autocomplete="tel"]', phone);
  await page.fill('input[autocomplete="off"]', password);
  await page.getByRole("button", { name: "进入错题本" }).click();
  await page.waitForURL(base + "/", { timeout: 15000 });
  console.log("login ok");

  await page.goto(base + `/questions/${questionId}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  console.log("detail sections", {
    original: await page.getByRole("heading", { name: "原题" }).count(),
    answer: await page.getByRole("heading", { name: "正确答案" }).count(),
    tags: await page.getByRole("heading", { name: "标签" }).count(),
    history: await page.getByRole("heading", { name: "答题历史" }).count()
  });
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p3-detail.png", fullPage: true });

  await page.getByRole("link", { name: "订正" }).first().click();
  await page.waitForURL(/\/correct$/, { timeout: 10000 });
  await page.waitForTimeout(500);
  await draw(".handwriting-canvas");
  await page.getByRole("button", { name: "提交：答错" }).click();
  await page.waitForTimeout(1500);
  const msg = await page.locator(".muted.small").filter({ hasText: "已记录" }).first().textContent().catch(() => "");
  console.log("correct submit msg", msg?.trim());
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p3-correct.png", fullPage: true });

  await page.getByRole("link", { name: "返回错题" }).click();
  await page.waitForTimeout(1000);
  const slides = await page.locator(".attempt-slide").count();
  console.log("history slides", slides);
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p3-detail-after.png", fullPage: true });

  await page.goto(base + `/practice/${variantId}?from=correct&questionId=${questionId}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await draw(".handwriting-canvas");
  await page.getByRole("button", { name: "提交并查看答案" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "我答错了" }).click();
  await page.waitForTimeout(1200);
  const addButton = page.getByRole("button", { name: "加入错题本" });
  console.log("add button", await addButton.count());
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p4-practice.png", fullPage: true });
  if (await addButton.count()) {
    await addButton.click();
    await page.waitForTimeout(1000);
    console.log("converted link", await page.getByRole("link", { name: "查看新错题" }).count());
  }
  console.log("errors", errors.length ? errors.join("\n") : "none");
} catch (e) {
  console.error("UI TEST FAILED", e.message);
  console.error(errors.join("\n"));
  await page.screenshot({ path: "C:/Users/89300/AppData/Local/Temp/opencode/p34-fail.png", fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
}
