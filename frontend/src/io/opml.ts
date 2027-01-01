import { applyNext } from "../model/next";
import { createEmptyMap } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import { assertNodeBudget, outlineNode, xmlEscape } from "./outline";

function attr(name: string, value: string | undefined): string {
  return value ? ` ${name}="${xmlEscape(value)}"` : "";
}

function writeOutline(node: MapNode, indent: string): string[] {
  const open =
    `${indent}<outline text="${xmlEscape(node.text)}"` +
    attr("done", node.done ? "true" : undefined) +
    attr("collapsed", node.collapsed ? "true" : undefined) +
    attr("due", node.due) +
    attr("dueTime", node.dueTime) +
    attr("priority", node.priority) +
    attr("note", node.note) +
    attr("next", node.next ? "true" : undefined) +
    (node.children.length === 0 ? " />" : ">");
  if (node.children.length === 0) return [open];
  const lines = [open];
  for (const child of node.children) lines.push(...writeOutline(child, `${indent}  `));
  lines.push(`${indent}</outline>`);
  return lines;
}

export function mapToOpml(map: MindMap): string {
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<opml version="2.0">`,
    `  <head>`,
    `    <title>${xmlEscape(map.title)}</title>`,
    `  </head>`,
    `  <body>`,
  ];
  if (map.root.children.length === 0) {
    lines.push(...writeOutline(map.root, "    "));
  } else {
    for (const child of map.root.children) lines.push(...writeOutline(child, "    "));
  }
  lines.push(`  </body>`, `</opml>`, ``);
  return lines.join("\n");
}

function readOutline(element: Element): MapNode {
  const children = [...element.children]
    .filter((child) => child.tagName.toLowerCase() === "outline")
    .map(readOutline);
  const node = outlineNode(element.getAttribute("text") || element.getAttribute("title") || "", {
    done: element.getAttribute("done") === "true" || element.getAttribute("checked") === "true",
    collapsed: element.getAttribute("collapsed") === "true",
    due: element.getAttribute("due") ?? undefined,
    dueTime: element.getAttribute("dueTime") ?? element.getAttribute("due-time") ?? undefined,
    priority: element.getAttribute("priority") ?? undefined,
    note: element.getAttribute("note") ?? element.getAttribute("_note") ?? undefined,
    children,
  });
  applyNext(node, element.getAttribute("next") === "true");
  return node;
}

export function opmlToMap(xml: string, fallbackTitle = "Imported map"): MindMap {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("Invalid OPML");
  const title =
    document.querySelector("head > title")?.textContent?.trim() ||
    document.querySelector("title")?.textContent?.trim() ||
    fallbackTitle;
  const body = document.querySelector("body");
  if (!body) throw new Error("OPML has no outline");
  const outlines = [...body.children].filter((child) => child.tagName.toLowerCase() === "outline");
  const map = createEmptyMap(title);
  map.root.text = title;
  if (outlines.length === 1 && (outlines[0]?.getAttribute("text") || "") === title) {
    const root = readOutline(outlines[0]!);
    map.root = root;
    map.root.text = root.text || title;
  } else {
    map.root.children = outlines.map(readOutline);
  }
  assertNodeBudget(map.root);
  return map;
}
