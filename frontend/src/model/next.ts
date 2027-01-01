import { findParent, isTodo, walk } from "./tree";
import type { MapNode, MindMap } from "./types";

export interface NextHit {
  mapId: string;
  mapTitle: string;
  nodeId: string;
  text: string;
  path: string;
}

export function applyNext(node: MapNode, raw: unknown): void {
  if (raw === true && isTodo(node) && !node.done) node.next = true;
  else delete node.next;
}

export function setNextAction(root: MapNode, nodeId: string, next: boolean): boolean {
  const node = find(root, nodeId);
  if (!node || !isTodo(node) || node.done) return false;
  const parent = findParent(root, nodeId);
  if (!parent) return false;
  if (!next) {
    delete node.next;
    return true;
  }
  for (const child of parent.children) {
    if (child.id !== node.id) delete child.next;
  }
  node.next = true;
  return true;
}

export function clearNextIfClosed(node: MapNode): boolean {
  if (!node.next) return false;
  if (!node.done && isTodo(node)) return false;
  delete node.next;
  return true;
}

export function suggestNextSibling(root: MapNode, nodeId: string): MapNode | null {
  const parent = findParent(root, nodeId);
  if (!parent) return null;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  if (index < 0) return null;
  const ordered = [...parent.children.slice(index + 1), ...parent.children.slice(0, index)];
  return ordered.find((child) => isTodo(child) && !child.done) ?? null;
}

export function normalizeNext(root: MapNode): void {
  walk(root, (node) => {
    if (node.next && (!isTodo(node) || node.done)) delete node.next;
  });
  walk(root, (node) => {
    let kept = false;
    for (const child of node.children) {
      if (!child.next) continue;
      if (kept) delete child.next;
      else kept = true;
    }
  });
}

export function collectNextActions(maps: MindMap[]): NextHit[] {
  const hits: NextHit[] = [];
  for (const map of maps) {
    const visit = (node: MapNode, parents: string[]) => {
      const path = [...parents, node.text || "(empty)"];
      if (node.next && isTodo(node) && !node.done) {
        hits.push({
          mapId: map.id,
          mapTitle: map.title,
          nodeId: node.id,
          text: node.text,
          path: path.join(" › "),
        });
      }
      for (const child of node.children) visit(child, path);
    };
    visit(map.root, []);
  }
  return hits;
}

function find(root: MapNode, id: string): MapNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
