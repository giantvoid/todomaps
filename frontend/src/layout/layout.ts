import { isGroup, visibleChildren } from "../model/tree";
import type { MapNode } from "../model/types";

export type Side = "left" | "right" | "center";

export interface Size {
  width: number;
  height: number;
  lines: string[];
}

export interface LaidOutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  side: Side;
  depth: number;
  lines: string[];
}

export interface LaidOutEdge {
  from: string;
  to: string;
  side: Side;
}

export interface LayoutResult {
  nodes: Map<string, LaidOutNode>;
  edges: LaidOutEdge[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface LayoutOptions {
  hideDone: boolean;
  measure: (node: MapNode) => Size;
  expanded?: ReadonlySet<string>;
  hGap?: number;
  vGap?: number;
}

interface Subtree {
  node: MapNode;
  size: Size;
  height: number;
  children: Subtree[];
}

const DEFAULT_H_GAP = 56;
const DEFAULT_V_GAP = 14;

function buildSubtree(
  node: MapNode,
  hideDone: boolean,
  measure: (node: MapNode) => Size,
  vGap: number,
  expanded?: ReadonlySet<string>,
): Subtree {
  const size = measure(node);
  const kids = visibleChildren(node, hideDone, expanded).map((child) =>
    buildSubtree(child, hideDone, measure, vGap, expanded),
  );
  const childrenHeight =
    kids.length === 0
      ? 0
      : kids.reduce((sum, child) => sum + child.height, 0) + vGap * (kids.length - 1);
  return {
    node,
    size,
    height: Math.max(size.height, childrenHeight),
    children: kids,
  };
}

function fullSubtreeHeight(
  node: MapNode,
  measure: (node: MapNode) => Size,
  vGap: number,
): number {
  const size = measure(node);
  if (node.children.length === 0) return size.height;
  const childrenHeight =
    node.children.reduce((sum, child) => sum + fullSubtreeHeight(child, measure, vGap), 0) +
    vGap * (node.children.length - 1);
  return Math.max(size.height, childrenHeight);
}

export function planRootSides(
  root: MapNode,
  measure: (node: MapNode) => Size,
  vGap = DEFAULT_V_GAP,
): Map<string, "left" | "right"> {
  const sideOf = new Map<string, "left" | "right">();
  let leftWeight = 0;
  let rightWeight = 0;
  const missing: MapNode[] = [];
  for (const child of root.children) {
    if (child.side === "left" || child.side === "right") {
      sideOf.set(child.id, child.side);
      const weight = Math.max(1, fullSubtreeHeight(child, measure, vGap));
      if (child.side === "left") leftWeight += weight;
      else rightWeight += weight;
    } else {
      missing.push(child);
    }
  }
  const ranked = [...missing].sort(
    (a, b) => fullSubtreeHeight(b, measure, vGap) - fullSubtreeHeight(a, measure, vGap),
  );
  for (const child of ranked) {
    const weight = Math.max(1, fullSubtreeHeight(child, measure, vGap));
    if (rightWeight <= leftWeight) {
      sideOf.set(child.id, "right");
      rightWeight += weight;
    } else {
      sideOf.set(child.id, "left");
      leftWeight += weight;
    }
  }
  return sideOf;
}

export function assignMissingRootSides(
  root: MapNode,
  measure: (node: MapNode) => Size,
  vGap = DEFAULT_V_GAP,
): boolean {
  const planned = planRootSides(root, measure, vGap);
  let changed = false;
  for (const child of root.children) {
    const side = planned.get(child.id);
    if (side && child.side !== side) {
      child.side = side;
      changed = true;
    }
  }
  return changed;
}

function assignRootSides(
  children: Subtree[],
  sides: Map<string, "left" | "right">,
): { left: Subtree[]; right: Subtree[] } {
  const left: Subtree[] = [];
  const right: Subtree[] = [];
  for (const child of children) {
    if (sides.get(child.node.id) === "left") left.push(child);
    else right.push(child);
  }
  return { left, right };
}

function placeSubtree(
  tree: Subtree,
  x: number,
  y: number,
  side: Side,
  depth: number,
  hGap: number,
  vGap: number,
  nodes: Map<string, LaidOutNode>,
  edges: LaidOutEdge[],
): void {
  nodes.set(tree.node.id, {
    id: tree.node.id,
    x,
    y,
    width: tree.size.width,
    height: tree.size.height,
    side,
    depth,
    lines: tree.size.lines,
  });

  if (tree.children.length === 0) return;

  const dir = side === "left" ? -1 : 1;
  const childX =
    side === "left"
      ? x - tree.size.width / 2 - hGap
      : x + tree.size.width / 2 + hGap;

  const total =
    tree.children.reduce((sum, child) => sum + child.height, 0) +
    vGap * (tree.children.length - 1);
  let cursor = y - total / 2;
  for (const child of tree.children) {
    const childY = cursor + child.height / 2;
    const childCenterX =
      side === "left" ? childX - child.size.width / 2 : childX + child.size.width / 2;
    edges.push({ from: tree.node.id, to: child.node.id, side });
    placeSubtree(child, childCenterX, childY, side, depth + 1, hGap, vGap, nodes, edges);
    cursor += child.height + vGap;
    void dir;
  }
}

export function layoutMap(root: MapNode, options: LayoutOptions): LayoutResult {
  const hGap = options.hGap ?? DEFAULT_H_GAP;
  const vGap = options.vGap ?? DEFAULT_V_GAP;
  const tree = buildSubtree(root, options.hideDone, options.measure, vGap, options.expanded);
  const nodes = new Map<string, LaidOutNode>();
  const edges: LaidOutEdge[] = [];

  nodes.set(root.id, {
    id: root.id,
    x: 0,
    y: 0,
    width: tree.size.width,
    height: tree.size.height,
    side: "center",
    depth: 0,
    lines: tree.size.lines,
  });

  const { left, right } = assignRootSides(tree.children, planRootSides(root, options.measure, vGap));

  const placeSide = (list: Subtree[], side: "left" | "right") => {
    if (list.length === 0) return;
    const total =
      list.reduce((sum, child) => sum + child.height, 0) + vGap * (list.length - 1);
    let cursor = -total / 2;
    const rootEdge = side === "left" ? -tree.size.width / 2 - hGap : tree.size.width / 2 + hGap;
    for (const child of list) {
      const childY = cursor + child.height / 2;
      const childCenterX =
        side === "left" ? rootEdge - child.size.width / 2 : rootEdge + child.size.width / 2;
      edges.push({ from: root.id, to: child.node.id, side });
      placeSubtree(child, childCenterX, childY, side, 1, hGap, vGap, nodes, edges);
      cursor += child.height + vGap;
    }
  };

  placeSide(right, "right");
  placeSide(left, "left");

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes.values()) {
    minX = Math.min(minX, node.x - node.width / 2);
    maxX = Math.max(maxX, node.x + node.width / 2);
    minY = Math.min(minY, node.y - node.height / 2);
    maxY = Math.max(maxY, node.y + node.height / 2);
  }
  if (!Number.isFinite(minX)) {
    minX = -40;
    maxX = 40;
    minY = -20;
    maxY = 20;
  }

  return { nodes, edges, bounds: { minX, minY, maxX, maxY } };
}

export function sideOf(layout: LayoutResult, id: string): Side {
  return layout.nodes.get(id)?.side ?? "center";
}

export function isGroupNode(node: MapNode): boolean {
  return isGroup(node);
}
