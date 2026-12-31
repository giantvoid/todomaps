import { createEmptyMap } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import { assertNodeBudget, outlineNode, stripTags } from "./outline";

function noteOf(element: Element): string | undefined {
  for (const child of element.children) {
    if (child.tagName.toLowerCase() === "richcontent" && (child.getAttribute("TYPE") || "").toUpperCase() === "NOTE") {
      const text = stripTags(child.textContent || "");
      if (text) return text;
    }
  }
  return undefined;
}

function doneOf(element: Element): boolean {
  for (const child of element.children) {
    if (child.tagName.toLowerCase() !== "icon") continue;
    const icon = (child.getAttribute("BUILTIN") || "").toLowerCase();
    if (icon === "button_ok" || icon === "checked" || icon === "button_cancel") return icon !== "button_cancel";
  }
  return false;
}

function readNode(element: Element): MapNode {
  const children = [...element.children]
    .filter((child) => child.tagName.toLowerCase() === "node")
    .map(readNode);
  return outlineNode(element.getAttribute("TEXT") || element.getAttribute("text") || "", {
    done: doneOf(element),
    collapsed: (element.getAttribute("FOLDED") || element.getAttribute("folded")) === "true",
    note: noteOf(element),
    children,
  });
}

export function freemindToMap(xml: string, fallbackTitle = "Imported map"): MindMap {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("Invalid FreeMind file");
  const rootElement = document.querySelector("map > node") ?? document.querySelector("node");
  if (!rootElement) throw new Error("FreeMind file has no root node");
  const root = readNode(rootElement);
  const title = root.text.trim() || fallbackTitle;
  const map = createEmptyMap(title);
  map.root = root;
  map.root.text = root.text || title;
  assertNodeBudget(map.root);
  return map;
}
