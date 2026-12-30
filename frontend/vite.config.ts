import { defineConfig, type Plugin } from "vite";

const apiProxy = process.env.TODOMAPS_API_PROXY ?? "http://127.0.0.1:8080";

const htmlRoutes = new Set(["/app", "/help", "/impressum", "/datenschutz"]);

function prettyHtmlRoutes(): Plugin {
  const rewrite = (req: { url?: string | undefined }, _res: unknown, next: () => void) => {
    const raw = req.url ?? "";
    const path = raw.split("?")[0] ?? "";
    const query = raw.includes("?") ? raw.slice(raw.indexOf("?")) : "";
    if (htmlRoutes.has(path)) req.url = `${path}.html${query}`;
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

export default defineConfig({
  root: ".",
  publicDir: "public",
  plugins: [prettyHtmlRoutes()],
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
    },
  },
});
