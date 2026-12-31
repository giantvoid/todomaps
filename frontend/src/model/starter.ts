import { createNode } from "./tree";
import { nowIso } from "./ids";
import type { MindMap } from "./types";

export type StarterLang = "de" | "en";

const COPY = {
  en: {
    title: "todomaps",
    branches: [
      {
        text: "Keyboard",
        children: ["Tab adds a child", "Enter adds a sibling", "Space toggles done", "Type or F2 to rename"],
      },
      {
        text: "Maps",
        children: ["Switch maps in the top bar", "Each map keeps its own theme", "Works offline in this browser"],
      },
      {
        text: "Structure",
        children: [
          "A node without children is a todo",
          "A node with children is a group",
          "Drag a node onto another to reparent",
        ],
      },
      {
        text: "Try it",
        children: ["Select me and press Tab", "Then type the task name", "Press Space when it is done"],
      },
    ],
  },
  de: {
    title: "todomaps",
    branches: [
      {
        text: "Tastatur",
        children: [
          "Tab legt ein Kind an",
          "Enter legt ein Geschwister an",
          "Leertaste markiert erledigt",
          "Tippen oder F2 zum Umbenennen",
        ],
      },
      {
        text: "Karten",
        children: [
          "Karten in der oberen Leiste wechseln",
          "Jede Karte behält ihr Design",
          "Funktioniert offline in diesem Browser",
        ],
      },
      {
        text: "Struktur",
        children: [
          "Ein Knoten ohne Kinder ist eine Aufgabe",
          "Ein Knoten mit Kindern ist eine Gruppe",
          "Ziehe einen Knoten auf einen anderen",
        ],
      },
      {
        text: "Ausprobieren",
        children: ["Wähle mich und drücke Tab", "Dann den Aufgabennamen tippen", "Leertaste, wenn sie erledigt ist"],
      },
    ],
  },
} as const;

export function createStarterMap(lang: StarterLang = "en"): MindMap {
  const copy = COPY[lang];
  const createdAt = nowIso();
  const root = createNode(copy.title, {
    id: "root",
    children: copy.branches.map((branch) =>
      createNode(branch.text, {
        children: branch.children.map((text) => createNode(text)),
      }),
    ),
  });
  return {
    id: "starter",
    title: copy.title,
    theme: "light",
    hideDone: false,
    root,
    createdAt,
    updatedAt: createdAt,
  };
}
