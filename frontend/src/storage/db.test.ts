import { describe, expect, it } from "vitest";
import { createEmptyMap } from "../model/tree";
import { MapStore } from "./db";

describe("MapStore", () => {
  it("stores and lists maps in IndexedDB", async () => {
    const store = new MapStore();
    const map = createEmptyMap("Stored");
    await store.putMap(map);
    await store.setMeta({ activeMapId: map.id, migratedPoc: true });
    const loaded = await store.getMap(map.id);
    expect(loaded?.title).toBe("Stored");
    const meta = await store.getMeta();
    expect(meta.activeMapId).toBe(map.id);
    const all = await store.listMaps();
    expect(all.some((item) => item.id === map.id)).toBe(true);
  });

  it("keeps trash for 30 days and purges older items", async () => {
    const store = new MapStore();
    const map = createEmptyMap("Gone");
    await store.putTrash({
      id: "map:gone",
      kind: "map",
      mapId: map.id,
      title: map.title,
      deletedAt: new Date().toISOString(),
      map,
    });
    await store.putTrash({
      id: "map:old",
      kind: "map",
      mapId: "old",
      title: "Old",
      deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
      map,
    });
    const kept = await store.listTrash();
    expect(kept.map((item) => item.id)).toEqual(["map:gone"]);
  });
});
