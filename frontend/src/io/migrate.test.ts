import { describe, expect, it } from "vitest";
import { isDone, isTodo } from "../model/tree";
import { migratePocStorage } from "./migrate";

const poc = {
  activeMapId: "map-1",
  maps: {
    "map-1": {
      id: "root",
      text: "Quick Tutorial",
      type: "root",
      x: 700,
      y: 370,
      children: [
        {
          id: "tut-edit",
          text: "Editing Nodes",
          type: "area",
          children: [
            { id: "tut-e1", text: "Double-click to rename", type: "todo", checked: true, children: [] },
            { id: "tut-e2", text: "Enter adds a child", type: "todo", checked: false, children: [] },
          ],
        },
      ],
    },
  },
};

describe("migratePocStorage", () => {
  it("converts the proof-of-concept localStorage tree", () => {
    const result = migratePocStorage(poc);
    expect(result.maps).toHaveLength(1);
    const map = result.maps[0]!;
    expect(map.title).toBe("Quick Tutorial");
    expect(result.activeMapId).toBe(map.id);
    const group = map.root.children[0]!;
    expect(isTodo(group)).toBe(false);
    expect(group.children[0]?.done).toBe(true);
    expect(group.children[1]?.done).toBe(false);
    expect(isDone(group)).toBe(false);
  });

  it("returns nothing for empty or invalid input", () => {
    expect(migratePocStorage(null).maps).toEqual([]);
    expect(migratePocStorage({}).maps).toEqual([]);
  });
});
