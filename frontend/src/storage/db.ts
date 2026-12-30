import { cloneMap } from "../model/tree";
import type { MapSummary, MindMap } from "../model/types";

const DB_NAME = "todomaps";
const DB_VERSION = 1;
const MAPS = "maps";
const META = "meta";

export interface MetaState {
  activeMapId: string | null;
  migratedPoc: boolean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MAPS)) db.createObjectStore(MAPS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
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
      };
    }
    return { activeMapId: null, migratedPoc: false };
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
}
