import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4179;
const origin = `http://127.0.0.1:${port}`;
const slug = "g2hzv9kqqk3f";

function mapPayload(version, extra) {
  const children = [
    { id: "item-1", text: "Item 1", done: false, collapsed: false, children: [] },
    {
      id: "item-2",
      text: "Item 2",
      done: false,
      collapsed: false,
      children: [
        { id: "item-21", text: "Item 2.1", done: false, collapsed: false, children: [] },
        { id: "item-22", text: "Item 2.2", done: false, collapsed: false, children: [] },
      ],
    },
  ];
  if (extra) children.push({ id: "live", text: extra, done: false, collapsed: false, children: [] });
  return {
    slug,
    title: "Test",
    theme: "dark",
    hideDone: false,
    version,
    updatedAt: `2026-12-31T00:46:4${version}.000Z`,
    root: {
      id: "root",
      text: "Test",
      done: false,
      collapsed: false,
      children: [{ id: "group", text: "Meine Gruppe", done: false, collapsed: false, children }],
    },
  };
}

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
  if (preview.exitCode) throw new Error("preview server exited before the test started");
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  let version = 1;
  let extra = "";
  await page.route("**/api/me", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
  });
  await page.route(`**/api/public/maps/${slug}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mapPayload(version, extra)),
    });
  });

  await page.goto(`${origin}/p/${slug}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#canvas.ready", { timeout: 10000 });
  const visible = await page.evaluate(() => {
    const canvas = document.querySelector("#canvas");
    const labels = [...document.querySelectorAll("#canvas .node")].map((node) => node.textContent ?? "");
    const boxes = [...document.querySelectorAll("#canvas .node")].map((node) => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    return {
      opacity: canvas ? getComputedStyle(canvas).opacity : "missing",
      labels,
      boxes,
      edges: document.querySelectorAll("#canvas .edge").length,
    };
  });
  if (visible.opacity !== "1") throw new Error(`public canvas opacity is ${visible.opacity}`);
  for (const label of ["Test", "Meine Gruppe", "Item 1", "Item 2", "Item 2.1", "Item 2.2"]) {
    if (!visible.labels.some((text) => text.includes(label))) throw new Error(`missing visible label ${label}`);
  }
  if (visible.edges < 5) throw new Error(`expected edges, got ${visible.edges}`);
  if (visible.boxes.some((box) => box.width < 8 || box.height < 8)) throw new Error("a public node has no visible box");

  const fitted = await page.locator("#viewport").getAttribute("transform");
  const canvas = page.locator("#canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40);
  await page.mouse.up();
  const panned = await page.locator("#viewport").getAttribute("transform");
  if (panned === fitted) throw new Error("pan did not move the public map");
  await page.click("#public-fit");
  const refit = await page.locator("#viewport").getAttribute("transform");
  if (refit === panned) throw new Error("Fit did not restore the public map");

  version = 2;
  extra = "Live item";
  await page.waitForFunction(() => document.body.textContent?.includes("Live item"), null, { timeout: 8000 });

  const fresh = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: "de-DE" });
  await fresh.route("**/api/me", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
  });
  await fresh.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  await fresh.waitForSelector("#canvas.ready", { timeout: 10000 });
  const starter = await fresh.evaluate(() => ({
    options: [...document.querySelectorAll("#map-select option")].map((option) => option.textContent),
    nodes: document.querySelectorAll("#canvas .node").length,
    emptyHidden: document.querySelector("#empty-state")?.hasAttribute("hidden") ?? false,
    german: document.body.textContent?.includes("Tastatur") ?? false,
  }));
  if (starter.options.length === 0) throw new Error("fresh visitor map selector is empty");
  if (starter.nodes < 2) throw new Error("fresh visitor canvas is blank");
  if (!starter.emptyHidden) throw new Error("fresh visitor saw the empty state");
  if (!starter.german) throw new Error("fresh German visitor did not get the German example map");
  const source = await fresh.locator('#app-footer a[href="https://github.com/giantvoid/todomaps"]').textContent();
  if (source !== "Quellcode") throw new Error(`fresh German visitor source link is ${source}`);
  await fresh.keyboard.press("Control+F");
  await fresh.waitForSelector("#search:not([hidden])", { timeout: 3000 });
  await fresh.keyboard.press("Escape");
  const node = fresh.locator("#canvas .node").nth(1);
  await node.click({ button: "right" });
  await fresh.waitForSelector("#node-menu:not([hidden])", { timeout: 3000 });
  await fresh.close();

  const privacy = await fetch(`${origin}/privacy`);
  if (!privacy.ok) throw new Error(`privacy page status ${privacy.status}`);
  const privacyHtml = await privacy.text();
  if (!privacyHtml.includes("Privacy notice") || !privacyHtml.includes("Hetzner in Germany")) {
    throw new Error("privacy page is missing the English notice");
  }

  console.log("public map e2e passed");
} finally {
  await browser?.close();
  if (preview.pid) process.kill(-preview.pid, "SIGTERM");
}
