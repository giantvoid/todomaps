import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4197;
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

  const mapOptions = await page.locator("#map-select option").allTextContents();
  if (mapOptions.some((title) => title === "Inbox" || title === "Eingang")) {
    throw new Error(`inbox leaked into the map list: ${mapOptions.join(", ")}`);
  }

  await page.keyboard.press("/");
  await page.waitForSelector("#capture:not([hidden])", { timeout: 3000 });
  await page.fill("#capture-input", "Tastatur üben");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#capture-input")?.value === "", null, { timeout: 3000 });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#capture")?.hasAttribute("hidden"), null, { timeout: 3000 });

  await page.click("#inbox-view");
  await page.waitForSelector("#inbox:not([hidden])", { timeout: 3000 });
  const title = await page.locator("#inbox-title").textContent();
  if (title !== "Eingang") throw new Error(`inbox title is ${title}`);
  const item = await page.locator("#inbox-list").innerText();
  if (!item.includes("Tastatur üben")) throw new Error(`inbox item is ${item}`);

  await page.click("#inbox-list button");
  await page.waitForSelector("#inbox-file:not([hidden])", { timeout: 3000 });
  const suggestion = await page.locator("#inbox-suggest").textContent();
  if (!suggestion || !suggestion.includes("Tastatur")) {
    throw new Error(`suggestion is ${suggestion}`);
  }
  await page.fill("#inbox-search", "Tastatur");
  await page.click("#inbox-branches button");
  await page.waitForFunction(() => !document.querySelector("#inbox-list")?.textContent?.includes("Tastatur üben"), null, {
    timeout: 3000,
  });
  await page.click("#inbox-close");
  await page.waitForSelector("#canvas .node", { timeout: 3000 });
  const canvas = await page.locator("#canvas").textContent();
  if (!canvas.includes("Tastatur üben")) throw new Error("filed task is missing from the map");

  await page.goto(`${origin}/help`, { waitUntil: "domcontentloaded" });
  const help = await page.locator("body").innerText();
  if (!help.includes("Capture a task into the Inbox") || !help.includes("Einsortieren")) {
    throw new Error("help page is missing inbox capture");
  }

  console.log("quick capture e2e passed");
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
