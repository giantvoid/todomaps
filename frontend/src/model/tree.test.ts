import { describe, expect, it } from "vitest";
import {
  addChild,
  addSibling,
  createEmptyMap,
  deleteNode,
  isDone,
  isTodo,
  leafStats,
  indentNode,
  moveNode,
  outdentNode,
  progressLabel,
  reorderSibling,
  setNodeDone,
  setRootSide,
  toggleDone,
} from "./tree";

describe("todo/group rules", () => {
  it("keeps the map title when the root text changes", () => {
    const map = createEmptyMap("Akquise");
    map.root.text = "Inbox";
    addChild(map.root, "Call");
    expect(map.title).toBe("Akquise");
    expect(map.root.text).toBe("Inbox");
  });

  it("treats a childless node as a todo and a parent as a group", () => {
    const map = createEmptyMap("Root");
    expect(isTodo(map.root)).toBe(true);
    addChild(map.root, "A");
    expect(isTodo(map.root)).toBe(false);
    expect(progressLabel(map.root)).toBe("0/1");
  });

  it("marks a group done only when every leaf is done", () => {
    const map = createEmptyMap("Root");
    const a = addChild(map.root, "A");
    const b = addChild(map.root, "B");
    const nested = addChild(a, "A1");
    expect(isDone(map.root)).toBe(false);
    toggleDone(nested);
    expect(isDone(a)).toBe(true);
    expect(leafStats(map.root)).toEqual({ done: 1, total: 2 });
    toggleDone(b);
    expect(isDone(map.root)).toBe(true);
    expect(progressLabel(map.root)).toBe("2/2");
  });

  it("discards a todo check when the node gets children", () => {
    const map = createEmptyMap("Root");
    const todo = addChild(map.root, "Buy milk");
    toggleDone(todo);
    expect(todo.done).toBe(true);
    addChild(todo, "Oat");
    expect(todo.done).toBe(false);
    expect(isTodo(todo)).toBe(false);
    expect(isDone(todo)).toBe(false);
  });

  it("turns a group back into an open todo when the last child is removed", () => {
    const map = createEmptyMap("Root");
    const group = addChild(map.root, "Group");
    const child = addChild(group, "Only");
    toggleDone(child);
    expect(isDone(group)).toBe(true);
    deleteNode(map.root, child.id);
    expect(isTodo(group)).toBe(true);
    expect(group.done).toBe(false);
  });

  it("toggles every leaf when a group is checked", () => {
    const map = createEmptyMap("Root");
    const group = addChild(map.root, "Group");
    addChild(group, "One");
    addChild(group, "Two");
    setNodeDone(group, true);
    expect(isDone(group)).toBe(true);
    toggleDone(group);
    expect(isDone(group)).toBe(false);
  });

  it("adds a sibling after the current node, and a child when the root is selected", () => {
    const map = createEmptyMap("Root");
    const first = addSibling(map.root, map.root.id, "First");
    expect(first?.text).toBe("First");
    const second = addSibling(map.root, first!.id, "Second");
    expect(map.root.children.map((child) => child.text)).toEqual(["First", "Second"]);
    expect(second?.text).toBe("Second");
  });

  it("reparents a node and refuses to drop onto its own descendant", () => {
    const map = createEmptyMap("Root");
    const left = addChild(map.root, "Left");
    const right = addChild(map.root, "Right");
    const leaf = addChild(left, "Leaf");
    expect(moveNode(map.root, left.id, leaf.id, "child")).toBe(false);
    expect(moveNode(map.root, leaf.id, right.id, "child")).toBe(true);
    expect(left.children).toHaveLength(0);
    expect(isTodo(left)).toBe(true);
    expect(right.children.map((child) => child.text)).toEqual(["Leaf"]);
  });

  it("reorders, indents, outdents, and switches a top-level side", () => {
    const map = createEmptyMap("Root");
    const left = addChild(map.root, "Left");
    const right = addChild(map.root, "Right");
    const leaf = addChild(left, "Leaf");
    left.side = "left";
    right.side = "right";
    expect(reorderSibling(map.root, right.id, -1)).toBe(true);
    expect(map.root.children.map((child) => child.text)).toEqual(["Right", "Left"]);
    expect(indentNode(map.root, leaf.id)).toBe(false);
    expect(outdentNode(map.root, leaf.id)).toBe(true);
    expect(map.root.children.map((child) => child.text)).toEqual(["Right", "Left", "Leaf"]);
    expect(leaf.side).toBe("left");
    expect(indentNode(map.root, leaf.id)).toBe(true);
    expect(left.children.map((child) => child.text)).toEqual(["Leaf"]);
    expect(leaf.side).toBeUndefined();
    expect(setRootSide(map.root, right.id, "left")).toBe(true);
    expect(right.side).toBe("left");
    expect(moveNode(map.root, leaf.id, right.id, "before")).toBe(true);
    expect(leaf.side).toBe("left");
  });
});
