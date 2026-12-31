import { describe, expect, it } from "vitest";
import { History } from "./history";
import { addChild, createEmptyMap } from "./tree";

describe("history", () => {
  it("undoes and redoes within the size limit", () => {
    const history = new History(2);
    const map = createEmptyMap("One");
    history.push(map);
    map.title = "Two";
    history.push(map);
    map.title = "Three";
    history.push(map);
    map.title = "Four";
    expect(history.canUndo).toBe(true);
    const undone = history.undo(map);
    expect(undone?.title).toBe("Three");
    const redone = history.redo(undone!);
    expect(redone?.title).toBe("Four");
    history.undo(redone!);
    history.undo(history.undo(redone!)!);
    expect(history.undo(map)).toBeNull();
  });

  it("drops a snapshot when a move does not happen", () => {
    const history = new History();
    const map = createEmptyMap("Root");
    addChild(map.root, "Task");
    history.push(map);
    history.discard();
    expect(history.canUndo).toBe(false);
  });
});
