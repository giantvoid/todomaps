import { describe, expect, it } from "vitest";
import { createEmptyMap, createNode } from "./tree";
import {
  branchIsStale,
  collectReviewBranches,
  defaultPostponeDate,
  postponeBranch,
  reviewReminderDue,
  stampChangedNodes,
} from "./review";
import type { MindMap } from "./types";

function sample(): MindMap {
  const map = createEmptyMap("light");
  map.title = "Akquise";
  map.createdAt = "2026-12-01T00:00:00.000Z";
  map.updatedAt = "2026-12-01T00:00:00.000Z";
  map.root.text = "Akquise";
  map.root.children = [
    createNode("Welle 1", {
      id: "wave",
      children: [
        createNode("Etengo", { id: "etengo" }),
        createNode("Done", { id: "done", done: true }),
      ],
    }),
    createNode("Inbox", { id: "inbox" }),
  ];
  return map;
}

describe("weekly review", () => {
  it("walks branches that still have open tasks", () => {
    const branches = collectReviewBranches([sample()], new Date("2026-12-20T00:00:00.000Z"));
    expect(branches.map((branch) => branch.path)).toEqual(["Akquise", "Akquise › Welle 1"]);
    expect(branches[1]?.tasks.map((task) => task.text)).toEqual(["Etengo"]);
    expect(branches[1]?.canDelete).toBe(true);
    expect(branches[0]?.tasks.map((task) => task.text)).toEqual(["Inbox"]);
    expect(branches[0]?.canDelete).toBe(false);
    expect(branches[1]?.stale).toBe(true);
  });

  it("uses the map update time when a node has no activity stamp", () => {
    const map = sample();
    const wave = map.root.children[0]!;
    map.updatedAt = "2026-12-18T00:00:00.000Z";
    expect(branchIsStale(map, wave, new Date("2026-12-20T00:00:00.000Z"))).toBe(false);
    map.updatedAt = "2026-12-01T00:00:00.000Z";
    expect(branchIsStale(map, wave, new Date("2026-12-20T00:00:00.000Z"))).toBe(true);
    map.updatedAt = "";
    map.createdAt = "";
    expect(branchIsStale(map, wave, new Date("2026-12-20T00:00:00.000Z"))).toBe(false);
  });

  it("treats a recent edit or completion as progress", () => {
    const map = sample();
    const wave = map.root.children[0]!;
    wave.children[0]!.touchedAt = "2026-12-18T00:00:00.000Z";
    expect(branchIsStale(map, wave, new Date("2026-12-20T00:00:00.000Z"))).toBe(false);
    wave.children[0]!.touchedAt = "2026-12-01T00:00:00.000Z";
    expect(branchIsStale(map, wave, new Date("2026-12-20T00:00:00.000Z"))).toBe(true);
  });

  it("stamps edited nodes and ignores collapse", () => {
    const map = sample();
    const before = structuredClone(map.root);
    map.root.children[0]!.collapsed = true;
    stampChangedNodes(before, map.root, "2026-12-20T00:00:00.000Z");
    expect(map.root.children[0]!.touchedAt).toBeUndefined();
    map.root.children[0]!.children[0]!.done = true;
    stampChangedNodes(before, map.root, "2026-12-21T00:00:00.000Z");
    expect(map.root.children[0]!.children[0]!.touchedAt).toBe("2026-12-21T00:00:00.000Z");
  });

  it("postpones open tasks in the branch and reminds after a week", () => {
    const map = sample();
    expect(postponeBranch(map.root, "wave", defaultPostponeDate("2026-12-20"))).toBe(true);
    expect(map.root.children[0]!.children[0]!.due).toBe("2026-12-27");
    expect(reviewReminderDue(null, [map], new Date("2026-12-10T00:00:00.000Z"))).toBe(true);
    expect(reviewReminderDue("2026-12-18T00:00:00.000Z", [map], new Date("2026-12-20T00:00:00.000Z"))).toBe(false);
    expect(reviewReminderDue("2026-12-01T00:00:00.000Z", [map], new Date("2026-12-20T00:00:00.000Z"))).toBe(true);
  });
});
