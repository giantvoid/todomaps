import type { ThemeId } from "../model/types";

export type EdgeStyle = "curve" | "orthogonal" | "ascii";

export interface ThemeDefinition {
  id: ThemeId;
  label: string;
  colorScheme: "light" | "dark";
  fontFamily: string;
  mono: boolean;
  edge: EdgeStyle;
  nodeRadius: number;
  tokens: Record<string, string>;
}

const sans =
  'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const mono =
  'ui-monospace, "Cascadia Mono", "JetBrains Mono", "DejaVu Sans Mono", Consolas, monospace';

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  light: {
    id: "light",
    label: "Light",
    colorScheme: "light",
    fontFamily: sans,
    mono: false,
    edge: "curve",
    nodeRadius: 8,
    tokens: {
      "--bg": "#f4f6f8",
      "--bg-elev": "#ffffff",
      "--fg": "#1b2430",
      "--muted": "#5c6b7a",
      "--line": "#d5dde6",
      "--accent": "#1f6feb",
      "--accent-fg": "#ffffff",
      "--node": "#ffffff",
      "--node-border": "#c5d0dc",
      "--root": "#1b2430",
      "--root-fg": "#ffffff",
      "--group": "#eef4ff",
      "--group-border": "#8fb4ea",
      "--done": "#8a97a6",
      "--check": "#0f9d6e",
      "--select": "#e3a008",
      "--danger": "#c2410c",
      "--shadow": "0 1px 2px rgba(16, 24, 40, 0.08)",
      "--edge": "#b7c3d0",
    },
  },
  dark: {
    id: "dark",
    label: "Dark",
    colorScheme: "dark",
    fontFamily: sans,
    mono: false,
    edge: "curve",
    nodeRadius: 8,
    tokens: {
      "--bg": "#12161c",
      "--bg-elev": "#1b222c",
      "--fg": "#e8eef5",
      "--muted": "#9aa8b8",
      "--line": "#2c3848",
      "--accent": "#6cb6ff",
      "--accent-fg": "#0b1220",
      "--node": "#1b222c",
      "--node-border": "#3a4a5e",
      "--root": "#e8eef5",
      "--root-fg": "#12161c",
      "--group": "#1a2838",
      "--group-border": "#4d7fb5",
      "--done": "#7d8b9a",
      "--check": "#3dd68c",
      "--select": "#f0c14b",
      "--danger": "#ff8a65",
      "--shadow": "0 1px 2px rgba(0, 0, 0, 0.35)",
      "--edge": "#3d4d60",
    },
  },
  "ascii-light": {
    id: "ascii-light",
    label: "ASCII Light",
    colorScheme: "light",
    fontFamily: mono,
    mono: true,
    edge: "ascii",
    nodeRadius: 0,
    tokens: {
      "--bg": "#f7f4ea",
      "--bg-elev": "#fffdf6",
      "--fg": "#1a1a1a",
      "--muted": "#5a564c",
      "--line": "#1a1a1a",
      "--accent": "#1a1a1a",
      "--accent-fg": "#f7f4ea",
      "--node": "#fffdf6",
      "--node-border": "#1a1a1a",
      "--root": "#1a1a1a",
      "--root-fg": "#f7f4ea",
      "--group": "#fffdf6",
      "--group-border": "#1a1a1a",
      "--done": "#6b675c",
      "--check": "#1a1a1a",
      "--select": "#1a1a1a",
      "--danger": "#1a1a1a",
      "--shadow": "none",
      "--edge": "#1a1a1a",
    },
  },
  "ascii-dark": {
    id: "ascii-dark",
    label: "ASCII Dark",
    colorScheme: "dark",
    fontFamily: mono,
    mono: true,
    edge: "ascii",
    nodeRadius: 0,
    tokens: {
      "--bg": "#0c0f0c",
      "--bg-elev": "#121612",
      "--fg": "#d7f5d0",
      "--muted": "#8aaa84",
      "--line": "#d7f5d0",
      "--accent": "#d7f5d0",
      "--accent-fg": "#0c0f0c",
      "--node": "#121612",
      "--node-border": "#d7f5d0",
      "--root": "#d7f5d0",
      "--root-fg": "#0c0f0c",
      "--group": "#121612",
      "--group-border": "#d7f5d0",
      "--done": "#7d9a78",
      "--check": "#d7f5d0",
      "--select": "#f2ff9a",
      "--danger": "#ffb4a8",
      "--shadow": "none",
      "--edge": "#d7f5d0",
    },
  },
  concrete: {
    id: "concrete",
    label: "Concrete",
    colorScheme: "light",
    fontFamily: sans,
    mono: false,
    edge: "orthogonal",
    nodeRadius: 0,
    tokens: {
      "--bg": "#d9d4cc",
      "--bg-elev": "#efeae3",
      "--fg": "#111111",
      "--muted": "#3d3a36",
      "--line": "#111111",
      "--accent": "#111111",
      "--accent-fg": "#efeae3",
      "--node": "#efeae3",
      "--node-border": "#111111",
      "--root": "#111111",
      "--root-fg": "#f3efe8",
      "--group": "#cfc8bd",
      "--group-border": "#111111",
      "--done": "#5c5852",
      "--check": "#111111",
      "--select": "#b42318",
      "--danger": "#b42318",
      "--shadow": "4px 4px 0 #111111",
      "--edge": "#111111",
    },
  },
  cyberpunk: {
    id: "cyberpunk",
    label: "Cyberpunk",
    colorScheme: "dark",
    fontFamily: sans,
    mono: false,
    edge: "orthogonal",
    nodeRadius: 2,
    tokens: {
      "--bg": "#070612",
      "--bg-elev": "#120f24",
      "--fg": "#f4f0ff",
      "--muted": "#b7a8e0",
      "--line": "#3a2d6b",
      "--accent": "#00f0ff",
      "--accent-fg": "#070612",
      "--node": "#120f24",
      "--node-border": "#00f0ff",
      "--root": "#ff2bd6",
      "--root-fg": "#070612",
      "--group": "#1a1433",
      "--group-border": "#ff2bd6",
      "--done": "#7d74a8",
      "--check": "#39ff14",
      "--select": "#fcee0a",
      "--danger": "#ff4d6d",
      "--shadow": "0 0 0 1px rgba(0, 240, 255, 0.25)",
      "--edge": "#7a5cff",
    },
  },
};

export function themeList(): ThemeDefinition[] {
  return Object.values(THEMES);
}

export function applyTheme(theme: ThemeDefinition): void {
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.colorScheme;
  root.style.fontFamily = theme.fontFamily;
  for (const [key, value] of Object.entries(theme.tokens)) {
    root.style.setProperty(key, value);
  }
  root.style.setProperty("--font", theme.fontFamily);
  root.style.setProperty("--radius", `${theme.nodeRadius}px`);
}
