import { createNode } from "./tree";
import { nowIso } from "./ids";
import type { MindMap } from "./types";

export function createStarterMap(): MindMap {
  const createdAt = nowIso();
  const root = createNode("todomaps", {
    id: "root",
    children: [
      createNode("Keyboard", {
        children: [
          createNode("Tab adds a child"),
          createNode("Enter adds a sibling"),
          createNode("Space toggles done"),
          createNode("Type or F2 to rename"),
        ],
      }),
      createNode("Maps", {
        children: [
          createNode("Switch maps in the top bar"),
          createNode("Each map keeps its own theme"),
          createNode("Works offline in this browser"),
        ],
      }),
      createNode("Structure", {
        children: [
          createNode("A node without children is a todo"),
          createNode("A node with children is a group"),
          createNode("Drag a node onto another to reparent"),
        ],
      }),
      createNode("Try it", {
        children: [
          createNode("Select me and press Tab"),
          createNode("Then type the task name"),
          createNode("Press Space when it is done"),
        ],
      }),
    ],
  });
  return {
    id: "starter",
    title: "todomaps",
    theme: "light",
    hideDone: false,
    root,
    createdAt,
    updatedAt: createdAt,
  };
}
