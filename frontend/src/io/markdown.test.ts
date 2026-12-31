import { describe, expect, it } from "vitest";
import { addChild, createEmptyMap, toggleDone } from "../model/tree";
import { jsonToMap, mapToJson } from "./jsonfmt";
import { mapToMarkdown, markdownToMap } from "./markdown";

describe("export and import", () => {
  it("round-trips a map through Markdown checkbox lists", () => {
    const map = createEmptyMap("Launch");
    const group = addChild(map.root, "Build");
    const done = addChild(group, "Scaffold");
    addChild(group, "Ship");
    toggleDone(done);
    const markdown = mapToMarkdown(map);
    expect(markdown).toContain("# Launch");
    expect(markdown).toContain("- [ ] Build (1/2)");
    expect(markdown).toContain("- [x] Scaffold");
    const imported = markdownToMap(markdown);
    expect(imported.title).toBe("Launch");
    expect(imported.root.children[0]?.text).toBe("Build");
    expect(imported.root.children[0]?.children[0]?.done).toBe(true);
    expect(imported.root.children[0]?.children[1]?.text).toBe("Ship");
  });

  it("round-trips a map through JSON", () => {
    const map = createEmptyMap("JSON map");
    const task = addChild(map.root, "Task");
    task.side = "left";
    map.theme = "cyberpunk";
    const imported = jsonToMap(mapToJson(map));
    expect(imported.title).toBe("JSON map");
    expect(imported.theme).toBe("cyberpunk");
    expect(imported.root.children[0]?.text).toBe("Task");
    expect(imported.root.children[0]?.side).toBe("left");
  });
});
