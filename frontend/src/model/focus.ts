import { addDays, localDate } from "./due";
import type { MapNode, MindMap } from "./types";

export type FocusMode = "all" | "today" | "week" | "next";

export interface FocusView {
  mode: FocusMode;
  open: number;
  todayCount: number;
  weekCount: number;
  nextCount: number;
  matches: Set<string>;
  path: Set<string>;
  expand: Set<string>;
}

const MODES = new Set<FocusMode>(["all", "today", "week", "next"]);

export function isFocusMode(value: string | null): value is FocusMode {
  return value !== null && MODES.has(value as FocusMode);
}

export function focusStorageKey(mapId: string): string {
  return `todomaps.focus.${mapId}`;
}

export function readFocusMode(mapId: string): FocusMode {
  try {
    const stored = localStorage.getItem(focusStorageKey(mapId));
    return isFocusMode(stored) ? stored : "all";
  } catch {
    return "all";
  }
}

export function writeFocusMode(mapId: string, mode: FocusMode): void {
  try {
    localStorage.setItem(focusStorageKey(mapId), mode);
  } catch {
    // Private mode can refuse storage. The current view still works.
  }
}

export function focusHint(mode: FocusMode, lang: "de" | "en"): string {
  if (mode === "today") return lang === "de" ? "Heute ist nichts fällig 🎉" : "Nothing due today 🎉";
  if (mode === "week") return lang === "de" ? "Diese Woche ist nichts fällig 🎉" : "Nothing due this week 🎉";
  if (mode === "next") return lang === "de" ? "Kein nächster Schritt 🎉" : "No next action 🎉";
  return "";
}

function isOpenTask(node: MapNode): boolean {
  return node.children.length === 0 && !node.done;
}

function matchesMode(node: MapNode, mode: FocusMode, today: string, weekEnd: string): boolean {
  if (mode === "all" || !isOpenTask(node)) return false;
  if (mode === "next") return node.next === true;
  if (!node.due) return false;
  if (mode === "today") return node.due <= today;
  return node.due <= weekEnd;
}

export function buildFocus(
  map: MindMap,
  mode: FocusMode,
  today = localDate(),
  heldCollapsed: ReadonlySet<string> = new Set(),
): FocusView {
  const weekEnd = addDays(today, 6);
  const matches = new Set<string>();
  const path = new Set<string>();
  const expand = new Set<string>();
  let open = 0;
  let todayCount = 0;
  let weekCount = 0;
  let nextCount = 0;

  const visit = (node: MapNode): boolean => {
    if (isOpenTask(node)) open += 1;
    if (matchesMode(node, "today", today, weekEnd)) todayCount += 1;
    if (matchesMode(node, "week", today, weekEnd)) weekCount += 1;
    if (matchesMode(node, "next", today, weekEnd)) nextCount += 1;
    const hit = matchesMode(node, mode, today, weekEnd);
    if (hit) matches.add(node.id);
    let descendantHit = hit;
    for (const child of node.children) {
      if (visit(child)) descendantHit = true;
    }
    if (mode !== "all" && descendantHit && node.children.length > 0) {
      path.add(node.id);
      if (node.collapsed && !heldCollapsed.has(node.id)) expand.add(node.id);
    }
    return descendantHit;
  };

  visit(map.root);
  return { mode, open, todayCount, weekCount, nextCount, matches, path, expand };
}
