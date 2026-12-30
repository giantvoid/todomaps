import { defineConfig } from "vite";

const apiProxy = process.env.TODOMAPS_API_PROXY ?? "http://127.0.0.1:8080";

export default defineConfig({
  root: ".",
  publicDir: "public",
  build: {
    target: "es2022",
    sourcemap: false,
    assetsInlineLimit: 0,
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
