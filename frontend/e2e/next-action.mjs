import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4191;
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

  const task = page.locator("#canvas .node.todo").nth(1);
  await task.click();
  await page.keyboard.press("n");
  await page.waitForSelector("#canvas .node.next", { timeout: 3000 });

  await page.click("#view-menu-btn");
  await page.click("#next-view");
  await page.waitForSelector("#next-actions:not([hidden])", { timeout: 3000 });
  const title = await page.locator("#next-title").textContent();
  if (title !== "Nächste Schritte") throw new Error(`next view title is ${title}`);
  const path = await page.locator("#next-results .next-meta").first().textContent();
  if (!path || !path.includes("›")) throw new Error(`next action path is ${path}`);
  await page.locator("#next-results li").first().click();
  await page.waitForFunction(() => document.querySelector("#next-actions")?.hasAttribute("hidden"), null, { timeout: 3000 });
  const selected = await page.locator("#canvas .node.selected").getAttribute("data-id");
  if (!selected) throw new Error("jump did not select the next action");

  await page.keyboard.press(" ");
  await page.waitForSelector("#next-hint:not([hidden])", { timeout: 3000 });
  const hint = await page.locator("#next-hint-text").textContent();
  if (!hint || !hint.includes("Nächster offener Schritt")) throw new Error(`hint is ${hint}`);
  const stillNext = await page.locator("#canvas .node.next").count();
  if (stillNext !== 0) throw new Error("completing a next action set another one automatically");
  await page.click("#next-hint-accept");
  await page.waitForSelector("#canvas .node.next", { timeout: 3000 });

  console.log("next action e2e passed");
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
