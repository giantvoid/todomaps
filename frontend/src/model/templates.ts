import { newId, nowIso } from "./ids";
import { createNode } from "./tree";
import type { MapNode, MindMap, ThemeId } from "./types";

export type TemplateId = "projekt" | "wochenplanung" | "umzug" | "akquise";
export type TemplateLang = "de" | "en";

export const TEMPLATE_IDS: TemplateId[] = ["projekt", "wochenplanung", "umzug", "akquise"];

interface TemplateCopy {
  title: string;
  root: string;
  branches: { text: string; children: string[] }[];
}

const COPY: Record<TemplateId, Record<TemplateLang, TemplateCopy>> = {
  projekt: {
    de: {
      title: "Projekt",
      root: "Projekt",
      branches: [
        { text: "Ziel", children: ["Ziel festlegen"] },
        { text: "Planung", children: ["Aufgaben sammeln", "Termine setzen"] },
        { text: "Umsetzung", children: ["Nächster Schritt"] },
        { text: "Abschluss", children: ["Ergebnis prüfen"] },
      ],
    },
    en: {
      title: "Project",
      root: "Project",
      branches: [
        { text: "Goal", children: ["Define the goal"] },
        { text: "Planning", children: ["Collect tasks", "Set dates"] },
        { text: "Work", children: ["Next step"] },
        { text: "Done", children: ["Review the result"] },
      ],
    },
  },
  wochenplanung: {
    de: {
      title: "Wochenplanung",
      root: "Wochenplanung",
      branches: [
        { text: "Montag", children: ["Aufgabe"] },
        { text: "Dienstag", children: ["Aufgabe"] },
        { text: "Mittwoch", children: ["Aufgabe"] },
        { text: "Donnerstag", children: ["Aufgabe"] },
        { text: "Freitag", children: ["Aufgabe"] },
        { text: "Samstag", children: ["Aufgabe"] },
        { text: "Sonntag", children: ["Aufgabe"] },
        { text: "Rückblick", children: ["Woche prüfen"] },
      ],
    },
    en: {
      title: "Weekly planning",
      root: "Weekly planning",
      branches: [
        { text: "Monday", children: ["Task"] },
        { text: "Tuesday", children: ["Task"] },
        { text: "Wednesday", children: ["Task"] },
        { text: "Thursday", children: ["Task"] },
        { text: "Friday", children: ["Task"] },
        { text: "Saturday", children: ["Task"] },
        { text: "Sunday", children: ["Task"] },
        { text: "Review", children: ["Review the week"] },
      ],
    },
  },
  umzug: {
    de: {
      title: "Umzug",
      root: "Umzug",
      branches: [
        { text: "Vorbereitung", children: ["Kartons besorgen", "Verträge kündigen"] },
        { text: "Packen", children: ["Küche packen", "Zimmer packen"] },
        { text: "Umzugstag", children: ["Transporter", "Schlüssel übergeben"] },
        { text: "Danach", children: ["Adresse ummelden"] },
      ],
    },
    en: {
      title: "Move",
      root: "Move",
      branches: [
        { text: "Preparation", children: ["Get boxes", "Cancel contracts"] },
        { text: "Packing", children: ["Pack the kitchen", "Pack the rooms"] },
        { text: "Moving day", children: ["Van", "Hand over the keys"] },
        { text: "After", children: ["Update the address"] },
      ],
    },
  },
  akquise: {
    de: {
      title: "Akquise",
      root: "Akquise",
      branches: [
        { text: "Leads", children: ["Liste prüfen"] },
        { text: "Kontakt", children: ["Anrufen", "Nachfassen"] },
        { text: "Angebot", children: ["Angebot schreiben"] },
        { text: "Abschluss", children: ["Termin vereinbaren"] },
      ],
    },
    en: {
      title: "Acquisition",
      root: "Acquisition",
      branches: [
        { text: "Leads", children: ["Review the list"] },
        { text: "Contact", children: ["Call", "Follow up"] },
        { text: "Offer", children: ["Write the offer"] },
        { text: "Close", children: ["Book a meeting"] },
      ],
    },
  },
};

export function templateLabel(id: TemplateId, lang: TemplateLang): string {
  return COPY[id][lang].title;
}

export function createTemplateMap(id: TemplateId, lang: TemplateLang, theme: ThemeId = "light"): MindMap {
  const copy = COPY[id][lang];
  const createdAt = nowIso();
  const root: MapNode = createNode(copy.root, {
    children: copy.branches.map((branch) =>
      createNode(branch.text, { children: branch.children.map((text) => createNode(text)) }),
    ),
  });
  return {
    id: newId(),
    title: copy.title,
    theme,
    hideDone: false,
    root,
    createdAt,
    updatedAt: createdAt,
  };
}
