import { applyNodeMeta } from "./due";
import { applyNext } from "./next";
import { newId } from "./ids";
import type { MapNode, MindMap, ThemeId } from "./types";

export interface LeafStats {
  done: number;
  total: number;
}

export function createNode(text = "", partial: Partial<MapNode> = {}): MapNode {
  const node: MapNode = {
    id: partial.id ?? newId(),
    text,
    done: partial.done ?? false,
    collapsed: partial.collapsed ?? false,
    children: partial.children ?? [],
  };
  applyNodeMeta(node, partial);
  applyNext(node, partial.next);
  copyTouchedAt(node, partial.touchedAt);
  if (partial.inbox === true) node.inbox = true;
  if (partial.side === "left" || partial.side === "right") node.side = partial.side;
  return node;
}

function copyTouchedAt(node: MapNode, raw: unknown): void {
  if (typeof raw === "string" && !Number.isNaN(Date.parse(raw))) node.touchedAt = raw;
  else delete node.touchedAt;
}

export function isTodo(node: MapNode): boolean {
  return node.children.length === 0;
}

export function isGroup(node: MapNode): boolean {
  return node.children.length > 0;
}

export function leafStats(node: MapNode): LeafStats {
  if (isTodo(node)) {
    return { done: node.done ? 1 : 0, total: 1 };
  }
  let done = 0;
  let total = 0;
  for (const child of node.children) {
    const stats = leafStats(child);
    done += stats.done;
    total += stats.total;
  }
  return { done, total };
}

export function isDone(node: MapNode): boolean {
  if (isTodo(node)) return node.done;
  const stats = leafStats(node);
  return stats.total > 0 && stats.done === stats.total;
}

export function progressLabel(node: MapNode): string | null {
  if (isTodo(node)) return null;
  const stats = leafStats(node);
  return `${stats.done}/${stats.total}`;
}

export function findNode(root: MapNode, id: string): MapNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function findParent(root: MapNode, id: string): MapNode | null {
  for (const child of root.children) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found) return found;
  }
  return null;
}

export function walk(root: MapNode, visit: (node: MapNode, parent: MapNode | null) => void): void {
  const stack: Array<{ node: MapNode; parent: MapNode | null }> = [{ node: root, parent: null }];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    visit(current.node, current.parent);
    for (let i = current.node.children.length - 1; i >= 0; i -= 1) {
      const child = current.node.children[i];
      if (child) stack.push({ node: child, parent: current.node });
    }
  }
}

export function collectIds(root: MapNode): string[] {
  const ids: string[] = [];
  walk(root, (node) => ids.push(node.id));
  return ids;
}

export function isDescendant(root: MapNode, ancestorId: string, maybeDescendantId: string): boolean {
  const ancestor = findNode(root, ancestorId);
  if (!ancestor) return false;
  return findNode(ancestor, maybeDescendantId) !== null && ancestorId !== maybeDescendantId;
}

export function cloneNode(node: MapNode): MapNode {
  const copy: MapNode = {
    id: node.id,
    text: node.text,
    done: node.done,
    collapsed: node.collapsed,
    children: node.children.map(cloneNode),
  };
  applyNodeMeta(copy, node);
  applyNext(copy, node.next);
  copyTouchedAt(copy, node.touchedAt);
  if (node.inbox === true) copy.inbox = true;
  if (node.side === "left" || node.side === "right") copy.side = node.side;
  return copy;
}

export function cloneMap(map: MindMap): MindMap {
  return {
    id: map.id,
    title: map.title,
    theme: map.theme,
    hideDone: map.hideDone,
    root: cloneNode(map.root),
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
    ...(map.version === undefined ? {} : { version: map.version }),
    ...(map.publishSlug ? { publishSlug: map.publishSlug } : {}),
  };
}

function normalizeAfterStructureChange(node: MapNode): void {
  if (node.children.length === 0) {
    node.done = false;
    node.collapsed = false;
  } else {
    node.done = false;
  }
}

export function addChild(parent: MapNode, text = ""): MapNode {
  const child = createNode(text);
  parent.children.push(child);
  parent.done = false;
  parent.collapsed = false;
  delete parent.next;
  return child;
}

export function addSibling(root: MapNode, nodeId: string, text = ""): MapNode | null {
  if (root.id === nodeId) {
    return addChild(root, text);
  }
  const parent = findParent(root, nodeId);
  if (!parent) return null;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  if (index < 0) return null;
  const sibling = createNode(text);
  parent.children.splice(index + 1, 0, sibling);
  parent.done = false;
  return sibling;
}

export function renameNode(node: MapNode, text: string): void {
  node.text = text;
}

export function setNodeDone(node: MapNode, done: boolean): void {
  if (isTodo(node)) {
    node.done = done;
    if (done) delete node.next;
    return;
  }
  walk(node, (current) => {
    if (isTodo(current)) {
      current.done = done;
      if (done) delete current.next;
    }
  });
}

export function toggleDone(node: MapNode): void {
  setNodeDone(node, !isDone(node));
}

export function toggleCollapsed(node: MapNode): void {
  if (isGroup(node)) node.collapsed = !node.collapsed;
}

export function deleteNode(root: MapNode, nodeId: string): MapNode | null {
  if (root.id === nodeId) return root;
  const parent = findParent(root, nodeId);
  if (!parent) return root;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  if (index < 0) return root;
  parent.children.splice(index, 1);
  normalizeAfterStructureChange(parent);
  const next =
    parent.children[index] ?? parent.children[index - 1] ?? parent;
  return next;
}

export type DropPlace = "child" | "before" | "after";

export function moveNode(
  root: MapNode,
  nodeId: string,
  targetId: string,
  place: DropPlace,
): boolean {
  if (nodeId === root.id || nodeId === targetId) return false;
  if (isDescendant(root, nodeId, targetId)) return false;
  const node = findNode(root, nodeId);
  const target = findNode(root, targetId);
  const oldParent = findParent(root, nodeId);
  if (!node || !target || !oldParent) return false;

  const oldIndex = oldParent.children.findIndex((child) => child.id === nodeId);
  if (oldIndex < 0) return false;
  oldParent.children.splice(oldIndex, 1);
  normalizeAfterStructureChange(oldParent);

  if (place === "child") {
    target.children.push(node);
    target.done = false;
    target.collapsed = false;
    if (target.id === root.id) keepRootSide(node);
    else delete node.side;
    return true;
  }

  const newParent = target.id === root.id ? null : findParent(root, targetId);
  if (!newParent) {
    oldParent.children.splice(oldIndex, 0, node);
    return false;
  }
  let insertAt = newParent.children.findIndex((child) => child.id === targetId);
  if (insertAt < 0) {
    oldParent.children.splice(Math.min(oldIndex, oldParent.children.length), 0, node);
    return false;
  }
  if (place === "after") insertAt += 1;
  newParent.children.splice(insertAt, 0, node);
  newParent.done = false;
  if (newParent.id === root.id) {
    if (target.side === "left" || target.side === "right") node.side = target.side;
    else keepRootSide(node);
  } else {
    delete node.side;
  }
  return true;
}

function keepRootSide(node: MapNode): void {
  if (node.side !== "left" && node.side !== "right") delete node.side;
}

export function reorderSibling(root: MapNode, nodeId: string, delta: -1 | 1): boolean {
  const parent = findParent(root, nodeId);
  if (!parent) return false;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= parent.children.length) return false;
  const current = parent.children[index];
  const swap = parent.children[next];
  if (!current || !swap) return false;
  parent.children[index] = swap;
  parent.children[next] = current;
  return true;
}

export function indentNode(root: MapNode, nodeId: string): boolean {
  const parent = findParent(root, nodeId);
  if (!parent) return false;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  if (index <= 0) return false;
  const node = parent.children[index];
  const previous = parent.children[index - 1];
  if (!node || !previous) return false;
  parent.children.splice(index, 1);
  previous.children.push(node);
  previous.done = false;
  previous.collapsed = false;
  delete node.side;
  normalizeAfterStructureChange(parent);
  return true;
}

export function outdentNode(root: MapNode, nodeId: string): boolean {
  const parent = findParent(root, nodeId);
  if (!parent || parent.id === root.id) return false;
  const grand = findParent(root, parent.id);
  if (!grand) return false;
  const index = parent.children.findIndex((child) => child.id === nodeId);
  const parentIndex = grand.children.findIndex((child) => child.id === parent.id);
  if (index < 0 || parentIndex < 0) return false;
  const node = parent.children[index];
  if (!node) return false;
  parent.children.splice(index, 1);
  grand.children.splice(parentIndex + 1, 0, node);
  normalizeAfterStructureChange(parent);
  grand.done = false;
  if (grand.id === root.id) {
    if (parent.side === "left" || parent.side === "right") node.side = parent.side;
    else delete node.side;
  } else {
    delete node.side;
  }
  return true;
}

export function setRootSide(root: MapNode, nodeId: string, side: "left" | "right"): boolean {
  const node = root.children.find((child) => child.id === nodeId);
  if (!node || node.side === side) return false;
  node.side = side;
  return true;
}

export function visibleChildren(
  node: MapNode,
  hideDone: boolean,
  expanded?: ReadonlySet<string>,
): MapNode[] {
  if (node.collapsed && !expanded?.has(node.id)) return [];
  if (!hideDone) return node.children;
  return node.children.filter((child) => !isDone(child));
}

export function createEmptyMap(title = "New map", theme: ThemeId = "light"): MindMap {
  const createdAt = new Date().toISOString();
  const root = createNode(title);
  return {
    id: newId(),
    title,
    theme,
    hideDone: false,
    root,
    createdAt,
    updatedAt: createdAt,
  };
}

export function searchNodes(root: MapNode, query: string): MapNode[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: MapNode[] = [];
  walk(root, (node) => {
    if (node.text.toLowerCase().includes(needle)) hits.push(node);
  });
  return hits;
}

export function flattenVisible(
  root: MapNode,
  hideDone: boolean,
  expanded?: ReadonlySet<string>,
): MapNode[] {
  const list: MapNode[] = [];
  const visit = (node: MapNode) => {
    list.push(node);
    for (const child of visibleChildren(node, hideDone, expanded)) visit(child);
  };
  visit(root);
  return list;
}
