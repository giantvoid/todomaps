import { createEmptyMap } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import { assertNodeBudget, outlineNode, stripTags } from "./outline";
import { readZipText } from "./zip";

interface XmindTopic {
  title?: unknown;
  notes?: { plain?: { content?: unknown }; realHTML?: { content?: unknown } };
  markers?: Array<{ markerId?: unknown }>;
  branch?: unknown;
  children?: { attached?: unknown };
}

function topicNote(topic: XmindTopic): string | undefined {
  const plain = topic.notes?.plain?.content;
  if (typeof plain === "string" && plain.trim()) return plain;
  const html = topic.notes?.realHTML?.content;
  if (typeof html === "string" && html.trim()) return stripTags(html);
  return undefined;
}

function topicDone(topic: XmindTopic): boolean {
  return (topic.markers ?? []).some((marker) => marker.markerId === "task-done");
}

function readTopic(topic: XmindTopic): MapNode {
  const attached = Array.isArray(topic.children?.attached) ? topic.children.attached : [];
  const children = attached
    .filter((child): child is XmindTopic => Boolean(child) && typeof child === "object")
    .map(readTopic);
  return outlineNode(typeof topic.title === "string" ? topic.title : "", {
    done: topicDone(topic),
    collapsed: topic.branch === "folded",
    note: topicNote(topic),
    children,
  });
}

function firstSheet(parsed: unknown): XmindTopic {
  const sheets = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? [parsed] : [];
  for (const sheet of sheets) {
    if (!sheet || typeof sheet !== "object") continue;
    const root = (sheet as { rootTopic?: unknown }).rootTopic;
    if (root && typeof root === "object") return root as XmindTopic;
  }
  throw new Error("XMind file has no root topic");
}

export function xmindJsonToMap(json: string, fallbackTitle = "Imported map"): MindMap {
  const root = readTopic(firstSheet(JSON.parse(json) as unknown));
  const title = root.text.trim() || fallbackTitle;
  const map = createEmptyMap(title);
  map.root = root;
  map.root.text = root.text || title;
  assertNodeBudget(map.root);
  return map;
}

export async function xmindToMap(buffer: ArrayBuffer, fallbackTitle = "Imported map"): Promise<MindMap> {
  const json = await readZipText(buffer, "content.json");
  return xmindJsonToMap(json, fallbackTitle);
}
