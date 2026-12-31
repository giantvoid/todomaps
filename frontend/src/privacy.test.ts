import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("privacy pages", () => {
  it("ships an English privacy notice that matches the German hosting facts", () => {
    const html = readFileSync(resolve("privacy.html"), "utf8");
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("Hetzner in Germany");
    expect(html).toContain("no analytics, advertising, or tracking");
    expect(html).toContain('href="/datenschutz"');
    expect(html).not.toMatch(/google-analytics|googletagmanager|fonts\.googleapis/i);
  });

  it("links the English landing page to the English privacy notice", () => {
    const html = readFileSync(resolve("en.html"), "utf8");
    expect(html).toContain('href="/privacy"');
    expect(html).not.toContain("which is in German");
  });
});
