import type { LayoutResult } from "../layout/layout";

export function visibleNodeIds(
  layout: LayoutResult,
  panX: number,
  panY: number,
  zoom: number,
  width: number,
  height: number,
  margin = 240,
): Set<string> | undefined {
  if (layout.nodes.size < 250) return undefined;
  const minX = (-panX - margin) / zoom;
  const minY = (-panY - margin) / zoom;
  const maxX = (width - panX + margin) / zoom;
  const maxY = (height - panY + margin) / zoom;
  const ids = new Set<string>();
  for (const node of layout.nodes.values()) {
    const left = node.x - node.width / 2;
    const right = node.x + node.width / 2;
    const top = node.y - node.height / 2;
    const bottom = node.y + node.height / 2;
    if (right >= minX && left <= maxX && bottom >= minY && top <= maxY) ids.add(node.id);
  }
  return ids;
}

export function visibleKey(ids: Set<string> | undefined): string {
  if (!ids) return "all";
  let hash = ids.size;
  for (const id of ids) {
    for (let i = 0; i < id.length; i += 1) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }
  return `${ids.size}:${hash}`;
}
