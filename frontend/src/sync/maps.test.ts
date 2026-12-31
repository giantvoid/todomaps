import { describe, expect, it } from "vitest";
import { createEmptyMap } from "../model/tree";
import { ensureMapUuid, isUuid, remoteToMap, sameContent } from "./maps";

describe("sync maps", () => {
  it("rewrites non-uuid map ids before upload", () => {
    const map = createEmptyMap("Inbox");
    map.id = "starter";
    const next = ensureMapUuid(map);
    expect(isUuid(next.id)).toBe(true);
    expect(next.title).toBe("Inbox");
  });

  it("reads a remote map and compares content", () => {
    const local = createEmptyMap("Inbox");
    const remote = remoteToMap({
      id: local.id,
      title: local.title,
      theme: local.theme,
      hideDone: local.hideDone,
      version: 3,
      root: local.root,
      createdAt: local.createdAt,
      updatedAt: local.updatedAt,
      publishSlug: "abcd2345efgh",
    });
    expect(remote.version).toBe(3);
    expect(remote.publishSlug).toBe("abcd2345efgh");
    expect(sameContent(local, remote)).toBe(true);
    const branch = { ...local.root, children: [{ ...local.root, id: "branch", text: "Branch", children: [], side: "right" as const }] };
    expect(remoteToMap({
      id: local.id,
      title: local.title,
      theme: local.theme,
      hideDone: local.hideDone,
      version: 4,
      root: branch,
      createdAt: local.createdAt,
      updatedAt: local.updatedAt,
    }).root.children[0]?.side).toBe("right");
    remote.title = "Other";
    expect(sameContent(local, remote)).toBe(false);
  });

  it("treats reordered JSON keys as the same map content", () => {
    const local = createEmptyMap("Inbox");
    const remote = remoteToMap({
      id: local.id,
      title: local.title,
      theme: local.theme,
      hideDone: local.hideDone,
      version: 1,
      root: {
        children: local.root.children,
        collapsed: local.root.collapsed,
        done: local.root.done,
        id: local.root.id,
        text: local.root.text,
      },
      createdAt: local.createdAt,
      updatedAt: local.updatedAt,
    });
    expect(sameContent(local, remote)).toBe(true);
  });
});
