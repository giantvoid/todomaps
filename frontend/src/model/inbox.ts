import { cloneNode, createNode } from "./tree";
import { newId, nowIso } from "./ids";
import { setDue } from "./due";
import type { MapNode, MindMap } from "./types";

export interface InboxBranch {
  mapId: string;
  mapTitle: string;
  nodeId: string;
  path: string;
  text: string;
}

const STOP = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into",
  "der", "die", "das", "und", "oder", "ein", "eine", "einen", "einem", "einer",
  "mit", "von", "zu", "im", "in", "am", "auf", "den", "dem", "des",
]);

export function isInbox(map: MindMap): boolean {
  return map.root.inbox === true;
}

export function workMaps(maps: MindMap[]): MindMap[] {
  return maps.filter((map) => !isInbox(map));
}

export function mergeInboxMaps(maps: MindMap[]): { maps: MindMap[]; removed: MindMap[] } {
  const inboxes = maps.filter(isInbox);
  if (inboxes.length < 2) return { maps, removed: [] };
  const ranked = inboxes.slice().sort((left, right) => {
    const byTasks = openInboxTasks(right).length - openInboxTasks(left).length;
    if (byTasks !== 0) return byTasks;
    return left.createdAt.localeCompare(right.createdAt);
  });
  const primary = ranked[0]!;
  const seen = new Set(primary.root.children.map((child) => child.id));
  for (const extra of ranked.slice(1)) {
    for (const child of extra.root.children) {
      if (seen.has(child.id)) continue;
      primary.root.children.push(cloneNode(child));
      seen.add(child.id);
    }
  }
  primary.root.done = false;
  primary.updatedAt = nowIso();
  const removed = ranked.slice(1);
  const removedIds = new Set(removed.map((map) => map.id));
  return { maps: maps.filter((map) => !removedIds.has(map.id)), removed };
}

export function createInboxMap(): MindMap {
  const createdAt = nowIso();
  const root = createNode("Inbox", { id: "root", inbox: true });
  return {
    id: newId(),
    title: "Inbox",
    theme: "light",
    hideDone: false,
    root,
    createdAt,
    updatedAt: createdAt,
  };
}

export function captureTask(inbox: MindMap, text: string, due?: string | null): MapNode | null {
  if (!isInbox(inbox)) return null;
  const trimmed = text.trim().slice(0, 200);
  if (!trimmed) return null;
  const task = createNode(trimmed);
  if (due) setDue(task, due, null);
  task.touchedAt = nowIso();
  inbox.root.children.push(task);
  inbox.root.done = false;
  inbox.updatedAt = nowIso();
  return task;
}

export function openInboxTasks(inbox: MindMap): MapNode[] {
  if (!isInbox(inbox)) return [];
  return inbox.root.children.filter((child) => child.children.length === 0 && !child.done);
}

export function listInboxBranches(maps: MindMap[]): InboxBranch[] {
  const branches: InboxBranch[] = [];
  for (const map of workMaps(maps)) {
    visitBranches(map, map.root, [map.title], branches);
  }
  return branches;
}

export function suggestBranch(text: string, branches: InboxBranch[], maps: MindMap[]): InboxBranch | null {
  const tokens = tokenize(text);
  if (tokens.length === 0) return null;
  let best: InboxBranch | null = null;
  let bestScore = 0;
  let tied = false;
  for (const branch of branches) {
    const score = overlap(tokens, branchTokens(branch, maps));
    if (score > bestScore) {
      best = branch;
      bestScore = score;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    }
  }
  return bestScore > 0 && !tied ? best : null;
}

export function assignInboxTask(
  inbox: MindMap,
  nodeId: string,
  target: MindMap,
  branchId: string,
): MapNode | null {
  if (!isInbox(inbox) || isInbox(target)) return null;
  const index = inbox.root.children.findIndex((child) => child.id === nodeId);
  if (index < 0) return null;
  const branch = findBranch(target.root, branchId);
  if (!branch) return null;
  const [task] = inbox.root.children.splice(index, 1);
  if (!task) return null;
  branch.children.push(task);
  branch.done = false;
  branch.collapsed = false;
  task.touchedAt = nowIso();
  branch.touchedAt = task.touchedAt;
  inbox.updatedAt = task.touchedAt;
  target.updatedAt = task.touchedAt;
  return task;
}

function visitBranches(map: MindMap, node: MapNode, parents: string[], branches: InboxBranch[]): void {
  if (node.children.length > 0 || node.id === map.root.id) {
    branches.push({
      mapId: map.id,
      mapTitle: map.title,
      nodeId: node.id,
      path: parents.join(" › "),
      text: node.text,
    });
  }
  for (const child of node.children) {
    if (child.children.length === 0) continue;
    visitBranches(map, child, [...parents, child.text || "(empty)"], branches);
  }
}

function findBranch(root: MapNode, id: string): MapNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findBranch(child, id);
    if (found) return found;
  }
  return null;
}

function branchTokens(branch: InboxBranch, maps: MindMap[]): Set<string> {
  const map = maps.find((item) => item.id === branch.mapId);
  const node = map ? findBranch(map.root, branch.nodeId) : null;
  const parts = [branch.text];
  if (node) {
    for (const child of node.children) {
      if (child.children.length === 0) parts.push(child.text);
    }
  }
  return new Set(tokenize(parts.join(" ")));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 3 && !STOP.has(token));
}

function overlap(tokens: string[], haystack: Set<string>): number {
  let score = 0;
  for (const token of tokens) {
    if (haystack.has(token)) score += 1;
  }
  return score;
}
