import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pages = [
  {
    file: "index.html",
    lang: "de",
    cta: "Kostenlos starten",
    mcp: "Mit KI-Assistenten nutzen (MCP)",
    source: "Quellcode",
    shot: "app-light-de",
  },
  {
    file: "en.html",
    lang: "en",
    cta: "Start for free",
    mcp: "Use it with an AI assistant (MCP)",
    source: "Source code",
    shot: "app-light-en",
  },
] as const;

function page(file: string): string {
  return readFileSync(resolve(file), "utf8");
}

describe("landing pages", () => {
  for (const entry of pages) {
    it(`${entry.file} is a local product page`, () => {
      const html = page(entry.file);
      expect(html).toContain(`<html lang="${entry.lang}">`);
      expect(html).toContain(entry.cta);
      expect(html).toContain('href="/app"');
      expect(html).toContain(entry.mcp);
      expect(html).toContain("https://todomaps.org/mcp");
      expect(html).toContain("<details>");
      expect(html).toContain("Hetzner");
      expect(html).toContain(`/landing/${entry.shot}.avif`);
      expect(html).toContain(`/landing/${entry.shot}.webp`);
      expect(html).toContain(`/landing/${entry.shot}-640.avif`);
      expect(html).toContain('width="1280"');
      expect(html).toContain('height="800"');
      expect(html).toContain('width="780"');
      expect(html).toContain('height="1688"');
      expect(html).not.toMatch(/€|\$\d|price|Preis/i);
      expect(html).not.toMatch(/google-analytics|googletagmanager|fonts\.googleapis|cdn\./i);
      expect(html).toContain(`href="https://github.com/giantvoid/todomaps">${entry.source}</a>`);
      expect(html.replaceAll("https://github.com/giantvoid/todomaps", "")).not.toMatch(/https?:\/\/(?!todomaps\.org)/);
      expect(html).toContain('<script src="/landing-session.js"></script>');
      expect(html.indexOf("/landing-session.js")).toBeLessThan(html.indexOf("</head>"));
    });
  }

  it("sends signed-in visitors to the app unless the landing page is requested", () => {
    const script = readFileSync(resolve("public/landing-session.js"), "utf8");
    expect(script).toContain('has("home")');
    expect(script).toContain("tm_signed_in=1");
    expect(script).toContain('location.replace("/app")');
    expect(script).toContain('fetch("/api/me"');
    expect(script).not.toMatch(/https?:\/\//);
    const app = readFileSync(resolve("app.html"), "utf8");
    expect(app).toContain('href="/?home">Home</a>');
  });

  it("ships AVIF and WebP screenshots for light, dark, and mobile", () => {
    for (const lang of ["de", "en"]) {
      for (const shot of ["light", "dark", "mobile"]) {
        const names = [`app-${shot}-${lang}`, `app-${shot}-${lang}-${shot === "mobile" ? "390" : "640"}`];
        for (const name of names) {
          for (const ext of ["avif", "webp"]) {
            const path = resolve("public/landing", `${name}.${ext}`);
            expect(existsSync(path)).toBe(true);
            const bytes = readFileSync(path);
            expect(bytes.byteLength).toBeGreaterThan(1000);
            if (ext === "webp") expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
            if (ext === "avif") expect(bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
          }
        }
      }
    }
  });
});
