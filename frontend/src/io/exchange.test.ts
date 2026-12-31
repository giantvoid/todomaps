import { describe, expect, it } from "vitest";
import { setDue, setNote, setPriority } from "../model/due";
import { addChild, createEmptyMap, toggleDone } from "../model/tree";
import { freemindToMap } from "./freemind";
import { mapToMarkdown, markdownToMap } from "./markdown";
import { mapToOpml, opmlToMap } from "./opml";
import { xmindJsonToMap, xmindToMap } from "./xmind";

function sample() {
  const map = createEmptyMap("Launch");
  const group = addChild(map.root, "Build");
  const done = addChild(group, "Scaffold");
  const ship = addChild(group, "Ship");
  toggleDone(done);
  setDue(ship, "2026-12-31", "09:30");
  setPriority(ship, "high");
  setNote(ship, "Bring the contract");
  return map;
}

function storedZip(name: string, text: string): ArrayBuffer {
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(name);
  const data = encoder.encode(text);
  const local = new Uint8Array(30 + nameBytes.length + data.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(8, 0, true);
  localView.setUint32(18, data.length, true);
  localView.setUint32(22, data.length, true);
  localView.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);
  local.set(data, 30 + nameBytes.length);

  const central = new Uint8Array(46 + nameBytes.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(10, 0, true);
  centralView.setUint32(20, data.length, true);
  centralView.setUint32(24, data.length, true);
  centralView.setUint16(28, nameBytes.length, true);
  centralView.setUint32(42, 0, true);
  central.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, 1, true);
  eocdView.setUint16(10, 1, true);
  eocdView.setUint32(12, central.length, true);
  eocdView.setUint32(16, local.length, true);

  const zip = new Uint8Array(local.length + central.length + eocd.length);
  zip.set(local, 0);
  zip.set(central, local.length);
  zip.set(eocd, local.length + central.length);
  return zip.buffer;
}

describe("outline exchange", () => {
  it("round-trips due dates, priority, and notes through Markdown", () => {
    const imported = markdownToMap(mapToMarkdown(sample()));
    const ship = imported.root.children[0]?.children[1];
    expect(imported.title).toBe("Launch");
    expect(imported.root.children[0]?.children[0]?.done).toBe(true);
    expect(ship?.text).toBe("Ship");
    expect(ship?.due).toBe("2026-12-31");
    expect(ship?.dueTime).toBe("09:30");
    expect(ship?.priority).toBe("high");
    expect(ship?.note).toBe("Bring the contract");
  });

  it("round-trips a map through OPML", () => {
    const imported = opmlToMap(mapToOpml(sample()));
    const ship = imported.root.children[0]?.children[1];
    expect(imported.title).toBe("Launch");
    expect(imported.root.children[0]?.text).toBe("Build");
    expect(ship?.due).toBe("2026-12-31");
    expect(ship?.priority).toBe("high");
    expect(ship?.note).toBe("Bring the contract");
    expect(imported.root.children[0]?.children[0]?.done).toBe(true);
  });

  it("imports a FreeMind map", () => {
    const imported = freemindToMap(`<?xml version="1.0"?>
      <map version="1.0.1">
        <node TEXT="Launch">
          <node TEXT="Build" FOLDED="true">
            <node TEXT="Scaffold"><icon BUILTIN="button_ok"/></node>
            <node TEXT="Ship">
              <richcontent TYPE="NOTE"><html><body><p>Bring the contract</p></body></html></richcontent>
            </node>
          </node>
        </node>
      </map>`);
    expect(imported.title).toBe("Launch");
    expect(imported.root.children[0]?.collapsed).toBe(true);
    expect(imported.root.children[0]?.children[0]?.done).toBe(true);
    expect(imported.root.children[0]?.children[1]?.note).toBe("Bring the contract");
  });

  it("imports an XMind file with content.json", async () => {
    const json = JSON.stringify([
      {
        title: "Sheet 1",
        rootTopic: {
          title: "Launch",
          children: {
            attached: [
              {
                title: "Build",
                branch: "folded",
                children: {
                  attached: [
                    { title: "Scaffold", markers: [{ markerId: "task-done" }] },
                    { title: "Ship", notes: { plain: { content: "Bring the contract" } } },
                  ],
                },
              },
            ],
          },
        },
      },
    ]);
    expect(xmindJsonToMap(json).root.children[0]?.children[1]?.note).toBe("Bring the contract");
    const imported = await xmindToMap(storedZip("content.json", json));
    expect(imported.title).toBe("Launch");
    expect(imported.root.children[0]?.collapsed).toBe(true);
    expect(imported.root.children[0]?.children[0]?.done).toBe(true);
    expect(imported.root.children[0]?.children[1]?.text).toBe("Ship");
  });
});
