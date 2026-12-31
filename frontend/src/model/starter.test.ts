import { describe, expect, it } from "vitest";
import { createStarterMap } from "./starter";
import { walk } from "./tree";

describe("starter map", () => {
  it("builds an English example map by default", () => {
    const map = createStarterMap();
    expect(map.id).toBe("starter");
    expect(map.root.children.map((node) => node.text)).toEqual(["Keyboard", "Maps", "Structure", "Try it"]);
  });

  it("builds a German example map", () => {
    const map = createStarterMap("de");
    const texts: string[] = [];
    walk(map.root, (node) => texts.push(node.text));
    expect(map.root.children.map((node) => node.text)).toEqual(["Tastatur", "Karten", "Struktur", "Ausprobieren"]);
    expect(texts).toContain("Tab legt ein Kind an");
    expect(texts).not.toContain("Tab adds a child");
  });
});
