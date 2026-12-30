import { describe, expect, it } from "vitest";
import { addChild, createEmptyMap } from "../model/tree";
import { estimateMeasure } from "../render/measure";
import { layoutMap } from "./layout";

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
