import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";

const apiProxy = process.env.TODOMAPS_API_PROXY ?? "http://127.0.0.1:8080";

const htmlRoutes = new Set(["/app", "/help", "/impressum", "/datenschutz", "/privacy"]);

function prettyHtmlRoutes(): Plugin {
  const rewrite = (req: { url?: string | undefined }, _res: unknown, next: () => void) => {
    const raw = req.url ?? "";
    const path = raw.split("?")[0] ?? "";
    const query = raw.includes("?") ? raw.slice(raw.indexOf("?")) : "";
    if (htmlRoutes.has(path)) req.url = `${path}.html${query}`;
    else if (path === "/en" || path === "/en/") req.url = `/en.html${query}`;
    else if (path.startsWith("/p/")) req.url = `/app.html${query}`;
    next();
  };
  return {
    name: "pretty-html-routes",
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

function walk(dir: string, files: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

function englishLandingCopy(): Plugin {
  return {
    name: "english-landing-copy",
    apply: "build",
    closeBundle() {
      const dist = join(process.cwd(), "dist");
      mkdirSync(join(dist, "en"), { recursive: true });
      writeFileSync(join(dist, "en", "index.html"), readFileSync(join(dist, "en.html")));
    },
  };
}

function precacheBuiltAssets(): Plugin {
  return {
    name: "precache-built-assets",
    apply: "build",
    closeBundle() {
      const dist = join(process.cwd(), "dist");
      const swPath = join(dist, "sw.js");
      const assets = [
        ...new Set([
          "/",
          "/app",
          "/help",
          "/impressum",
          "/datenschutz",
          "/privacy",
          "/en",
          "/en/",
          "/en.html",
          ...walk(dist)
            .map((file) => `/${relative(dist, file).replaceAll("\\", "/")}`)
            .filter((path) => path !== "/sw.js"),
        ]),
      ].sort();
      const source = readFileSync(swPath, "utf8");
      const next = source.replace(
        /const PRECACHE = \[[\s\S]*?\];/,
        `const PRECACHE = ${JSON.stringify(assets, null, 2)};`,
      );
      writeFileSync(swPath, next);
    },
  };
}

export default defineConfig({
  root: ".",
  publicDir: "public",
  plugins: [prettyHtmlRoutes(), englishLandingCopy(), precacheBuiltAssets()],
  build: {
    target: "es2022",
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: "index.html",
        app: "app.html",
        help: "help.html",
        impressum: "impressum.html",
        datenschutz: "datenschutz.html",
        privacy: "privacy.html",
        en: "en.html",
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": apiProxy,
      "/oauth2": apiProxy,
      "/login": apiProxy,
      "/mcp": apiProxy,
      "/cal": apiProxy,
    },
  },
});
