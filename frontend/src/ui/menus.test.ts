import { describe, expect, it } from "vitest";
import { applyToolbarLanguage, bindToolbarMenus } from "./menus";

function mount(): void {
  document.body.innerHTML = `
    <div class="menu">
      <button type="button" class="menu-btn" aria-expanded="false" aria-controls="map-menu">Map</button>
      <div class="menu-panel" id="map-menu" role="menu" hidden>
        <button type="button" role="menuitem" id="map-rename">Rename</button>
        <button type="button" role="menuitem" id="trash-btn">Trash</button>
      </div>
    </div>
    <button type="button" id="undo-btn"></button>
    <button type="button" id="redo-btn"></button>
    <span data-en="Today" data-de="Heute">Today</span>
  `;
}

describe("toolbar menus", () => {
  it("opens with the keyboard and closes on Escape", () => {
    mount();
    bindToolbarMenus();
    const button = document.querySelector<HTMLButtonElement>(".menu-btn")!;
    const panel = document.querySelector<HTMLElement>(".menu-panel")!;
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(panel.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.id).toBe("map-rename");
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it("uses German labels when the browser language is German", () => {
    mount();
    Object.defineProperty(navigator, "language", { configurable: true, value: "de-DE" });
    applyToolbarLanguage();
    expect(document.querySelector("[data-de]")?.textContent).toBe("Heute");
    expect(document.querySelector("#undo-btn")?.getAttribute("aria-label")).toBe("Rückgängig");
  });
});
