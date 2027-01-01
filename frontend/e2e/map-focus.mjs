import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4199;
const origin = `http://127.0.0.1:${port}`;
const fixedNow = "2026-12-31T23:30:00.000Z";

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
    timezoneId: "Europe/Berlin",
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(fixedNow);
  await page.route("**/api/**", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
  });
  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });

  const map = {
    title: "Focus map",
    theme: "light",
    hideDone: false,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
    root: {
      id: "root",
      text: "Focus",
      done: false,
      collapsed: false,
      children: [
        {
          id: "branch",
          text: "Zweig",
          done: false,
          collapsed: true,
          children: [
            { id: "late", text: "Überfällig", done: false, collapsed: false, due: "2026-12-30", children: [] },
            { id: "today", text: "Heute fällig", done: false, collapsed: false, due: "2027-01-01", children: [] },
            { id: "sixth", text: "Tag sechs", done: false, collapsed: false, due: "2027-01-07", children: [] },
            { id: "later", text: "Später", done: false, collapsed: false, due: "2027-01-08", children: [] },
            { id: "done", text: "Erledigt", done: true, collapsed: false, due: "2027-01-01", children: [] },
          ],
        },
        { id: "next", text: "Nächster Schritt", done: false, collapsed: false, next: true, children: [] },
        { id: "plain", text: "Ohne Datum", done: false, collapsed: false, children: [] },
      ],
    },
  };

  await page.locator("#file-input").setInputFiles({
    name: "focus-map.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "todomaps", version: 1, map })),
  });
  await page.waitForFunction(() => {
    const selected = document.querySelector("#map-select");
    return selected instanceof HTMLSelectElement && selected.selectedOptions[0]?.textContent === "Focus map";
  }, null, { timeout: 10000 });

  const toolbarHits = () => page.evaluate(() => {
    const toolbar = document.querySelector("#toolbar");
    if (!(toolbar instanceof HTMLElement)) return ["missing toolbar"];
    const bar = toolbar.getBoundingClientRect();
    const items = [...toolbar.querySelectorAll("button, select, .brand, #sync-status")]
      .filter((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0 && !el.closest(".menu-panel");
      })
      .map((el) => {
        const box = el.getBoundingClientRect();
        return { id: el.id || el.className || el.tagName, box };
      });
    const hits = [];
    for (const item of items) {
      if (item.box.left < bar.left - 0.5 || item.box.right > bar.right + 0.5) {
        hits.push(`${item.id} leaves the toolbar`);
      }
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i].box;
        const b = items[j].box;
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
          hits.push(`${items[i].id} intersects ${items[j].id}`);
        }
      }
    }
    const today = document.querySelector("#focus-today")?.textContent ?? "";
    if (!today.includes("2")) hits.push(`today count is hidden: ${today}`);
    return hits;
  });

  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(50);
    const hits = await toolbarHits();
    if (hits.length) throw new Error(`toolbar overlap at ${width}px: ${hits.join("; ")}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  const todayLabel = await page.locator("#focus-today").textContent();
  if (todayLabel !== "Heute 2") throw new Error(`today count is ${todayLabel}`);
  const weekLabel = await page.locator("#focus-week").textContent();
  if (weekLabel !== "Woche 3") throw new Error(`week count is ${weekLabel}`);
  const nextLabel = await page.locator("#focus-next").textContent();
  if (nextLabel !== "Nächste 1") throw new Error(`next count is ${nextLabel}`);

  const collapsedBefore = await page.locator('#canvas .node[data-id="late"]').count();
  if (collapsedBefore !== 0) throw new Error("collapsed branch was already open");

  const canvasBox = await page.locator("#canvas").boundingBox();
  if (!canvasBox) throw new Error("canvas has no box");
  await page.mouse.move(canvasBox.x + 24, canvasBox.y + canvasBox.height - 36);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + 104, canvasBox.y + canvasBox.height - 8);
  await page.mouse.up();
  const panned = await page.locator("#viewport").getAttribute("transform");
  if (!panned) throw new Error("viewport transform is missing");

  await page.keyboard.press("4");
  await page.waitForFunction(() => document.querySelector("#focus-next")?.getAttribute("aria-checked") === "true");
  const afterNext = await page.locator("#viewport").getAttribute("transform");
  if (afterNext !== panned) throw new Error(`Next changed the viewport from ${panned} to ${afterNext}`);

  await page.keyboard.press("1");
  await page.waitForFunction(() => document.querySelector("#focus-all")?.getAttribute("aria-checked") === "true");
  const afterAll = await page.locator("#viewport").getAttribute("transform");
  if (afterAll !== panned) throw new Error(`All changed the viewport from ${panned} to ${afterAll}`);

  await page.click("#view-menu-btn");
  await page.click("#hide-done");
  const afterHide = await page.locator("#viewport").getAttribute("transform");
  const zoomOf = (transform) => transform?.match(/scale\(([^)]+)\)/)?.[1] ?? "";
  if (zoomOf(afterHide) !== zoomOf(panned)) throw new Error(`Hide done changed zoom from ${panned} to ${afterHide}`);
  await page.click("#view-menu-btn");
  await page.click("#hide-done");

  await page.keyboard.press("2");
  await page.waitForSelector('#canvas .node[data-id="late"]', { timeout: 3000 });
  const todayChecked = await page.locator("#focus-today").getAttribute("aria-checked");
  if (todayChecked !== "true") throw new Error("Heute is not checked");
  const dimmed = await page.locator('#canvas .node[data-id="plain"]').getAttribute("class");
  if (!dimmed?.includes("focus-dim")) throw new Error(`plain task class is ${dimmed}`);
  const match = await page.locator('#canvas .node[data-id="today"]').getAttribute("class");
  if (!match?.includes("focus-match")) throw new Error(`today task class is ${match}`);
  const path = await page.locator('#canvas .node[data-id="branch"]').getAttribute("class");
  if (!path?.includes("focus-path")) throw new Error(`branch class is ${path}`);
  const overdue = await page.locator('#canvas .node[data-id="late"]').getAttribute("class");
  if (!overdue?.includes("overdue")) throw new Error(`overdue class is ${overdue}`);

  await page.keyboard.press("3");
  await page.waitForSelector('#canvas .node[data-id="sixth"]', { timeout: 3000 });
  const laterClass = await page.locator('#canvas .node[data-id="later"]').getAttribute("class");
  if (!laterClass?.includes("focus-dim")) throw new Error("day seven should stay dimmed in Woche");

  await page.keyboard.press("4");
  await page.waitForFunction(() => document.querySelector("#focus-next")?.getAttribute("aria-checked") === "true");
  const nextClass = await page.locator('#canvas .node[data-id="next"]').getAttribute("class");
  if (!nextClass?.includes("focus-match")) throw new Error(`next task class is ${nextClass}`);

  await page.locator('#canvas .node[data-id="next"] .checkbox-hit').click();
  await page.waitForFunction(() => document.querySelector("#focus-empty")?.textContent?.includes("Kein nächster Schritt"), null, {
    timeout: 3000,
  });
  const empty = await page.locator("#focus-empty").textContent();
  if (empty !== "Kein nächster Schritt 🎉") throw new Error(`empty hint is ${empty}`);

  await page.keyboard.press("1");
  await page.waitForFunction(() => document.querySelector('#canvas .node[data-id="late"]') === null, null, { timeout: 3000 });
  const stored = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("todomaps");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const maps = await new Promise((resolve, reject) => {
      const tx = db.transaction("maps", "readonly");
      const request = tx.objectStore("maps").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const focus = maps.find((item) => item.title === "Focus map");
    return focus?.root?.children?.find((child) => child.id === "branch")?.collapsed ?? null;
  });
  if (stored !== true) throw new Error(`collapsed state was persisted as ${stored}`);

  await page.goto(`${origin}/help`, { waitUntil: "domcontentloaded" });
  const help = await page.locator("body").innerText();
  if (!help.includes("Map focus") || !help.includes("Heute ist nichts fällig") || !help.includes("keeps the current pan and zoom")) {
    throw new Error("help page is missing map focus");
  }

  console.log("map focus e2e passed");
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
