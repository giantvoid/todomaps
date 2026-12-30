import { isDone, isTodo, progressLabel } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import type { LayoutResult } from "../layout/layout";
import { edgePath } from "./edges";
import type { ThemeDefinition } from "../themes/themes";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface ViewState {
  selectedId: string | null;
  dropId: string | null;
  panX: number;
  panY: number;
  zoom: number;
  visibleIds?: Set<string> | undefined;
}

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export class MapView {
  readonly svg: SVGSVGElement;
  private readonly viewport: SVGGElement;
  private readonly edgeLayer: SVGGElement;
  private readonly nodeLayer: SVGGElement;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    this.viewport = el("g", { id: "viewport" });
    this.edgeLayer = el("g", { id: "edges" });
    this.nodeLayer = el("g", { id: "nodes" });
    this.viewport.append(this.edgeLayer, this.nodeLayer);
    this.svg.append(this.viewport);
  }

  setTransform(panX: number, panY: number, zoom: number): void {
    this.viewport.setAttribute("transform", `translate(${panX} ${panY}) scale(${zoom})`);
  }

  clientToWorld(clientX: number, clientY: number, panX: number, panY: number, zoom: number): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  }

  render(map: MindMap, layout: LayoutResult, theme: ThemeDefinition, view: ViewState): void {
    this.edgeLayer.replaceChildren();
    this.nodeLayer.replaceChildren();
    this.svg.classList.toggle("ascii", theme.edge === "ascii");
    this.svg.classList.toggle("mono", theme.mono);
    this.svg.classList.toggle("dense", layout.nodes.size > 400);
    const visible = view.visibleIds;

    for (const edge of layout.edges) {
      if (visible && !visible.has(edge.from) && !visible.has(edge.to)) continue;
      const path = el("path", {
        class: "edge",
        d: edgePath(layout, edge, theme.edge),
      });
      this.edgeLayer.append(path);
    }

    const draw = (node: MapNode) => {
      const box = layout.nodes.get(node.id);
      if (!box) return;
      if (visible && !visible.has(node.id)) {
        if (!node.collapsed) {
          for (const child of node.children) {
            if (layout.nodes.has(child.id)) draw(child);
          }
        }
        return;
      }
      const group = el("g", {
        class: [
          "node",
          node.id === map.root.id ? "root" : "",
          isTodo(node) ? "todo" : "group",
          isDone(node) ? "done" : "",
          view.selectedId === node.id ? "selected" : "",
          view.dropId === node.id ? "drop" : "",
        ]
          .filter(Boolean)
          .join(" "),
        transform: `translate(${box.x} ${box.y})`,
        "data-id": node.id,
      });

      const rect = el("rect", {
        class: "node-bg",
        x: String(-box.width / 2),
        y: String(-box.height / 2),
        width: String(box.width),
        height: String(box.height),
        rx: String(theme.nodeRadius),
        ry: String(theme.nodeRadius),
      });
      group.append(rect);

      let textX = 0;
      let anchor = "middle";
      if (isTodo(node) && node.id !== map.root.id) {
        const leftSide = box.side === "left";
        const cbX = leftSide ? box.width / 2 - 22 : -box.width / 2 + 6;
        const cb = el("rect", {
          class: "checkbox",
          x: String(cbX),
          y: "-7",
          width: "14",
          height: "14",
          rx: theme.nodeRadius > 0 ? "3" : "0",
        });
        group.append(cb);
        if (node.done) {
          const check = el("path", {
            class: "checkmark",
            d: `M ${cbX + 3} 0 L ${cbX + 6} 4 L ${cbX + 12} -4`,
          });
          group.append(check);
        }
        textX = leftSide ? box.width / 2 - 28 : -box.width / 2 + 26;
        anchor = leftSide ? "end" : "start";
      } else if (node.children.length > 0) {
        textX = -box.width / 2 + 22;
        anchor = "start";
      }

      const label = el("text", {
        class: "label",
        x: String(textX),
        y: "1",
        "text-anchor": anchor,
        "dominant-baseline": "middle",
      });
      label.textContent = node.text || " ";
      group.append(label);

      const progress = progressLabel(node);
      if (progress) {
        const badge = el("text", {
          class: "progress",
          x: String(box.width / 2 - 8),
          y: "1",
          "text-anchor": "end",
          "dominant-baseline": "middle",
        });
        badge.textContent = progress;
        group.append(badge);
      }

      if (node.children.length > 0) {
        const twisty = el("text", {
          class: "twisty",
          x: String(-box.width / 2 + 8),
          y: "1",
          "text-anchor": "start",
          "dominant-baseline": "middle",
        });
        twisty.textContent = node.collapsed ? "+" : "−";
        group.append(twisty);
      }

      this.nodeLayer.append(group);
      if (!node.collapsed) {
        for (const child of node.children) {
          if (layout.nodes.has(child.id)) draw(child);
        }
      }
    };

    draw(map.root);
  }
}
