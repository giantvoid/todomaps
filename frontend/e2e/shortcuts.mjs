import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4198;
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

const preview = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort", "--bypass-lock"],
  {
    cwd: new URL("..", import.meta.url),
    stdio: "inherit",
    detached: true,
  },
);

let browser;
try {
  await waitForServer(`${origin}/app`, 20000);
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "de-DE",
  });
  const page = await context.newPage();
  await page.route("**/api/**", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
  });
  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });

  const todayTitle = await page.locator("#focus-today").getAttribute("title");
  if (!todayTitle?.includes("(2)")) throw new Error(`today tooltip is ${todayTitle}`);
  const todayKeys = await page.locator("#focus-today").getAttribute("aria-keyshortcuts");
  if (todayKeys !== "2") throw new Error(`today aria-keyshortcuts is ${todayKeys}`);
  const todayName = await page.locator("#focus-today").getAttribute("aria-label");
  if (!todayName?.includes("(2)")) throw new Error(`today accessible name is ${todayName}`);

  const undoTitle = await page.locator("#undo-btn").getAttribute("title");
  if (undoTitle !== "Rückgängig (Ctrl+Z)" && undoTitle !== "Rückgängig (⌘Z)") {
    throw new Error(`undo tooltip is ${undoTitle}`);
  }
  const undoKeys = await page.locator("#undo-btn").getAttribute("aria-keyshortcuts");
  if (undoKeys !== "Control+Z" && undoKeys !== "Meta+Z") throw new Error(`undo aria-keyshortcuts is ${undoKeys}`);

  await page.locator("#view-menu-btn").click();
  await page.waitForSelector("#view-menu:not([hidden])", { timeout: 3000 });
  const detailsShortcut = await page.locator("#details-btn .menu-shortcut").count();
  if (detailsShortcut !== 0) throw new Error("Details menu item shows a shortcut");
  const detailsLabel = await page.locator("#details-btn .menu-label").textContent();
  if (detailsLabel !== "Details") throw new Error(`details label is ${detailsLabel}`);
  await page.keyboard.press("Escape");

  const node = page.locator("#canvas .node").nth(1);
  await node.click({ button: "right" });
  await page.waitForSelector("#node-menu:not([hidden])", { timeout: 3000 });
  const rename = page.locator('#node-menu button[data-action="rename"]');
  const renameHint = await rename.locator(".menu-shortcut").textContent();
  if (renameHint !== "F2") throw new Error(`rename shortcut is ${renameHint}`);
  const hidden = await rename.locator(".menu-shortcut").getAttribute("aria-hidden");
  if (hidden !== "true") throw new Error("rename shortcut is exposed to the accessible name");
  const renameKeys = await rename.getAttribute("aria-keyshortcuts");
  if (renameKeys !== "F2") throw new Error(`rename aria-keyshortcuts is ${renameKeys}`);
  const renameName = await rename.locator(".menu-label").textContent();
  if (!renameName || renameName.includes("F2")) throw new Error(`rename label is ${renameName}`);

  await page.goto(`${origin}/help`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#shortcut-table-en tr", { timeout: 5000 });
  const helpKeys = await page.locator("#shortcut-table-en").textContent();
  if (!helpKeys?.includes("Ctrl+Z") && !helpKeys?.includes("⌘Z")) {
    throw new Error(`help table is missing undo: ${helpKeys}`);
  }
  const helpGerman = await page.locator("#shortcut-table-de").textContent();
  if (!helpGerman?.includes("Rückgängig")) throw new Error("German help table is missing undo");

  console.log("shortcuts e2e passed");
} finally {
  await browser?.close();
  if (preview.pid) process.kill(-preview.pid, "SIGTERM");
}
