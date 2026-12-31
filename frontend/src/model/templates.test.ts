import { describe, expect, it } from "vitest";
import { createTemplateMap, TEMPLATE_IDS } from "./templates";
import { walk } from "./tree";

describe("map templates", () => {
  it("builds German and English maps for every template", () => {
    for (const id of TEMPLATE_IDS) {
      const german = createTemplateMap(id, "de");
      const english = createTemplateMap(id, "en");
      expect(german.root.children.length).toBeGreaterThan(2);
      expect(english.root.children.length).toBe(german.root.children.length);
      expect(german.title).not.toBe(english.title);
      const texts: string[] = [];
      walk(german.root, (node) => texts.push(node.text));
      expect(texts.every((text) => text.length > 0)).toBe(true);
    }
    expect(createTemplateMap("umzug", "de").root.children[0]?.text).toBe("Vorbereitung");
    expect(createTemplateMap("umzug", "en").root.children[0]?.text).toBe("Preparation");
    expect(createTemplateMap("akquise", "de").title).toBe("Akquise");
    expect(createTemplateMap("wochenplanung", "en").title).toBe("Weekly planning");
  });
});
