import { describe, expect, it } from "vitest";
import { addChild, createEmptyMap } from "../model/tree";
import { estimateMeasure, MAX_TEXT_WIDTH, wrapText } from "./measure";

const LONG =
  "Stundensatz-Ankerpunkte (Versicherung/Bank 115–130 €/h, Handel/remote 100–115 €/h, ANÜ 95–108k €)";

describe("node measurement", () => {
  it("wraps a long label and grows the box height", () => {
    const lines = wrapText(LONG, MAX_TEXT_WIDTH, (value) => value.length * 8);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toContain("Stundensatz-Ankerpunkte");
    const map = createEmptyMap("Root");
    const node = addChild(map.root, LONG);
    const short = estimateMeasure(addChild(map.root, "Kurz"));
    const wrapped = estimateMeasure(node);
    expect(wrapped.lines.length).toBeGreaterThan(1);
    expect(wrapped.height).toBeGreaterThan(short.height);
    expect(wrapped.width).toBeLessThanOrEqual(MAX_TEXT_WIDTH + 44);
  });

  it("keeps a short label on one line", () => {
    expect(wrapText("Angebot", MAX_TEXT_WIDTH, (value) => value.length * 8)).toEqual(["Angebot"]);
  });
});
