import { describe, expect, it } from "vitest";
import { collectNextActions, normalizeNext, setNextAction, suggestNextSibling } from "./next";
import { addChild, createNode, setNodeDone } from "./tree";
import type { MindMap } from "./types";

function mapWithBranch(): { map: MindMap; first: string; second: string; nested: string } {
  const first = createNode("Etengo anschreiben");
  const second = createNode("Angebot schicken");
  const nestedTask = createNode("Liste prüfen");
  const nested = createNode("Welle 1", { children: [nestedTask] });
  const branch = createNode("Akquise", { children: [first, second, nested] });
  const root = createNode("Inbox", { children: [branch] });
  return {
    map: {
      id: "map-1",
      title: "Vertrieb",
      theme: "light",
      hideDone: false,
      root,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    first: first.id,
    second: second.id,
    nested: nestedTask.id,
  };
}

describe("next actions", () => {
  it("keeps one next action per branch and lists the path", () => {
    const { map, first, second, nested } = mapWithBranch();
    expect(setNextAction(map.root, first, true)).toBe(true);
    expect(setNextAction(map.root, second, true)).toBe(true);
    expect(setNextAction(map.root, nested, true)).toBe(true);
    const hits = collectNextActions([map]);
    expect(hits.map((hit) => hit.path)).toEqual([
      "Inbox › Akquise › Angebot schicken",
      "Inbox › Akquise › Welle 1 › Liste prüfen",
    ]);
  });

  it("suggests the next open sibling and does not set it", () => {
    const { map, first, second } = mapWithBranch();
    setNextAction(map.root, first, true);
    const node = map.root.children[0]!.children[0]!;
    setNodeDone(node, true);
    expect(node.next).toBeUndefined();
    expect(suggestNextSibling(map.root, first)?.id).toBe(second);
    expect(collectNextActions([map])).toEqual([]);
  });

  it("clears a next action when the task becomes a branch", () => {
    const { map, first } = mapWithBranch();
    setNextAction(map.root, first, true);
    const node = map.root.children[0]!.children[0]!;
    addChild(node, "Teilschritt");
    normalizeNext(map.root);
    expect(node.next).toBeUndefined();
  });
});
