import { dueBadge, dueStatus, localDate } from "../model/due";
import { isDone, isTodo, progressLabel } from "../model/tree";
import type { MapNode, MindMap } from "../model/types";
import type { LayoutResult } from "../layout/layout";
import type { DropPlace } from "../model/tree";
import { edgePath } from "./edges";
import type { ThemeDefinition } from "../themes/themes";

const SVG_NS = "http://www.w3.org/2000/svg";

let markCanvas: HTMLCanvasElement | null = null;

function markWidth(text: string, theme: ThemeDefinition): number {
  if (!markCanvas) markCanvas = document.createElement("canvas");
  const ctx = markCanvas.getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = `700 11px ${theme.fontFamily}`;
  return ctx.measureText(text).width;
}

export interface ViewState {
  selectedId: string | null;
  dropId: string | null;
  dropPlace?: DropPlace | null | undefined;
  panX: number;
  panY: number;
  zoom: number;
  visibleIds?: Set<string> | undefined;
  expanded?: ReadonlySet<string> | undefined;
  focusMatches?: ReadonlySet<string> | undefined;
  focusPath?: ReadonlySet<string> | undefined;
  focusActive?: boolean | undefined;
}

function uiLang(): "de" | "en" {
  return navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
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
    const today = localDate();

    const focusActive = Boolean(view.focusActive);
    const matches = view.focusMatches;
    const focusPath = view.focusPath;
    for (const edge of layout.edges) {
      if (visible && !visible.has(edge.from) && !visible.has(edge.to)) continue;
      const onPath = Boolean(focusPath?.has(edge.to) || matches?.has(edge.to));
      const path = el("path", {
        class: ["edge", focusActive ? (onPath ? "focus-path" : "focus-dim") : ""].filter(Boolean).join(" "),
        d: edgePath(layout, edge, theme.edge),
      });
      this.edgeLayer.append(path);
    }

    const draw = (node: MapNode) => {
      const box = layout.nodes.get(node.id);
      if (!box) return;
      const shown = !node.collapsed || Boolean(view.expanded?.has(node.id));
      if (visible && !visible.has(node.id)) {
        if (shown) {
          for (const child of node.children) {
            if (layout.nodes.has(child.id)) draw(child);
          }
        }
        return;
      }
      const matched = Boolean(matches?.has(node.id));
      const onPath = Boolean(focusPath?.has(node.id));
      const overdue = dueStatus(node, today) === "overdue";
      const group = el("g", {
        class: [
          "node",
          node.id === map.root.id ? "root" : "",
          isTodo(node) ? "todo" : "group",
          isDone(node) ? "done" : "",
          node.next ? "next" : "",
          overdue ? "overdue" : "",
          view.selectedId === node.id ? "selected" : "",
          view.dropId === node.id ? "drop" : "",
          focusActive ? (matched ? "focus-match" : onPath ? "focus-path" : "focus-dim") : "",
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
        group.append(
          el("rect", {
            class: "checkbox-hit",
            x: String(cbX - 8),
            y: "-16",
            width: "30",
            height: "32",
          }),
        );
        textX = leftSide ? box.width / 2 - 28 : -box.width / 2 + 26;
        anchor = leftSide ? "end" : "start";
      } else if (node.children.length > 0) {
        textX = -box.width / 2 + 22;
        anchor = "start";
      }

      const lines = box.lines.length > 0 ? box.lines : [node.text || " "];
      const leading = theme.mono ? 16 : 18;
      const label = el("text", {
        class: "label",
        x: String(textX),
        y: String(1 - ((lines.length - 1) * leading) / 2),
        "text-anchor": anchor,
        "dominant-baseline": "middle",
      });
      lines.forEach((line, index) => {
        const tspan = el("tspan", {
          x: String(textX),
          dy: index === 0 ? "0" : String(leading),
        });
        tspan.textContent = line;
        label.append(tspan);
      });
      group.append(label);

      this.nodeLayer.append(group);
      const progress = progressLabel(node);
      const leftTodo = isTodo(node) && node.id !== map.root.id && box.side === "left";
      // Left todos right-align the label against the checkbox, so marks sit in
      // their own slot on the outer left. Other nodes keep marks on the right.
      let trail = leftTodo ? -box.width / 2 + 8 : box.width / 2 - 8;
      const markAnchor = leftTodo ? "start" : "end";
      const place = (text: SVGTextElement, label: string) => {
        text.setAttribute("x", String(trail));
        text.setAttribute("text-anchor", markAnchor);
        group.append(text);
        const step = markWidth(label, theme) + 8;
        trail += leftTodo ? step : -step;
      };
      if (progress) {
        const badge = el("text", {
          class: "progress",
          y: "1",
          "text-anchor": markAnchor,
          "dominant-baseline": "middle",
        });
        badge.textContent = progress;
        place(badge, progress);
      }

      const due = dueBadge(node, today, uiLang());
      if (due) {
        const status = dueStatus(node, today) ?? "soon";
        const badge = el("text", {
          class: `due due-${status}`,
          y: "1",
          "text-anchor": markAnchor,
          "dominant-baseline": "middle",
        });
        badge.textContent = due;
        place(badge, due);
      }
      if (node.priority) {
        const mark = el("text", {
          class: `priority priority-${node.priority}`,
          y: "1",
          "text-anchor": markAnchor,
          "dominant-baseline": "middle",
        });
        const letter = node.priority[0]!.toUpperCase();
        mark.textContent = letter;
        place(mark, letter);
      }
      if (node.note) {
        const mark = el("text", {
          class: "note-mark",
          y: "1",
          "text-anchor": markAnchor,
          "dominant-baseline": "middle",
        });
        mark.textContent = "·";
        place(mark, "·");
      }

      if (view.dropId === node.id && (view.dropPlace === "before" || view.dropPlace === "after")) {
        const y = view.dropPlace === "before" ? -box.height / 2 - 5 : box.height / 2 + 5;
        group.append(
          el("line", {
            class: "drop-line",
            x1: String(-box.width / 2),
            x2: String(box.width / 2),
            y1: String(y),
            y2: String(y),
          }),
        );
      }

      if (node.children.length > 0) {
        const twisty = el("text", {
          class: "twisty",
          x: String(-box.width / 2 + 8),
          y: "1",
          "text-anchor": "start",
          "dominant-baseline": "middle",
        });
        twisty.textContent = shown ? "−" : "+";
        group.append(twisty);
        const lang = uiLang();
        const hit = el("rect", {
          class: "twisty-hit",
          x: String(-box.width / 2 - 2),
          y: "-14",
          width: "28",
          height: "28",
          role: "button",
          "aria-label": shown
            ? lang === "de"
              ? "Zweig einklappen"
              : "Collapse branch"
            : lang === "de"
              ? "Zweig ausklappen"
              : "Expand branch",
        });
        group.append(hit);
      }

      if (shown) {
        for (const child of node.children) {
          if (layout.nodes.has(child.id)) draw(child);
        }
      }
    };

    draw(map.root);
  }
}
