import type { MapNode, MindMap, Priority } from "./types";

export const NOTE_LIMIT = 2000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PRIORITIES = new Set(["low", "medium", "high"]);

export type DueStatus = "overdue" | "today" | "soon";
export type DueRange = "today" | "week";

export interface DueHit {
  mapId: string;
  mapTitle: string;
  nodeId: string;
  text: string;
  path: string;
  due: string;
  dueTime?: string;
  priority?: Exclude<Priority, "none">;
  status: DueStatus | "later";
}

let cachedTimeZone: string | null = null;
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

export function userTimeZone(): string {
  if (cachedTimeZone) return cachedTimeZone;
  try {
    cachedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";
  } catch {
    cachedTimeZone = "Europe/Berlin";
  }
  return cachedTimeZone;
}

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = dateFormatters.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  dateFormatters.set(timeZone, formatter);
  return formatter;
}

export function localDate(now = new Date(), timeZone = userTimeZone()): string {
  const parts = dateFormatter(timeZone).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  const yyyy = String(date.getUTCFullYear()).padStart(4, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function weekEnd(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
  const toSunday = weekday === 0 ? 0 : 7 - weekday;
  return addDays(isoDate, toSunday);
}

export function parseDue(value: unknown): string | undefined {
  if (typeof value !== "string" || !DATE.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
  if (date.getFullYear() !== year || date.getMonth() !== (month ?? 1) - 1 || date.getDate() !== day) {
    return undefined;
  }
  return value;
}

export function parseDueTime(value: unknown): string | undefined {
  return typeof value === "string" && TIME.test(value) ? value : undefined;
}

export function parsePriority(value: unknown): Exclude<Priority, "none"> | undefined {
  return typeof value === "string" && PRIORITIES.has(value) ? (value as Exclude<Priority, "none">) : undefined;
}

export function parseNote(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const note = value.trim();
  if (!note) return undefined;
  return note.slice(0, NOTE_LIMIT);
}

export function applyNodeMeta(
  node: MapNode,
  raw: { due?: unknown; dueTime?: unknown; priority?: unknown; note?: unknown },
): void {
  const due = parseDue(raw.due);
  const dueTime = due ? parseDueTime(raw.dueTime) : undefined;
  const priority = parsePriority(raw.priority);
  const note = parseNote(raw.note);
  if (due) node.due = due;
  else delete node.due;
  if (dueTime) node.dueTime = dueTime;
  else delete node.dueTime;
  if (priority) node.priority = priority;
  else delete node.priority;
  if (note) node.note = note;
  else delete node.note;
}

export function setDue(node: MapNode, due: string | null, dueTime?: string | null): void {
  applyNodeMeta(node, {
    due: due ?? "",
    dueTime: due ? (dueTime ?? node.dueTime ?? "") : "",
    priority: node.priority,
    note: node.note,
  });
}

export function setPriority(node: MapNode, priority: Priority): void {
  applyNodeMeta(node, { due: node.due, dueTime: node.dueTime, priority, note: node.note });
}

export function setNote(node: MapNode, note: string): void {
  applyNodeMeta(node, { due: node.due, dueTime: node.dueTime, priority: node.priority, note });
}

function nodeDone(node: MapNode): boolean {
  if (node.children.length === 0) return node.done;
  return node.children.every(nodeDone);
}

export function dueStatus(node: MapNode, today = localDate()): DueStatus | null {
  if (!node.due || nodeDone(node)) return null;
  if (node.due < today) return "overdue";
  if (node.due === today) return "today";
  if (node.due <= addDays(today, 3)) return "soon";
  return null;
}

export function dueBadge(node: MapNode, today = localDate(), lang: "de" | "en" = "en"): string | null {
  const status = dueStatus(node, today);
  if (!status) return null;
  const labels = lang === "de"
    ? { overdue: "Überfällig", today: "Heute", soon: "Bald" }
    : { overdue: "Overdue", today: "Today", soon: "Soon" };
  if (status === "today" && node.dueTime) return `${labels.today} ${node.dueTime}`;
  return labels[status];
}

export function inDueRange(node: MapNode, range: DueRange, today = localDate()): boolean {
  if (!node.due || nodeDone(node)) return false;
  if (node.due < today) return true;
  if (range === "today") return node.due === today;
  return node.due <= weekEnd(today);
}

export function collectDueTasks(maps: MindMap[], range: DueRange, today = localDate()): DueHit[] {
  const hits: DueHit[] = [];
  for (const map of maps) {
    const visit = (node: MapNode, parents: string[]) => {
      const path = [...parents, node.text || "(empty)"];
      if (node.due && inDueRange(node, range, today)) {
        const status = dueStatus(node, today) ?? "later";
        hits.push({
          mapId: map.id,
          mapTitle: map.title,
          nodeId: node.id,
          text: node.text,
          path: path.join(" / "),
          due: node.due,
          ...(node.dueTime ? { dueTime: node.dueTime } : {}),
          ...(node.priority ? { priority: node.priority } : {}),
          status,
        });
      }
      for (const child of node.children) visit(child, path);
    };
    visit(map.root, []);
  }
  hits.sort((left, right) => {
    const due = left.due.localeCompare(right.due);
    if (due !== 0) return due;
    return (left.dueTime ?? "").localeCompare(right.dueTime ?? "");
  });
  return hits;
}

export function revealNode(root: MapNode, id: string): boolean {
  if (root.id === id) return true;
  for (const child of root.children) {
    if (revealNode(child, id)) {
      root.collapsed = false;
      return true;
    }
  }
  return false;
}

export function normalizeTree(node: MapNode): void {
  applyNodeMeta(node, node);
  if (node.side === "left" || node.side === "right") node.side = node.side;
  else delete node.side;
  if (typeof node.touchedAt === "string" && !Number.isNaN(Date.parse(node.touchedAt))) {
    node.touchedAt = node.touchedAt;
  } else {
    delete node.touchedAt;
  }
  if (node.inbox === true) node.inbox = true;
  else delete node.inbox;
  for (const child of node.children) {
    delete child.inbox;
    normalizeTree(child);
  }
}

export function nodeChrome(node: MapNode, today = localDate(), lang: "de" | "en" = "en"): string {
  const badge = dueBadge(node, today, lang) ?? "";
  const priority = node.priority ? node.priority[0]!.toUpperCase() : "";
  const note = node.note ? "note" : "";
  return `${badge}|${priority}|${note}`;
}

