import { describe, expect, it } from "vitest";
import { addChild, createEmptyMap } from "../model/tree";
import { estimateMeasure } from "../render/measure";
import { assignMissingRootSides, layoutMap } from "./layout";

describe("layoutMap", () => {
  it("places the root at the origin and balances first-level branches", () => {
    const map = createEmptyMap("Root");
    addChild(map.root, "One");
    addChild(map.root, "Two");
    addChild(map.root, "Three");
    addChild(map.root, "Four");
    const layout = layoutMap(map.root, { hideDone: false, measure: estimateMeasure });
    const root = layout.nodes.get(map.root.id);
    expect(root?.x).toBe(0);
    expect(root?.y).toBe(0);
    const sides = map.root.children.map((child) => layout.nodes.get(child.id)?.side);
    expect(sides.filter((side) => side === "left").length).toBeGreaterThan(0);
    expect(sides.filter((side) => side === "right").length).toBeGreaterThan(0);
  });

  it("omits completed branches when hideDone is set", () => {
    const map = createEmptyMap("Root");
    const open = addChild(map.root, "Open");
    const done = addChild(map.root, "Done");
    done.done = true;
    const layout = layoutMap(map.root, { hideDone: true, measure: estimateMeasure });
    expect(layout.nodes.has(open.id)).toBe(true);
    expect(layout.nodes.has(done.id)).toBe(false);
  });

  it("lays out 2000 nodes quickly", () => {
    const map = createEmptyMap("Root");
    for (let branch = 0; branch < 20; branch += 1) {
      const group = addChild(map.root, `Branch ${branch}`);
      for (let i = 0; i < 99; i += 1) addChild(group, `Task ${branch}-${i}`);
    }
    const started = performance.now();
    const layout = layoutMap(map.root, { hideDone: false, measure: estimateMeasure });
    const elapsed = performance.now() - started;
    expect(layout.nodes.size).toBe(2001);
    expect(elapsed).toBeLessThan(50);
  });

  it("keeps a stored branch side after the branch collapses", () => {
    const map = createEmptyMap("Root");
    const heavy = addChild(map.root, "Heavy");
    const light = addChild(map.root, "Light");
    for (let i = 0; i < 6; i += 1) addChild(heavy, `Task ${i}`);
    assignMissingRootSides(map.root, estimateMeasure);
    const before = layoutMap(map.root, { hideDone: false, measure: estimateMeasure });
    const heavySide = before.nodes.get(heavy.id)?.side;
    const lightSide = before.nodes.get(light.id)?.side;
    expect(heavySide === "left" || heavySide === "right").toBe(true);
    expect(lightSide).not.toBe(heavySide);
    heavy.collapsed = true;
    const after = layoutMap(map.root, { hideDone: false, measure: estimateMeasure });
    expect(after.nodes.get(heavy.id)?.side).toBe(heavySide);
    expect(after.nodes.get(light.id)?.side).toBe(lightSide);
  });

  it("does not layout children of a collapsed group", () => {
    const map = createEmptyMap("Root");
    const group = addChild(map.root, "Group");
    const child = addChild(group, "Hidden");
    group.collapsed = true;
    const layout = layoutMap(map.root, { hideDone: false, measure: estimateMeasure });
    expect(layout.nodes.has(group.id)).toBe(true);
    expect(layout.nodes.has(child.id)).toBe(false);
  });
});
