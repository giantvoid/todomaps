import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4183;
const origin = `http://127.0.0.1:${port}`;
const fixedNow = "2026-12-31T12:00:00.000Z";
const today = "2026-12-31";
const soon = "2027-01-02";
const overdue = "2026-12-26";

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

function overlaps(a, b) {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

async function stubBackend(page) {
  await page.route("**/api/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/api/me")) {
      await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

const preview = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  {
    cwd: new URL("..", import.meta.url),
    stdio: "inherit",
    detached: true,
  },
);

let browser;
try {
  await waitForServer(`${origin}/app`, 20000);
  if (preview.exitCode !== null) throw new Error("preview server exited before the test started");
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    locale: "de-DE",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(fixedNow);
  await stubBackend(page);
  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });

  const map = {
    id: "due-layout",
    title: "Due layout",
    theme: "light",
    hideDone: false,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
    root: {
      id: "root",
      text: "Inbox",
      done: false,
      collapsed: false,
      children: [
        { id: "left-today", text: "GitHub-Profil aufräumen (01.01.)", done: false, collapsed: false, due: today, side: "left", children: [] },
        { id: "left-soon", text: "CV final prüfen (04.01.)", done: false, collapsed: false, due: soon, side: "left", children: [] },
        { id: "left-over", text: "in Gesprächen erst zuhören und Bedarf notieren", done: false, collapsed: false, due: overdue, side: "left", children: [] },
        { id: "right-today", text: "GitHub-Profil aufräumen (01.01.)", done: false, collapsed: false, due: today, side: "right", children: [] },
        { id: "right-soon", text: "CV final prüfen (04.01.)", done: false, collapsed: false, due: soon, side: "right", children: [] },
        { id: "right-over", text: "in Gesprächen erst zuhören und Bedarf notieren", done: false, collapsed: false, due: overdue, side: "right", children: [] },
      ],
    },
  };

  async function openMap(theme) {
    const stored = { ...map, theme };
    await page.evaluate(async (next) => {
      await new Promise((resolve, reject) => {
        const open = indexedDB.open("todomaps", 2);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("maps")) db.createObjectStore("maps", { keyPath: "id" });
          if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
          if (!db.objectStoreNames.contains("trash")) db.createObjectStore("trash", { keyPath: "id" });
        };
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(["maps", "meta"], "readwrite");
          tx.objectStore("maps").put(next);
          tx.objectStore("meta").put({ activeMapId: next.id, migratedPoc: true }, "state");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      });
    }, stored);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#canvas.ready", { timeout: 10000 });
    try {
      await page.waitForFunction(() => {
        const selected = document.querySelector("#map-select");
        const title = selected instanceof HTMLSelectElement ? selected.selectedOptions[0]?.textContent : "";
        return title === "Due layout" && document.querySelectorAll("#canvas .due").length >= 6;
      }, null, { timeout: 10000 });
    } catch (error) {
      const state = await page.evaluate(() => {
        const selected = document.querySelector("#map-select");
        return {
          title: selected instanceof HTMLSelectElement ? selected.selectedOptions[0]?.textContent ?? "" : "",
          badges: [...document.querySelectorAll("#canvas .due")].map((node) => node.textContent),
          nodes: document.querySelectorAll("#canvas .node").length,
          today: new Date().toISOString(),
        };
      });
      throw new Error(`${theme}: due badges did not appear: ${JSON.stringify(state)}`, { cause: error });
    }
  }

  for (const theme of ["light", "dark", "ascii-light", "ascii-dark", "concrete", "cyberpunk"]) {
    await openMap(theme);
    const report = await page.evaluate(() => {
      const hits = [];
      for (const node of document.querySelectorAll("#canvas .node")) {
        const label = node.querySelector(".label");
        const due = node.querySelector(".due");
        if (!label || !due) continue;
        const box = node.querySelector(".node-bg")?.getBoundingClientRect();
        const checkbox = node.querySelector(".checkbox")?.getBoundingClientRect();
        hits.push({
          text: label.textContent,
          badge: due.textContent,
          label: label.getBoundingClientRect().toJSON(),
          due: due.getBoundingClientRect().toJSON(),
          box: box ? box.toJSON() : null,
          checkbox: checkbox ? checkbox.toJSON() : null,
        });
      }
      return hits;
    });
    if (report.length < 6) throw new Error(`${theme}: expected due badges, got ${report.length}`);
    const badges = new Set(report.map((hit) => hit.badge));
    for (const label of ["Heute", "Bald", "Überfällig"]) {
      if (!badges.has(label)) throw new Error(`${theme}: missing German badge ${label}, saw ${[...badges].join(", ")}`);
    }
    for (const hit of report) {
      if (overlaps(hit.label, hit.due)) {
        throw new Error(`${theme}: badge ${hit.badge} overlaps text ${hit.text}`);
      }
      if (hit.checkbox && overlaps(hit.checkbox, hit.due)) {
        throw new Error(`${theme}: badge ${hit.badge} overlaps the checkbox on ${hit.text}`);
      }
      if (hit.box && (hit.due.left < hit.box.left - 1 || hit.due.right > hit.box.right + 1)) {
        throw new Error(`${theme}: badge ${hit.badge} sits outside the node on ${hit.text}`);
      }
    }
  }

  console.log("due badge e2e passed");
} finally {
  await browser?.close();
  if (preview.pid && preview.exitCode === null) process.kill(-preview.pid, "SIGTERM");
}
