import { addDays, localDate, setDue } from "./due";
import { findNode, isTodo, leafStats, walk } from "./tree";
import type { MapNode, MindMap } from "./types";

export const STALE_DAYS = 14;
export const REVIEW_REMINDER_DAYS = 7;

export interface ReviewTask {
  id: string;
  text: string;
}

export interface ReviewBranch {
  mapId: string;
  mapTitle: string;
  nodeId: string;
  text: string;
  path: string;
  done: number;
  total: number;
  stale: boolean;
  canDelete: boolean;
  tasks: ReviewTask[];
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function applyTouchedAt(node: MapNode, raw: unknown): void {
  if (typeof raw === "string" && INSTANT.test(raw) && !Number.isNaN(Date.parse(raw))) node.touchedAt = raw;
  else delete node.touchedAt;
}

export function stampChangedNodes(before: MapNode, after: MapNode, at: string): void {
  const previous = new Map<string, MapNode>();
  walk(before, (node) => previous.set(node.id, node));
  const seen = new Set<string>();
  const visit = (node: MapNode, parent: MapNode | null) => {
    seen.add(node.id);
    const old = previous.get(node.id);
    if (!old || contentKey(old) !== contentKey(node)) node.touchedAt = at;
    for (const child of node.children) visit(child, node);
    if (parent && childIds(old) !== childIds(node)) parent.touchedAt = at;
  };
  visit(after, null);
  for (const [id, node] of previous) {
    if (seen.has(id)) continue;
    const parent = findParentByChild(after, id);
    if (parent) parent.touchedAt = at;
    void node;
  }
}

export function collectReviewBranches(maps: MindMap[], now = new Date()): ReviewBranch[] {
  const branches: ReviewBranch[] = [];
  for (const map of maps) {
    visitBranch(map, map.root, [map.title], branches, now, true);
  }
  return branches;
}

export function branchIsStale(map: MindMap, node: MapNode, now = new Date()): boolean {
  return now.getTime() - latestActivity(map, node, now) >= STALE_DAYS * 24 * 60 * 60 * 1000;
}

export function reviewReminderDue(lastReviewAt: string | null, maps: MindMap[], now = new Date()): boolean {
  if (collectReviewBranches(maps, now).length === 0) return false;
  const anchor = lastReviewAt ?? oldestMapTime(maps);
  if (!anchor) return false;
  const at = Date.parse(anchor);
  if (Number.isNaN(at)) return false;
  return now.getTime() - at > REVIEW_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}

export function laterReview(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left) >= Date.parse(right) ? left : right;
}

export function postponeBranch(root: MapNode, nodeId: string, due: string): boolean {
  const branch = findNode(root, nodeId);
  if (!branch || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return false;
  let changed = false;
  for (const task of directOpenTasks(branch)) {
    setDue(task, due, task.dueTime ?? null);
    changed = true;
  }
  return changed;
}

export function defaultPostponeDate(today = localDate()): string {
  return addDays(today, 7);
}

function visitBranch(
  map: MindMap,
  node: MapNode,
  parents: string[],
  branches: ReviewBranch[],
  now: Date,
  root: boolean,
): void {
  const tasks = directOpenTasks(node).map((task) => ({ id: task.id, text: task.text }));
  const stats = leafStats(node);
  const nestedOpen = !root && hasOpenDescendant(node) && node.children.some((child) => child.children.length > 0);
  if (tasks.length > 0 || nestedOpen) {
    branches.push({
      mapId: map.id,
      mapTitle: map.title,
      nodeId: node.id,
      text: node.text,
      path: parents.join(" › "),
      done: stats.done,
      total: stats.total,
      stale: branchIsStale(map, node, now),
      canDelete: !root,
      tasks,
    });
  }
  for (const child of node.children) {
    if (child.children.length === 0) continue;
    visitBranch(map, child, [...parents, child.text || "(empty)"], branches, now, false);
  }
}

function directOpenTasks(node: MapNode): MapNode[] {
  return node.children.filter((child) => isTodo(child) && !child.done);
}

function hasOpenDescendant(node: MapNode): boolean {
  const stats = leafStats(node);
  return stats.total > stats.done;
}

function latestActivity(map: MindMap, node: MapNode, now: Date): number {
  const fallback = legacyActivity(map, now);
  let latest = fallback;
  walk(node, (item) => {
    const stamped = item.touchedAt ? Date.parse(item.touchedAt) : Number.NaN;
    const at = Number.isNaN(stamped) ? fallback : stamped;
    latest = Math.max(latest, at);
  });
  return latest;
}

function legacyActivity(map: MindMap, now: Date): number {
  const updated = Date.parse(map.updatedAt);
  if (!Number.isNaN(updated)) return updated;
  const created = Date.parse(map.createdAt);
  if (!Number.isNaN(created)) return created;
  return now.getTime();
}

function oldestMapTime(maps: MindMap[]): string | null {
  let oldest: string | null = null;
  for (const map of maps) {
    if (!oldest || map.createdAt < oldest) oldest = map.createdAt;
  }
  return oldest;
}

function contentKey(node: MapNode): string {
  return JSON.stringify({
    text: node.text,
    done: node.done,
    due: node.due ?? "",
    dueTime: node.dueTime ?? "",
    priority: node.priority ?? "",
    note: node.note ?? "",
    next: Boolean(node.next),
    side: node.side ?? "",
    children: node.children.map((child) => child.id),
  });
}

function childIds(node: MapNode | undefined): string {
  return node ? node.children.map((child) => child.id).join(",") : "";
}

function findParentByChild(root: MapNode, childId: string): MapNode | null {
  for (const child of root.children) {
    if (child.id === childId) return root;
    const nested = findParentByChild(child, childId);
    if (nested) return nested;
  }
  return null;
}
