import { uiLang } from "./menus";

export type ShortcutId =
  | "focus-all"
  | "focus-today"
  | "focus-week"
  | "focus-next"
  | "undo"
  | "redo"
  | "search"
  | "capture"
  | "help"
  | "add-child"
  | "add-sibling"
  | "toggle-done"
  | "next-action"
  | "rename"
  | "delete"
  | "collapse"
  | "expand"
  | "move-selection"
  | "reorder"
  | "indent";

export interface KeyCombo {
  key: string;
  /** true requires Ctrl/Meta, false forbids it, omitted leaves it unchecked. */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  aliases?: string[];
}

export interface Shortcut {
  id: ShortcutId;
  combos: KeyCombo[];
  label: { en: string; de: string };
  help: { en: string; de: string };
}

export const SHORTCUTS: Shortcut[] = [
  { id: "add-child", combos: [{ key: "Tab" }], label: { en: "Add a child", de: "Kind hinzufügen" }, help: { en: "Add a child", de: "Ein Kind hinzufügen" } },
  { id: "add-sibling", combos: [{ key: "Enter" }], label: { en: "Add a sibling", de: "Geschwister hinzufügen" }, help: { en: "Add a sibling", de: "Ein Geschwister hinzufügen" } },
  { id: "toggle-done", combos: [{ key: " " }], label: { en: "Toggle done", de: "Erledigt umschalten" }, help: { en: "Toggle done", de: "Erledigt umschalten" } },
  { id: "rename", combos: [{ key: "F2" }], label: { en: "Rename", de: "Umbenennen" }, help: { en: "Rename the selected node. Typing a character also starts a rename.", de: "Den ausgewählten Knoten umbenennen. Ein getipptes Zeichen beginnt ebenfalls das Umbenennen." } },
  { id: "next-action", combos: [{ key: "n" }], label: { en: "Next action", de: "Nächster Schritt" }, help: { en: "Set or clear the next action", de: "Den nächsten Schritt setzen oder aufheben" } },
  { id: "move-selection", combos: [{ key: "ArrowUp" }, { key: "ArrowDown" }, { key: "ArrowLeft" }, { key: "ArrowRight" }], label: { en: "Move selection", de: "Auswahl bewegen" }, help: { en: "Move the selection", de: "Die Auswahl bewegen" } },
  { id: "reorder", combos: [{ key: "ArrowUp", alt: true }, { key: "ArrowDown", alt: true }], label: { en: "Reorder", de: "Umsortieren" }, help: { en: "Reorder the node among its siblings", de: "Den Knoten unter seinen Geschwistern umsortieren" } },
  { id: "indent", combos: [{ key: "ArrowLeft", alt: true }, { key: "ArrowRight", alt: true }], label: { en: "Outdent or indent", de: "Ausrücken oder einrücken" }, help: { en: "Outdent or indent. On the left side of the map the directions reverse.", de: "Ausrücken oder einrücken. Auf der linken Kartenseite kehren sich die Richtungen um." } },
  { id: "delete", combos: [{ key: "Delete" }, { key: "Backspace" }], label: { en: "Delete", de: "Löschen" }, help: { en: "Delete the selected node", de: "Den ausgewählten Knoten löschen" } },
  { id: "undo", combos: [{ key: "z", mod: true, shift: false }], label: { en: "Undo", de: "Rückgängig" }, help: { en: "Undo. The Undo button does the same.", de: "Rückgängig. Der Knopf Rückgängig tut dasselbe." } },
  { id: "redo", combos: [{ key: "y", mod: true }, { key: "z", mod: true, shift: true }], label: { en: "Redo", de: "Wiederholen" }, help: { en: "Redo. The Redo button does the same.", de: "Wiederholen. Der Knopf Wiederholen tut dasselbe." } },
  { id: "search", combos: [{ key: "f", mod: true }, { key: "k", mod: true }], label: { en: "Search", de: "Suchen" }, help: { en: "Search", de: "Suchen" } },
  { id: "capture", combos: [{ key: "/", mod: false, alt: false }], label: { en: "Capture", de: "Erfassen" }, help: { en: "Capture a task into the Inbox. Enter saves it.", de: "Eine Aufgabe in den Eingang legen. Enter speichert sie." } },
  { id: "collapse", combos: [{ key: "-", aliases: ["_"] }], label: { en: "Collapse", de: "Einklappen" }, help: { en: "Collapse a branch", de: "Einen Zweig einklappen" } },
  { id: "expand", combos: [{ key: "+", aliases: ["="] }], label: { en: "Expand", de: "Ausklappen" }, help: { en: "Expand a branch", de: "Einen Zweig ausklappen" } },
  { id: "focus-all", combos: [{ key: "1", mod: false, alt: false }], label: { en: "All", de: "Alle" }, help: { en: "Show the whole map", de: "Die ganze Karte zeigen" } },
  { id: "focus-today", combos: [{ key: "2", mod: false, alt: false }], label: { en: "Today", de: "Heute" }, help: { en: "Show overdue tasks and tasks due today", de: "Überfällige und heute fällige Aufgaben zeigen" } },
  { id: "focus-week", combos: [{ key: "3", mod: false, alt: false }], label: { en: "Week", de: "Woche" }, help: { en: "Show overdue tasks and tasks due within 6 days", de: "Überfällige Aufgaben und Aufgaben der nächsten 6 Tage zeigen" } },
  { id: "focus-next", combos: [{ key: "4", mod: false, alt: false }], label: { en: "Next", de: "Nächste" }, help: { en: "Show tasks marked as the next action", de: "Als nächsten Schritt markierte Aufgaben zeigen" } },
  { id: "help", combos: [{ key: "?" }, { key: "/", shift: true }], label: { en: "Help", de: "Hilfe" }, help: { en: "Open the short help in the editor", de: "Die kurze Hilfe im Editor öffnen" } },
];

const BY_ID = new Map(SHORTCUTS.map((shortcut) => [shortcut.id, shortcut]));

export function shortcutById(id: ShortcutId): Shortcut {
  const shortcut = BY_ID.get(id);
  if (!shortcut) throw new Error(`Unknown shortcut ${id}`);
  return shortcut;
}

export function isApplePlatform(source: { platform?: string; userAgent?: string } = navigator): boolean {
  const platform = source.platform ?? "";
  const agent = source.userAgent ?? "";
  return /Mac|iPhone|iPad|iPod/i.test(platform) || /Mac OS X|iPhone|iPad/i.test(agent);
}

function keyLabel(key: string): string {
  if (key === " ") return "Space";
  if (key === "ArrowUp") return "↑";
  if (key === "ArrowDown") return "↓";
  if (key === "ArrowLeft") return "←";
  if (key === "ArrowRight") return "→";
  if (key.length === 1) return key.toUpperCase();
  return key;
}

function ariaKey(key: string): string {
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export function formatCombo(combo: KeyCombo, apple = isApplePlatform()): string {
  const parts: string[] = [];
  if (combo.mod) parts.push(apple ? "⌘" : "Ctrl");
  if (combo.alt) parts.push(apple ? "⌥" : "Alt");
  if (combo.shift) parts.push(apple ? "⇧" : "Shift");
  parts.push(keyLabel(combo.key));
  return apple && combo.mod ? parts.join("") : parts.join("+");
}

export function formatShortcut(id: ShortcutId, apple = isApplePlatform()): string {
  return shortcutById(id).combos.map((combo) => formatCombo(combo, apple)).join(" / ");
}

export function ariaShortcut(id: ShortcutId, apple = isApplePlatform()): string {
  return shortcutById(id)
    .combos.map((combo) => {
      const parts: string[] = [];
      if (combo.mod) parts.push(apple ? "Meta" : "Control");
      if (combo.alt) parts.push("Alt");
      if (combo.shift) parts.push("Shift");
      parts.push(ariaKey(combo.key));
      return parts.join("+");
    })
    .join(" ");
}

export function withShortcut(label: string, id: ShortcutId, apple = isApplePlatform()): string {
  return `${label} (${formatShortcut(id, apple)})`;
}

function keyMatches(event: KeyboardEvent, combo: KeyCombo): boolean {
  const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const wanted = combo.key.length === 1 ? combo.key.toLowerCase() : combo.key;
  if (pressed === wanted) return true;
  return (combo.aliases ?? []).some((alias) => event.key === alias);
}

export function matchesShortcut(event: KeyboardEvent, id: ShortcutId): boolean {
  const shortcut = shortcutById(id);
  return shortcut.combos.some((combo) => {
    if (!keyMatches(event, combo)) return false;
    const mod = event.ctrlKey || event.metaKey;
    if (combo.mod === true && !mod) return false;
    if (combo.mod === false && mod) return false;
    if (combo.alt === true && !event.altKey) return false;
    if (combo.alt === false && event.altKey) return false;
    if (combo.shift !== undefined && combo.shift !== event.shiftKey) return false;
    return true;
  });
}

const BUTTON_SHORTCUTS: Record<string, ShortcutId> = {
  "undo-btn": "undo",
  "redo-btn": "redo",
  "help-btn": "help",
  "focus-all": "focus-all",
  "focus-today": "focus-today",
  "focus-week": "focus-week",
  "focus-next": "focus-next",
};

const MENU_SHORTCUTS: Record<string, ShortcutId> = {
  child: "add-child",
  sibling: "add-sibling",
  rename: "rename",
  done: "toggle-done",
  next: "next-action",
  delete: "delete",
};

export function menuShortcut(action: string, collapsed: boolean): ShortcutId | null {
  if (action === "collapse") return collapsed ? "expand" : "collapse";
  return MENU_SHORTCUTS[action] ?? null;
}

function labelNode(button: HTMLElement): HTMLElement {
  const existing = button.querySelector<HTMLElement>(".menu-label");
  if (existing) return existing;
  const label = document.createElement("span");
  label.className = "menu-label";
  label.textContent = button.textContent?.trim() ?? "";
  button.replaceChildren(label);
  return label;
}

export function setMenuLabel(button: HTMLElement, text: string): void {
  labelNode(button).textContent = text;
}

export function decorateMenuItem(button: HTMLElement, id: ShortcutId | null, apple = isApplePlatform()): void {
  labelNode(button);
  button.querySelector(".menu-shortcut")?.remove();
  if (!id) {
    button.removeAttribute("aria-keyshortcuts");
    return;
  }
  const hint = document.createElement("span");
  hint.className = "menu-shortcut";
  hint.setAttribute("aria-hidden", "true");
  hint.textContent = formatShortcut(id, apple);
  button.append(hint);
  button.setAttribute("aria-keyshortcuts", ariaShortcut(id, apple));
}

export function applyShortcutHints(root: ParentNode = document, apple = isApplePlatform()): void {
  for (const [elementId, shortcutId] of Object.entries(BUTTON_SHORTCUTS)) {
    const button = root.querySelector<HTMLElement>(`#${elementId}`);
    if (!button) continue;
    const icon = button.id === "undo-btn" || button.id === "redo-btn" || button.id === "help-btn";
    const source = icon
      ? shortcutById(shortcutId).label[uiLang()]
      : button.getAttribute("title") || button.getAttribute("aria-label") || "";
    const plain = source.replace(/\s*\([^)]*\)\s*$/, "");
    const titled = withShortcut(plain, shortcutId, apple);
    button.setAttribute("title", titled);
    if (icon) button.setAttribute("aria-label", titled);
    button.setAttribute("aria-keyshortcuts", ariaShortcut(shortcutId, apple));
  }
  for (const button of root.querySelectorAll<HTMLElement>('.menu-panel [role="menuitem"]')) {
    if (button.closest("#node-menu")) continue;
    decorateMenuItem(button, null, apple);
  }
}

export function focusShortcut(mode: string): ShortcutId | null {
  if (mode === "all") return "focus-all";
  if (mode === "today") return "focus-today";
  if (mode === "week") return "focus-week";
  if (mode === "next") return "focus-next";
  return null;
}

export function renderShortcutHelp(list: HTMLElement, lang: "de" | "en", apple = isApplePlatform()): void {
  list.replaceChildren();
  for (const shortcut of SHORTCUTS) {
    const row = document.createElement("div");
    const key = document.createElement("dt");
    const action = document.createElement("dd");
    key.textContent = formatShortcut(shortcut.id, apple);
    action.textContent = shortcut.help[lang];
    row.append(key, action);
    list.append(row);
  }
}

export function fillShortcutTables(root: ParentNode = document, apple = isApplePlatform()): void {
  for (const lang of ["en", "de"] as const) {
    const body = root.querySelector(`#shortcut-table-${lang}`);
    if (!body) continue;
    body.replaceChildren();
    for (const shortcut of SHORTCUTS) {
      const row = document.createElement("tr");
      const key = document.createElement("td");
      const action = document.createElement("td");
      key.textContent = formatShortcut(shortcut.id, apple);
      action.textContent = shortcut.help[lang];
      row.append(key, action);
      body.append(row);
    }
  }
}

export function shortcutHint(lang: "de" | "en", apple = isApplePlatform()): string {
  const bits = [
    `${formatShortcut("add-child", apple)} ${lang === "de" ? "Kind" : "child"}`,
    `${formatShortcut("add-sibling", apple)} ${lang === "de" ? "Geschwister" : "sibling"}`,
    `${formatShortcut("toggle-done", apple)} ${lang === "de" ? "erledigt" : "done"}`,
    `${formatShortcut("rename", apple)} ${lang === "de" ? "umbenennen" : "rename"}`,
    `${formatCombo({ key: "ArrowUp", alt: true }, apple)} ${lang === "de" ? "verschieben" : "move"}`,
    `${formatShortcut("help", apple)} ${lang === "de" ? "Hilfe" : "help"}`,
  ];
  return bits.join(" · ");
}
