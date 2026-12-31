import { describe, expect, it } from "vitest";
import { addChild, cloneMap, createEmptyMap, toggleDone } from "./tree";
import {
  collectDueTasks,
  dueBadge,
  dueStatus,
  inDueRange,
  setDue,
  setNote,
  setPriority,
  weekEnd,
} from "./due";
import { jsonToMap, mapToJson } from "../io/jsonfmt";

describe("due dates, priority, and notes", () => {
  it("classifies overdue, today, and soon", () => {
    const map = createEmptyMap("Root");
    const task = addChild(map.root, "Call");
    setDue(task, "2026-12-30");
    expect(dueStatus(task, "2026-12-31")).toBe("overdue");
    expect(dueBadge(task, "2026-12-31")).toBe("Overdue");
    expect(dueBadge(task, "2026-12-31", "de")).toBe("Überfällig");
    setDue(task, "2026-12-31", "09:30");
    expect(dueStatus(task, "2026-12-31")).toBe("today");
    expect(dueBadge(task, "2026-12-31")).toBe("Today 09:30");
    expect(dueBadge(task, "2026-12-31", "de")).toBe("Heute 09:30");
    setDue(task, "2027-01-02");
    expect(dueBadge(task, "2026-12-31", "de")).toBe("Bald");
    expect(dueStatus(task, "2026-12-31")).toBe("soon");
    setDue(task, "2027-01-10");
    expect(dueStatus(task, "2026-12-31")).toBeNull();
  });

  it("hides the badge when the task is done and clears invalid values", () => {
    const map = createEmptyMap("Root");
    const task = addChild(map.root, "Call");
    setDue(task, "2026-12-31");
    toggleDone(task);
    expect(dueBadge(task, "2026-12-31")).toBeNull();
    setDue(task, "31.12.2026", "25:00");
    expect(task.due).toBeUndefined();
    expect(task.dueTime).toBeUndefined();
  });

  it("lists overdue and this week's open nodes across maps", () => {
    const first = createEmptyMap("Inbox");
    const late = addChild(first.root, "Late");
    const today = addChild(first.root, "Today");
    const later = addChild(first.root, "Later");
    setDue(late, "2026-12-28");
    setDue(today, "2026-12-31", "08:00");
    setDue(later, "2027-01-08");
    const second = createEmptyMap("Move");
    const week = addChild(second.root, "Pack");
    setDue(week, "2027-01-02");
    expect(weekEnd("2026-12-31")).toBe("2027-01-03");
    expect(inDueRange(week, "week", "2026-12-31")).toBe(true);
    const todayHits = collectDueTasks([first, second], "today", "2026-12-31");
    expect(todayHits.map((hit) => hit.text)).toEqual(["Late", "Today"]);
    const weekHits = collectDueTasks([first, second], "week", "2026-12-31");
    expect(weekHits.map((hit) => hit.text)).toEqual(["Late", "Today", "Pack"]);
  });

  it("round-trips due, priority, and note through JSON and clone", () => {
    const map = createEmptyMap("JSON map");
    const task = addChild(map.root, "Task");
    setDue(task, "2026-12-31", "14:00");
    setPriority(task, "high");
    setNote(task, "Bring the contract");
    const cloned = cloneMap(map);
    expect(cloned.root.children[0]?.due).toBe("2026-12-31");
    expect(cloned.root.children[0]?.dueTime).toBe("14:00");
    expect(cloned.root.children[0]?.priority).toBe("high");
    expect(cloned.root.children[0]?.note).toBe("Bring the contract");
    const imported = jsonToMap(mapToJson(map));
    expect(imported.root.children[0]?.due).toBe("2026-12-31");
    expect(imported.root.children[0]?.note).toBe("Bring the contract");
    setDue(task, null);
    setPriority(task, "none");
    setNote(task, "  ");
    expect(task.due).toBeUndefined();
    expect(task.priority).toBeUndefined();
    expect(task.note).toBeUndefined();
  });
});
