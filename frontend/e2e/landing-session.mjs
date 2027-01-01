import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4187;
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
  await waitForServer(`${origin}/`, 20000);
  if (preview.exitCode) throw new Error("preview server exited before the test started");
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });

  const anonymous = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await anonymous.goto(`${origin}/`, { waitUntil: "networkidle" });
  if (!anonymous.url().startsWith(`${origin}/`) || anonymous.url().includes("/app")) {
    throw new Error(`anonymous visitor left the landing page: ${anonymous.url()}`);
  }
  if (!(await anonymous.getByRole("link", { name: "Kostenlos starten" }).first().isVisible())) {
    throw new Error("anonymous visitor did not see the landing call to action");
  }
  await anonymous.goto(`${origin}/en/`, { waitUntil: "networkidle" });
  if (anonymous.url().includes("/app")) throw new Error(`anonymous English visitor was redirected: ${anonymous.url()}`);
  if (!(await anonymous.getByRole("link", { name: "Start for free" }).first().isVisible())) {
    throw new Error("anonymous English visitor did not see the landing call to action");
  }
  await anonymous.close();

  const signedIn = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await signedIn.addCookies([{ name: "tm_signed_in", value: "1", url: origin }]);
  const page = await signedIn.newPage();
  await page.route("**/api/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ authenticated: true, id: "user", email: "ada@example.com", plan: "FREE", providers: [], loginMethods: {} }),
    });
  });
  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
  await page.waitForURL(`${origin}/app`, { timeout: 5000 });
  await page.goto(`${origin}/en/`, { waitUntil: "domcontentloaded" });
  await page.waitForURL(`${origin}/app`, { timeout: 5000 });

  await page.goto(`${origin}/?home`, { waitUntil: "networkidle" });
  if (!page.url().includes("home") || page.url().includes("/app")) {
    throw new Error(`?home did not keep the landing page: ${page.url()}`);
  }
  if (!(await page.getByRole("link", { name: "Kostenlos starten" }).first().isVisible())) {
    throw new Error("?home did not show the landing page");
  }
  await page.goto(`${origin}/en/?home`, { waitUntil: "networkidle" });
  if (page.url().includes("/app")) throw new Error(`English ?home redirected: ${page.url()}`);
  if (!(await page.getByRole("link", { name: "Start for free" }).first().isVisible())) {
    throw new Error("English ?home did not show the landing page");
  }

  await page.goto(`${origin}/app`, { waitUntil: "domcontentloaded" });
  const home = page.locator('#app-footer a[href="/?home"]');
  await home.click();
  await page.waitForURL(`${origin}/?home`, { timeout: 5000 });
  if (!(await page.getByRole("link", { name: "Kostenlos starten" }).first().isVisible())) {
    throw new Error("Home link did not show the landing page");
  }
  await signedIn.close();

  console.log("landing session e2e passed");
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
