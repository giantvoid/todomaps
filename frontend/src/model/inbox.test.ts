import { describe, expect, it } from "vitest";
import { createEmptyMap, createNode } from "./tree";
import {
  assignInboxTask,
  captureTask,
  createInboxMap,
  isInbox,
  listInboxBranches,
  mergeInboxMaps,
  openInboxTasks,
  suggestBranch,
  workMaps,
} from "./inbox";

function sampleMap() {
  const map = createEmptyMap("light");
  map.id = "map-1";
  map.title = "Akquise";
  map.root.text = "Akquise";
  map.root.children = [
    createNode("Welle 1", {
      id: "wave",
      children: [createNode("Etengo anschreiben", { id: "etengo" })],
    }),
    createNode("Umzug", {
      id: "move",
      children: [createNode("Kartons kaufen", { id: "boxes" })],
    }),
  ];
  return map;
}

describe("inbox capture", () => {
  it("keeps the inbox out of the normal map list", () => {
    const inbox = createInboxMap();
    const map = sampleMap();
    expect(isInbox(inbox)).toBe(true);
    expect(workMaps([map, inbox]).map((item) => item.id)).toEqual(["map-1"]);
  });

  it("captures a task and files it on a branch", () => {
    const inbox = createInboxMap();
    const map = sampleMap();
    const task = captureTask(inbox, "  Etengo anrufen  ", "2027-01-15");
    expect(task?.text).toBe("Etengo anrufen");
    expect(task?.due).toBe("2027-01-15");
    expect(openInboxTasks(inbox)).toHaveLength(1);
    const moved = assignInboxTask(inbox, task!.id, map, "wave");
    expect(moved?.text).toBe("Etengo anrufen");
    expect(openInboxTasks(inbox)).toHaveLength(0);
    expect(map.root.children[0]?.children.map((child) => child.text)).toEqual([
      "Etengo anschreiben",
      "Etengo anrufen",
    ]);
  });

  it("suggests a branch from local token overlap", () => {
    const map = sampleMap();
    const branches = listInboxBranches([map, createInboxMap()]);
    expect(branches.map((branch) => branch.path)).toEqual(["Akquise", "Akquise › Welle 1", "Akquise › Umzug"]);
    expect(suggestBranch("Etengo Angebot", branches, [map])?.nodeId).toBe("wave");
    expect(suggestBranch("Kartons", branches, [map])?.nodeId).toBe("move");
    expect(suggestBranch("etwas neues", branches, [map])).toBeNull();
  });

  it("merges a second inbox into the one that already holds tasks", () => {
    const kept = createInboxMap();
    kept.createdAt = "2027-01-01T00:00:00.000Z";
    captureTask(kept, "MCP Eingang");
    captureTask(kept, "Zweite Aufgabe");
    const extra = createInboxMap();
    extra.createdAt = "2027-01-02T00:00:00.000Z";
    captureTask(extra, "Lokal erfasst");
    const merged = mergeInboxMaps([extra, kept]);
    expect(merged.removed.map((map) => map.id)).toEqual([extra.id]);
    expect(merged.maps.filter(isInbox)).toHaveLength(1);
    expect(openInboxTasks(merged.maps.find(isInbox)!).map((task) => task.text).sort()).toEqual([
      "Lokal erfasst",
      "MCP Eingang",
      "Zweite Aufgabe",
    ]);
  });
});
