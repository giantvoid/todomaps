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
});
