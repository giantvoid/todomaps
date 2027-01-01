import { cloneMap } from "../model/tree";
import type { MapSummary, MindMap } from "../model/types";

const DB_NAME = "todomaps";
const DB_VERSION = 2;
const MAPS = "maps";
const META = "meta";
const TRASH = "trash";
export const TRASH_DAYS = 30;

export interface TrashEntry {
  id: string;
  kind: "map" | "node";
  mapId: string;
  title: string;
  mapTitle?: string;
  mapTrashed?: boolean;
  parentId?: string | null;
  position?: number;
  deletedAt: string;
  map?: MindMap;
  node?: MindMap["root"];
}

export interface MetaState {
  activeMapId: string | null;
  migratedPoc: boolean;
  lastReviewAt?: string | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MAPS)) db.createObjectStore(MAPS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      if (!db.objectStoreNames.contains(TRASH)) db.createObjectStore(TRASH, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export class MapStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) this.dbPromise = openDb();
    return this.dbPromise;
  }

  async getMeta(): Promise<MetaState> {
    const db = await this.db();
    const tx = db.transaction(META, "readonly");
    const value = await req(tx.objectStore(META).get("state"));
    await txDone(tx);
    if (value && typeof value === "object") {
      const meta = value as Partial<MetaState>;
      return {
        activeMapId: typeof meta.activeMapId === "string" ? meta.activeMapId : null,
        migratedPoc: Boolean(meta.migratedPoc),
        lastReviewAt: typeof meta.lastReviewAt === "string" ? meta.lastReviewAt : null,
      };
    }
    return { activeMapId: null, migratedPoc: false, lastReviewAt: null };
  }

  async setMeta(meta: MetaState): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(META, "readwrite");
    tx.objectStore(META).put(meta, "state");
    await txDone(tx);
  }

  async listMaps(): Promise<MindMap[]> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readonly");
    const maps = await req(tx.objectStore(MAPS).getAll());
    await txDone(tx);
    return (maps as MindMap[]).map(cloneMap).sort((a, b) => a.title.localeCompare(b.title));
  }

  async listSummaries(): Promise<MapSummary[]> {
    const maps = await this.listMaps();
    return maps.map((map) => ({
      id: map.id,
      title: map.title,
      theme: map.theme,
      updatedAt: map.updatedAt,
    }));
  }

  async getMap(id: string): Promise<MindMap | null> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readonly");
    const map = await req(tx.objectStore(MAPS).get(id));
    await txDone(tx);
    return map ? cloneMap(map as MindMap) : null;
  }

  async putMap(map: MindMap): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readwrite");
    tx.objectStore(MAPS).put(cloneMap(map));
    await txDone(tx);
  }

  async putMaps(maps: MindMap[]): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readwrite");
    const store = tx.objectStore(MAPS);
    for (const map of maps) store.put(cloneMap(map));
    await txDone(tx);
  }

  async deleteMap(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readwrite");
    tx.objectStore(MAPS).delete(id);
    await txDone(tx);
  }

  async replaceMapId(oldId: string, map: MindMap): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(MAPS, "readwrite");
    const store = tx.objectStore(MAPS);
    store.put(cloneMap(map));
    if (oldId !== map.id) store.delete(oldId);
    await txDone(tx);
  }

  async putTrash(entry: TrashEntry): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(TRASH, "readwrite");
    tx.objectStore(TRASH).put(entry);
    await txDone(tx);
  }

  async listTrash(now = Date.now()): Promise<TrashEntry[]> {
    await this.purgeTrash(now);
    const db = await this.db();
    const tx = db.transaction(TRASH, "readonly");
    const entries = await req(tx.objectStore(TRASH).getAll());
    await txDone(tx);
    return (entries as TrashEntry[]).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  async getTrash(id: string): Promise<TrashEntry | null> {
    const db = await this.db();
    const tx = db.transaction(TRASH, "readonly");
    const entry = await req(tx.objectStore(TRASH).get(id));
    await txDone(tx);
    return (entry as TrashEntry | undefined) ?? null;
  }

  async deleteTrash(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(TRASH, "readwrite");
    tx.objectStore(TRASH).delete(id);
    await txDone(tx);
  }

  async purgeTrash(now = Date.now()): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(TRASH, "readwrite");
    const store = tx.objectStore(TRASH);
    const entries = (await req(store.getAll())) as TrashEntry[];
    const cutoff = now - TRASH_DAYS * 24 * 60 * 60 * 1000;
    for (const entry of entries) {
      if (Date.parse(entry.deletedAt) <= cutoff) store.delete(entry.id);
    }
    await txDone(tx);
  }
}
