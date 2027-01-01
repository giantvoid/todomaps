import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4195;
const origin = `http://127.0.0.1:${port}`;

function waitForServer(url, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) {
          resolve();
          return;
        }
      } catch {
        // Preview is still starting.
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Timed out waiting for ${url}`));
        return;
      }
      setTimeout(() => void tick(), 150);
    };
    void tick();
  });
}

const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort", "--bypass-lock"], {
  cwd: new URL("..", import.meta.url),
  stdio: "inherit",
  detached: true,
});

let browser;
try {
  await waitForServer(`${origin}/app`, 20000);
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: "de-DE" });
  await page.route("**/api/**", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
  });
  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });

  const reviewLabel = await page.locator("#review-view").textContent();
  if (reviewLabel !== "Rückblick") throw new Error(`review button is ${reviewLabel}`);

  await page.click("#review-view");
  await page.waitForSelector("#review:not([hidden])", { timeout: 3000 });
  const title = await page.locator("#review-title").textContent();
  if (title !== "Wochenrückblick") throw new Error(`review title is ${title}`);
  const progress = await page.locator("#review-progress").textContent();
  if (progress !== "1 / 4") throw new Error(`review progress is ${progress}`);

  await page.selectOption("#review-next", { index: 1 });
  await page.click("#review-continue");
  await page.waitForFunction(() => document.querySelector("#review-progress")?.textContent === "2 / 4", null, { timeout: 3000 });
  await page.waitForSelector("#canvas .node.next", { timeout: 3000 });

  await page.fill("#review-due", "2027-01-15");
  await page.click("#review-postpone");
  await page.waitForFunction(() => document.querySelector("#review-progress")?.textContent === "3 / 4", null, { timeout: 3000 });

  await page.click("#review-delete");
  await page.waitForFunction(() => document.querySelector("#review-progress")?.textContent === "3 / 3", null, { timeout: 3000 });

  await page.click("#review-continue");
  await page.waitForSelector("#review-done:not([hidden])", { timeout: 3000 });
  const done = await page.locator("#review-done-text").textContent();
  if (done !== "Rückblick erledigt") throw new Error(`review end is ${done}`);

  await page.click("#review-close");
  await page.waitForFunction(() => document.querySelector("#review")?.hasAttribute("hidden"), null, { timeout: 3000 });
  if (!(await page.locator("#review-reminder").isHidden())) throw new Error("review reminder stayed visible after a fresh review");

  await page.goto(`${origin}/help`, { waitUntil: "domcontentloaded" });
  const help = await page.locator("body").innerText();
  if (!help.includes("Weekly review") || !help.includes("14 days")) throw new Error("help page is missing the weekly review");
  if (!help.includes("Wochenrückblick") || !help.includes("Rückblick erledigt")) {
    throw new Error("help page is missing the German weekly review");
  }

  console.log("weekly review e2e passed");
} finally {
  await browser?.close();
  if (preview.pid) {
    try {
      process.kill(-preview.pid, "SIGTERM");
    } catch {
      // Preview already exited.
    }
  }
}
