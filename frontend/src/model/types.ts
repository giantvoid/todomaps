export type ThemeId =
  | "light"
  | "dark"
  | "ascii-light"
  | "ascii-dark"
  | "concrete"
  | "cyberpunk";

export type Priority = "none" | "low" | "medium" | "high";

export interface MapNode {
  id: string;
  text: string;
  done: boolean;
  collapsed: boolean;
  children: MapNode[];
  due?: string;
  dueTime?: string;
  priority?: Exclude<Priority, "none">;
  note?: string;
  side?: "left" | "right";
  next?: true;
  touchedAt?: string;
  inbox?: true;
}

export interface MindMap {
  id: string;
  title: string;
  theme: ThemeId;
  hideDone: boolean;
  root: MapNode;
  createdAt: string;
  updatedAt: string;
  version?: number | undefined;
  publishSlug?: string | null | undefined;
}

export interface MapSummary {
  id: string;
  title: string;
  theme: ThemeId;
  updatedAt: string;
}

export const THEME_IDS: readonly ThemeId[] = [
  "light",
  "dark",
  "ascii-light",
  "ascii-dark",
  "concrete",
  "cyberpunk",
];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}
