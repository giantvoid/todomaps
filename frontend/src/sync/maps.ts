import { normalizeTree } from "../model/due";
import { cloneMap } from "../model/tree";
import { newId } from "../model/ids";
import { isThemeId, type MapNode, type MindMap } from "../model/types";
import type { RemoteMap } from "./api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function ensureMapUuid(map: MindMap): MindMap {
  if (isUuid(map.id)) return map;
  return { ...cloneMap(map), id: newId() };
}

export function remoteToMap(remote: RemoteMap): MindMap {
  const map: MindMap = {
    id: remote.id,
    title: remote.title,
    theme: isThemeId(remote.theme) ? remote.theme : "light",
    hideDone: Boolean(remote.hideDone),
    root: remote.root as MapNode,
    createdAt: remote.createdAt,
    updatedAt: remote.updatedAt,
    version: remote.version,
    ...(remote.publishSlug ? { publishSlug: remote.publishSlug } : {}),
  };
  normalizeTree(map.root);
  return map;
}

export function sameContent(left: MindMap, right: MindMap): boolean {
  return (
    left.title === right.title &&
    left.theme === right.theme &&
    left.hideDone === right.hideDone &&
    canonical(left.root) === canonical(right.root)
  );
}

function canonical(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(input).sort()) output[key] = sortValue(input[key]);
    return output;
  }
  return value;
}

export function writeBody(map: MindMap): {
  id: string;
  version: number;
  title: string;
  theme: string;
  hideDone: boolean;
  root: unknown;
} {
  return {
    id: map.id,
    version: map.version ?? 0,
    title: map.title,
    theme: map.theme,
    hideDone: map.hideDone,
    root: map.root,
  };
}
