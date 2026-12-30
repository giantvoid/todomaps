import type { LaidOutEdge, LaidOutNode, LayoutResult, Side } from "../layout/layout";
import type { EdgeStyle } from "../themes/themes";

function anchor(node: LaidOutNode, toward: Side | "center"): { x: number; y: number } {
  if (toward === "left") return { x: node.x - node.width / 2, y: node.y };
  if (toward === "right") return { x: node.x + node.width / 2, y: node.y };
  return { x: node.x, y: node.y };
}

export function edgePath(
  layout: LayoutResult,
  edge: LaidOutEdge,
  style: EdgeStyle,
): string {
  const from = layout.nodes.get(edge.from);
  const to = layout.nodes.get(edge.to);
  if (!from || !to) return "";
  const startSide: Side = from.side === "center" ? edge.side : from.side;
  const start = anchor(from, startSide === "left" ? "left" : "right");
  const end = anchor(to, edge.side === "left" ? "right" : "left");

  if (style === "curve") {
    const dx = (end.x - start.x) / 2;
    return `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
  }

  const midX = (start.x + end.x) / 2;
  return `M ${start.x} ${start.y} H ${midX} V ${end.y} H ${end.x}`;
}
