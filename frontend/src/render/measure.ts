import { dueBadge, nodeChrome } from "../model/due";
import { isTodo, progressLabel } from "../model/tree";
import type { MapNode } from "../model/types";
import type { Size } from "../layout/layout";
import type { ThemeDefinition } from "../themes/themes";

const MAX_TEXT = 220;
const MIN_WIDTH = 72;
const cache = new Map<string, Size>();

let canvas: HTMLCanvasElement | null = null;

function context(): CanvasRenderingContext2D {
  if (!canvas) canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  return ctx;
}

export function measureNode(node: MapNode, theme: ThemeDefinition): Size {
  const progress = progressLabel(node);
  const key = `${theme.id}|${node.text}|${node.children.length}|${progress ?? ""}|${nodeChrome(node)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const ctx = context();
  const fontSize = theme.mono ? 13 : 14;
  ctx.font = `${theme.mono ? 500 : 550} ${fontSize}px ${theme.fontFamily}`;
  const text = node.text || " ";
  const metrics = ctx.measureText(text);
  const groupChrome = node.children.length > 0 ? 28 : 0;
  const todoChrome = isTodo(node) ? 28 : 0;
  const progressChrome = progress ? ctx.measureText(progress).width + 16 : 0;
  const badge = dueBadge(node);
  ctx.font = `650 11px ${theme.fontFamily}`;
  const badgeChrome = badge ? ctx.measureText(badge).width + 10 : 0;
  const markChrome = (node.priority ? 14 : 0) + (node.note ? 12 : 0);
  const extra = groupChrome + todoChrome + progressChrome + badgeChrome + markChrome + 20;
  const width = Math.min(MAX_TEXT + extra, Math.max(MIN_WIDTH, Math.ceil(metrics.width) + extra));
  const height = theme.mono ? 28 : 32;
  const size = { width, height };
  if (cache.size > 4000) cache.clear();
  cache.set(key, size);
  return size;
}

export function estimateMeasure(node: MapNode): Size {
  const extra = (isTodo(node) ? 44 : 28) + (dueBadge(node) ? 52 : 0) + (node.priority ? 12 : 0) + (node.note ? 10 : 0);
  const width = Math.min(320, Math.max(72, node.text.length * 8 + extra));
  return { width, height: 32 };
}
