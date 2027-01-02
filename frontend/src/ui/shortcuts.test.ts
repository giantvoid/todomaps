import { describe, expect, it } from "vitest";
import {
  SHORTCUTS,
  ariaShortcut,
  decorateMenuItem,
  fillShortcutTables,
  formatShortcut,
  matchesShortcut,
  withShortcut,
} from "./shortcuts";

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", init);
}

describe("shortcut registry", () => {
  it("keeps one entry per action", () => {
    const ids = SHORTCUTS.map((shortcut) => shortcut.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("formats Control shortcuts for Windows and Linux, and Command on Apple platforms", () => {
    expect(formatShortcut("undo", false)).toBe("Ctrl+Z");
    expect(formatShortcut("undo", true)).toBe("⌘Z");
    expect(formatShortcut("redo", false)).toBe("Ctrl+Y / Ctrl+Shift+Z");
    expect(formatShortcut("redo", true)).toBe("⌘Y / ⌘⇧Z");
    expect(formatShortcut("search", true)).toBe("⌘F / ⌘K");
    expect(formatShortcut("focus-today", false)).toBe("2");
    expect(withShortcut("Heute", "focus-today", false)).toBe("Heute (2)");
  });

  it("maps aria-keyshortcuts to Control or Meta", () => {
    expect(ariaShortcut("undo", false)).toBe("Control+Z");
    expect(ariaShortcut("undo", true)).toBe("Meta+Z");
    expect(ariaShortcut("redo", false)).toBe("Control+Y Control+Shift+Z");
    expect(ariaShortcut("search", true)).toBe("Meta+F Meta+K");
  });

  it("matches the registered keys and ignores the same key with the wrong modifier", () => {
    expect(matchesShortcut(key({ key: "z", ctrlKey: true }), "undo")).toBe(true);
    expect(matchesShortcut(key({ key: "z", metaKey: true }), "undo")).toBe(true);
    expect(matchesShortcut(key({ key: "z", ctrlKey: true, shiftKey: true }), "undo")).toBe(false);
    expect(matchesShortcut(key({ key: "z", ctrlKey: true, shiftKey: true }), "redo")).toBe(true);
    expect(matchesShortcut(key({ key: "2" }), "focus-today")).toBe(true);
    expect(matchesShortcut(key({ key: "2", ctrlKey: true }), "focus-today")).toBe(false);
    expect(matchesShortcut(key({ key: "F2" }), "rename")).toBe(true);
    expect(matchesShortcut(key({ key: "/" }), "capture")).toBe(true);
    expect(matchesShortcut(key({ key: "/", shiftKey: true }), "help")).toBe(true);
    expect(matchesShortcut(key({ key: "?" }), "help")).toBe(true);
  });

  it("puts the visual shortcut on a menu item without changing the accessible name source", () => {
    const button = document.createElement("button");
    button.textContent = "Rename";
    decorateMenuItem(button, "rename", false);
    expect(button.querySelector(".menu-label")?.textContent).toBe("Rename");
    expect(button.querySelector(".menu-shortcut")?.textContent).toBe("F2");
    expect(button.querySelector(".menu-shortcut")?.getAttribute("aria-hidden")).toBe("true");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("F2");
    decorateMenuItem(button, null, false);
    expect(button.querySelector(".menu-shortcut")).toBeNull();
    expect(button.hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("fills the help tables from the registry", () => {
    document.body.innerHTML = `<table><tbody id="shortcut-table-en"></tbody></table><table><tbody id="shortcut-table-de"></tbody></table>`;
    fillShortcutTables(document, false);
    expect(document.querySelector("#shortcut-table-en")?.textContent).toContain("Ctrl+Z");
    expect(document.querySelector("#shortcut-table-de")?.textContent).toContain("Rückgängig");
    expect(document.querySelectorAll("#shortcut-table-en tr")).toHaveLength(SHORTCUTS.length);
  });
});
