import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4183;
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

function shiftDate(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function overlaps(a, b) {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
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
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "de-DE" });
  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  const today = await page.evaluate(() => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  });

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
        { id: "left-soon", text: "CV final prüfen (04.01.)", done: false, collapsed: false, due: shiftDate(today, 2), side: "left", children: [] },
        { id: "left-over", text: "in Gesprächen erst zuhören und Bedarf notieren", done: false, collapsed: false, due: shiftDate(today, -5), side: "left", children: [] },
        { id: "right-today", text: "GitHub-Profil aufräumen (01.01.)", done: false, collapsed: false, due: today, side: "right", children: [] },
        { id: "right-soon", text: "CV final prüfen (04.01.)", done: false, collapsed: false, due: shiftDate(today, 2), side: "right", children: [] },
        { id: "right-over", text: "in Gesprächen erst zuhören und Bedarf notieren", done: false, collapsed: false, due: shiftDate(today, -5), side: "right", children: [] },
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
    await page.waitForFunction(() => document.querySelectorAll("#canvas .due").length >= 6);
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
