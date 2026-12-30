import { createNode } from "../model/tree";
import { newId, nowIso } from "../model/ids";
import type { MapNode, MindMap } from "../model/types";

export const POC_STORAGE_KEY = "actionmapping-maps";
export const MIGRATION_FLAG = "todomaps-migrated-poc";

interface PocNode {
  id?: unknown;
  text?: unknown;
  checked?: unknown;
  children?: unknown;
}

interface PocStorage {
  activeMapId?: unknown;
  maps?: unknown;
}

function convertPocNode(raw: unknown): MapNode {
  const node = (raw && typeof raw === "object" ? raw : {}) as PocNode;
  const children = Array.isArray(node.children) ? node.children.map(convertPocNode) : [];
  return createNode(typeof node.text === "string" ? node.text : "", {
    id: typeof node.id === "string" && node.id ? node.id : newId(),
    done: children.length === 0 ? Boolean(node.checked) : false,
    collapsed: false,
    children,
  });
}

export function migratePocStorage(raw: unknown): { maps: MindMap[]; activeMapId: string | null } {
  if (!raw || typeof raw !== "object") return { maps: [], activeMapId: null };
  const storage = raw as PocStorage;
  if (!storage.maps || typeof storage.maps !== "object") return { maps: [], activeMapId: null };

  const maps: MindMap[] = [];
  const idMap = new Map<string, string>();
  for (const [oldId, tree] of Object.entries(storage.maps as Record<string, unknown>)) {
    const root = convertPocNode(tree);
    const title = root.text.trim() || "Imported map";
    const createdAt = nowIso();
    const map: MindMap = {
      id: newId(),
      title,
      theme: "light",
      hideDone: false,
      root: { ...root, text: title },
      createdAt,
      updatedAt: createdAt,
    };
    maps.push(map);
    idMap.set(oldId, map.id);
  }

  const activeOld = typeof storage.activeMapId === "string" ? storage.activeMapId : null;
  const activeMapId = (activeOld && idMap.get(activeOld)) || maps[0]?.id || null;
  return { maps, activeMapId };
}

export function readPocLocalStorage(storage: Pick<Storage, "getItem"> = localStorage): unknown {
  try {
    const raw = storage.getItem(POC_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
