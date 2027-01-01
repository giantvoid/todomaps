import { applyNodeMeta } from "../model/due";
import { applyNext } from "../model/next";
import { createNode } from "../model/tree";
import type { MapNode } from "../model/types";

export const MAX_IMPORT_NODES = 5000;
export const MAX_NODE_TEXT = 200;

export function clipText(text: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  return trimmed.length > MAX_NODE_TEXT ? trimmed.slice(0, MAX_NODE_TEXT) : trimmed;
}

export function outlineNode(
  text: string,
  partial: {
    done?: boolean;
    collapsed?: boolean;
    due?: string | undefined;
    dueTime?: string | undefined;
    priority?: string | undefined;
    note?: string | undefined;
    children?: MapNode[];
  } = {},
): MapNode {
  const node = createNode(clipText(text) || " ", {
    done: Boolean(partial.done),
    collapsed: Boolean(partial.collapsed),
    children: partial.children ?? [],
  });
  applyNodeMeta(node, partial);
  if (node.children.length > 0) node.done = false;
  return node;
}

export function countNodes(node: MapNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countNodes(child), 0);
}

export function assertNodeBudget(root: MapNode): void {
  if (countNodes(root) > MAX_IMPORT_NODES) {
    throw new Error(`Import is limited to ${MAX_IMPORT_NODES} nodes`);
  }
}

export function metaLines(node: MapNode, indent: string): string[] {
  const lines: string[] = [];
  if (node.due) lines.push(`${indent}due: ${node.due}${node.dueTime ? ` ${node.dueTime}` : ""}`);
  if (node.priority) lines.push(`${indent}priority: ${node.priority}`);
  if (node.note) lines.push(`${indent}note: ${node.note.replace(/\s+/g, " ").trim()}`);
  if (node.next) lines.push(`${indent}next: true`);
  return lines;
}

export function applyMetaLine(node: MapNode, line: string): boolean {
  const due = line.match(/^due:\s*(\d{4}-\d{2}-\d{2})(?:\s+([0-2]\d:[0-5]\d))?$/i);
  if (due?.[1]) {
    applyNodeMeta(node, { due: due[1], dueTime: due[2], priority: node.priority, note: node.note });
    return true;
  }
  const priority = line.match(/^priority:\s*(low|medium|high)$/i);
  if (priority?.[1]) {
    applyNodeMeta(node, { due: node.due, dueTime: node.dueTime, priority: priority[1].toLowerCase(), note: node.note });
    return true;
  }
  const note = line.match(/^note:\s*(.+)$/i);
  if (note?.[1]) {
    applyNodeMeta(node, { due: node.due, dueTime: node.dueTime, priority: node.priority, note: note[1] });
    return true;
  }
  if (/^next:\s*true$/i.test(line)) {
    applyNext(node, true);
    return true;
  }
  return false;
}

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
