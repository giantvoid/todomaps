import { createNode, isDone, isTodo, progressLabel } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import { createEmptyMap } from "../model/tree";

function indent(level: number): string {
  return "  ".repeat(level);
}

function lineFor(node: MapNode): string {
  const mark = isDone(node) ? "x" : " ";
  const progress = progressLabel(node);
  const suffix = progress ? ` (${progress})` : "";
  return `- [${mark}] ${node.text}${suffix}`;
}

export function mapToMarkdown(map: MindMap): string {
  const lines = [`# ${map.title}`, ""];
  const write = (node: MapNode, level: number) => {
    for (const child of node.children) {
      lines.push(`${indent(level)}${lineFor(child)}`);
      write(child, level + 1);
    }
  };
  if (map.root.children.length === 0) {
    lines.push(lineFor(map.root));
  } else {
    write(map.root, 0);
  }
  lines.push("");
  return lines.join("\n");
}

const ITEM = /^(\s*)-\s+\[([ xX])\]\s+(.*)$/;
const HEADING = /^#\s+(.*)$/;

function stripProgress(text: string): string {
  return text.replace(/\s+\(\d+\/\d+\)\s*$/, "").trimEnd();
}

export function markdownToMap(markdown: string, fallbackTitle = "Imported map"): MindMap {
  const map = createEmptyMap(fallbackTitle);
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let title = fallbackTitle;
  const stack: Array<{ level: number; node: MapNode }> = [{ level: -1, node: map.root }];

  for (const raw of lines) {
    const heading = raw.match(HEADING);
    if (heading?.[1] && stack.length === 1 && map.root.children.length === 0) {
      title = heading[1].trim() || fallbackTitle;
      continue;
    }
    const item = raw.match(ITEM);
    if (!item) continue;
    const spaces = item[1]?.replace(/\t/g, "  ").length ?? 0;
    const level = Math.floor(spaces / 2);
    const done = (item[2] ?? " ").toLowerCase() === "x";
    const text = stripProgress(item[3] ?? "");
    const node = createNode(text, { done });
    while (stack.length > 1 && (stack[stack.length - 1]?.level ?? -1) >= level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]?.node ?? map.root;
    parent.children.push(node);
    parent.done = false;
    stack.push({ level, node });
  }

  if (map.root.children.length === 1 && isTodo(map.root.children[0]!) && title === fallbackTitle) {
    // keep
  }

  map.title = title;
  map.root.text = title;
  return map;
}
