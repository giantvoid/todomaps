import { applyNodeMeta } from "../model/due";
import { applyNext } from "../model/next";
import { cloneMap, createNode } from "../model/tree";
import { isThemeId, type MapNode, type MindMap, type ThemeId } from "../model/types";
import { newId, nowIso } from "../model/ids";

export const JSON_FORMAT = "todomaps";
export const JSON_VERSION = 1;

export interface JsonExport {
  format: typeof JSON_FORMAT;
  version: typeof JSON_VERSION;
  exportedAt: string;
  map: MindMap;
}

function reviveNode(raw: unknown): MapNode {
  if (!raw || typeof raw !== "object") return createNode("");
  const obj = raw as Record<string, unknown>;
  const children = Array.isArray(obj.children) ? obj.children.map(reviveNode) : [];
  const node = createNode(typeof obj.text === "string" ? obj.text : "", {
    id: typeof obj.id === "string" ? obj.id : newId(),
    done: Boolean(obj.done ?? obj.checked),
    collapsed: Boolean(obj.collapsed),
    children,
  });
  applyNodeMeta(node, obj);
  applyNext(node, obj.next);
  if (typeof obj.touchedAt === "string") node.touchedAt = obj.touchedAt;
  if (obj.inbox === true) node.inbox = true;
  if (obj.side === "left" || obj.side === "right") node.side = obj.side;
  return node;
}

export function mapToJson(map: MindMap): string {
  const payload: JsonExport = {
    format: JSON_FORMAT,
    version: JSON_VERSION,
    exportedAt: nowIso(),
    map: cloneMap(map),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function jsonToMap(text: string): MindMap {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid JSON");
  }
  const obj = parsed as Record<string, unknown>;
  const source = (obj.map && typeof obj.map === "object" ? obj.map : obj) as Record<string, unknown>;
  const rootRaw = source.root ?? source;
  const root = reviveNode(rootRaw);
  const title =
    (typeof source.title === "string" && source.title) ||
    root.text ||
    "Imported map";
  const theme: ThemeId = isThemeId(source.theme) ? source.theme : "light";
  const createdAt = typeof source.createdAt === "string" ? source.createdAt : nowIso();
  return {
    id: newId(),
    title,
    theme,
    hideDone: Boolean(source.hideDone),
    root: root.children.length === 0 && typeof (rootRaw as { text?: unknown }).text !== "string"
      ? createNode(title)
      : { ...root, text: root.text || title },
    createdAt,
    updatedAt: nowIso(),
  };
}
