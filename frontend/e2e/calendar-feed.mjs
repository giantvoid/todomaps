import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4193;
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
  let active = false;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === "/api/me") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          authenticated: true,
          id: "user",
          email: "ada@example.com",
          plan: "FREE",
          providers: [],
          loginMethods: { google: false, github: false, magicLink: true },
        }),
      });
      return;
    }
    if (url.pathname === "/api/entitlements") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ plan: "free", gating: false, features: { icsFeed: true }, limits: { maxMaps: null } }),
      });
      return;
    }
    if (url.pathname === "/api/calendar" && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ active, prefix: active ? "abcd1234" : null, createdAt: active ? "2026-01-01T00:00:00Z" : null }),
      });
      return;
    }
    if (url.pathname === "/api/calendar" && method === "POST") {
      active = true;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          url: "https://todomaps.org/api/cal/abcd1234feed.ics",
          webcal: "webcal://todomaps.org/api/cal/abcd1234feed.ics",
          prefix: "abcd1234",
          createdAt: "2026-01-01T00:00:00Z",
        }),
      });
      return;
    }
    if (url.pathname === "/api/calendar" && method === "DELETE") {
      active = false;
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    if (url.pathname === "/api/maps" && method === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    if (url.pathname === "/api/maps/import") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    if (url.pathname === "/api/trash") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    if (url.pathname === "/api/tokens") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });
  const linked = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("todomaps");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const maps = await new Promise((resolve, reject) => {
      const request = db.transaction("maps").objectStore("maps").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    const map = maps[0];
    const child = map?.root?.children?.[0];
    return child ? { mapId: map.id, nodeId: child.id, text: child.text } : null;
  });
  if (!linked) throw new Error("starter map had no task to link");
  await page.goto(`${origin}/app?map=${linked.mapId}&node=${linked.nodeId}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });
  await page.waitForFunction(
    (nodeId) => document.querySelector("#canvas .node.selected")?.getAttribute("data-id") === nodeId,
    linked.nodeId,
    { timeout: 5000 },
  );

  await page.click("#account-menu-btn");
  await page.click("#account-btn");
  await page.waitForSelector("#account:not([hidden])", { timeout: 3000 });
  await page.waitForSelector("#account-signed-in:not([hidden])", { timeout: 5000 });
  const heading = await page.locator("#account h2").first().textContent();
  if (heading !== "Kalender-Feed") throw new Error(`calendar heading is ${heading}`);
  await page.click("#calendar-create");
  await page.waitForSelector("#calendar-secret:not([hidden])", { timeout: 3000 });
  const secret = await page.locator("#calendar-secret").textContent();
  if (!secret || !secret.includes("https://todomaps.org/api/cal/abcd1234feed.ics")) {
    throw new Error(`calendar secret is ${secret}`);
  }
  const webcal = await page.locator("#calendar-webcal").getAttribute("href");
  if (webcal !== "webcal://todomaps.org/api/cal/abcd1234feed.ics") throw new Error(`webcal link is ${webcal}`);
  if (await page.locator("#calendar-webcal").isHidden()) throw new Error("webcal button stayed hidden");
  await page.click("#calendar-revoke");
  await page.waitForFunction(() => document.querySelector("#calendar-status")?.textContent?.includes("Noch kein Kalender-Feed"), null, {
    timeout: 3000,
  });

  await page.goto(`${origin}/help`, { waitUntil: "domcontentloaded" });
  const help = await page.locator("body").innerText();
  if (!help.includes("Google Calendar") || !help.includes("Apple Calendar") || !help.includes("Outlook")) {
    throw new Error("help page is missing calendar subscription steps");
  }
  if (!help.includes("https://todomaps.org/api/cal/")) {
    throw new Error("help page is missing the calendar feed address");
  }
  if (!help.includes("Google Kalender") || !help.includes("Apple Kalender")) {
    throw new Error("help page is missing German calendar subscription steps");
  }

  console.log("calendar feed e2e passed");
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
