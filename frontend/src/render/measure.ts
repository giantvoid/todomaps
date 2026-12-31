import { dueBadge, nodeChrome } from "../model/due";
import { isTodo, progressLabel } from "../model/tree";
import type { MapNode } from "../model/types";
import type { Size } from "../layout/layout";
import type { ThemeDefinition } from "../themes/themes";

export const MAX_TEXT_WIDTH = 320;
const MIN_WIDTH = 72;
const cache = new Map<string, Size>();

let canvas: HTMLCanvasElement | null = null;

function context(): CanvasRenderingContext2D {
  if (!canvas) canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  return ctx;
}

export function wrapText(text: string, maxWidth: number, widthOf: (value: string) => number): string[] {
  const source = text || " ";
  if (widthOf(source) <= maxWidth) return [source];
  const lines: string[] = [];
  let current = "";

  const pushChunk = (chunk: string) => {
    if (!chunk) return;
    if (widthOf(chunk) <= maxWidth) {
      const next = current ? `${current}${chunk}` : chunk.trimStart();
      if (current && widthOf(`${current}${chunk}`) > maxWidth) {
        lines.push(current.trimEnd());
        current = chunk.trimStart();
      } else {
        current = next;
      }
      return;
    }
    if (current) {
      lines.push(current.trimEnd());
      current = "";
    }
    let piece = "";
    for (const char of chunk) {
      const next = piece + char;
      if (piece && widthOf(next) > maxWidth) {
        lines.push(piece);
        piece = char;
      } else {
        piece = next;
      }
    }
    current = piece;
  };

  for (const part of source.split(/(\s+)/)) pushChunk(part);
  if (current.trim()) lines.push(current.trimEnd());
  return lines.length > 0 ? lines : [" "];
}

function lineHeight(mono: boolean): number {
  return mono ? 16 : 18;
}

function boxHeight(mono: boolean, lines: number): number {
  const base = mono ? 28 : 32;
  const extra = lines > 1 ? 6 : 0;
  return base + Math.max(0, lines - 1) * lineHeight(mono) + extra;
}

function uiLang(): "de" | "en" {
  return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}

export function measureNode(node: MapNode, theme: ThemeDefinition): Size {
  const progress = progressLabel(node);
  const lang = uiLang();
  const key = `${theme.id}|${lang}|${node.text}|${node.children.length}|${progress ?? ""}|${nodeChrome(node, undefined, lang)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const ctx = context();
  const fontSize = theme.mono ? 13 : 14;
  ctx.font = `${theme.mono ? 500 : 550} ${fontSize}px ${theme.fontFamily}`;
  const widthOf = (value: string) => ctx.measureText(value).width;
  const lines = wrapText(node.text || " ", MAX_TEXT_WIDTH, widthOf);
  const textWidth = Math.max(...lines.map((line) => widthOf(line)));
  const groupChrome = node.children.length > 0 ? 28 : 0;
  const todoChrome = isTodo(node) ? 28 : 0;
  const progressChrome = progress ? widthOf(progress) + 16 : 0;
  const badge = dueBadge(node, undefined, lang);
  ctx.font = `650 11px ${theme.fontFamily}`;
  const badgeChrome = badge ? ctx.measureText(badge).width + 10 : 0;
  const markChrome = (node.priority ? 14 : 0) + (node.note ? 12 : 0);
  const extra = groupChrome + todoChrome + progressChrome + badgeChrome + markChrome + 20;
  const size: Size = {
    width: Math.max(MIN_WIDTH, Math.ceil(textWidth) + extra),
    height: boxHeight(theme.mono, lines.length),
    lines,
  };
  if (cache.size > 4000) cache.clear();
  cache.set(key, size);
  return size;
}

export function estimateMeasure(node: MapNode): Size {
  const extra = (isTodo(node) ? 44 : 28) + (dueBadge(node) ? 52 : 0) + (node.priority ? 12 : 0) + (node.note ? 10 : 0);
  const widthOf = (value: string) => value.length * 8;
  const lines = wrapText(node.text || " ", MAX_TEXT_WIDTH, widthOf);
  const textWidth = Math.max(...lines.map((line) => widthOf(line)));
  return {
    width: Math.max(MIN_WIDTH, textWidth + extra),
    height: boxHeight(false, lines.length),
    lines,
  };
}
