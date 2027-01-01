import { applyNodeMeta } from "./model/due";
import { applyNext } from "./model/next";
import { isThemeId, type MapNode, type MindMap } from "./model/types";
import { toggleCollapsed } from "./model/tree";
import { assignMissingRootSides, layoutMap, type LayoutResult } from "./layout/layout";
import { measureNode } from "./render/measure";
import { MapView } from "./render/view";
import { fetchPublicMap, type PublicMap } from "./sync/api";
import { applyTheme, THEMES } from "./themes/themes";

function $(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node;
}

function asNode(raw: unknown): MapNode {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const children = Array.isArray(value.children) ? value.children.map(asNode) : [];
  const node: MapNode = {
    id: typeof value.id === "string" ? value.id : "node",
    text: typeof value.text === "string" ? value.text : "",
    done: Boolean(value.done),
    collapsed: Boolean(value.collapsed),
    children,
  };
  applyNodeMeta(node, value);
  applyNext(node, value.next);
  if (value.side === "left" || value.side === "right") node.side = value.side;
  return node;
}

function toMap(remote: PublicMap): MindMap {
  return {
    id: remote.slug,
    title: remote.title,
    theme: isThemeId(remote.theme) ? remote.theme : "light",
    hideDone: Boolean(remote.hideDone),
    root: asNode(remote.root),
    createdAt: remote.updatedAt,
    updatedAt: remote.updatedAt,
    version: remote.version,
    publishSlug: remote.slug,
  };
}

export async function startPublicMap(slug: string): Promise<void> {
  document.body.classList.add("public-map");
  $("public-bar").hidden = false;
  document.title = "todomaps";
  const canvas = $("canvas") as unknown as SVGSVGElement;
  const view = new MapView(canvas);
  const status = $("public-status");
  let map: MindMap | null = null;
  let layout: LayoutResult | null = null;
  let panX = 0;
  let panY = 0;
  let zoom = 1;
  let drag: { x: number; y: number; panX: number; panY: number } | null = null;

  const render = () => {
    if (!map) return;
    const theme = THEMES[map.theme];
    applyTheme(theme);
    assignMissingRootSides(map.root, (node) => measureNode(node, theme));
    layout = layoutMap(map.root, {
      hideDone: map.hideDone,
      measure: (node) => measureNode(node, theme),
    });
    const rect = canvas.getBoundingClientRect();
    if (panX === 0 && panY === 0) {
      panX = rect.width / 2;
      panY = rect.height / 2;
    }
    view.setTransform(panX, panY, zoom);
    view.render(map, layout, theme, {
      selectedId: null,
      dropId: null,
      panX,
      panY,
      zoom,
    });
  };

  const fit = () => {
    if (!layout) return;
    const rect = canvas.getBoundingClientRect();
    const pad = 80;
    const width = Math.max(1, layout.bounds.maxX - layout.bounds.minX);
    const height = Math.max(1, layout.bounds.maxY - layout.bounds.minY);
    zoom = Math.min(1.4, Math.max(0.35, Math.min((rect.width - pad * 2) / width, (rect.height - pad * 2) / height)));
    const cx = (layout.bounds.minX + layout.bounds.maxX) / 2;
    const cy = (layout.bounds.minY + layout.bounds.maxY) / 2;
    panX = rect.width / 2 - cx * zoom;
    panY = rect.height / 2 - cy * zoom + 12;
    view.setTransform(panX, panY, zoom);
  };

  const load = async (fitView: boolean) => {
    try {
      const remote = await fetchPublicMap(slug);
      if (!remote) {
        map = null;
        status.textContent = "This map is not published.";
        $("public-title").textContent = "Not published";
        return;
      }
      const next = toMap(remote);
      const changed = !map || map.version !== next.version || map.updatedAt !== next.updatedAt;
      map = next;
      document.title = `${map.title} · todomaps`;
      $("public-title").textContent = map.title;
      status.textContent = "Read-only · updates live";
      if (changed) {
        render();
        if (fitView) fit();
        canvas.classList.add("ready");
      }
    } catch {
      status.textContent = "Could not load this map.";
    }
  };

  canvas.addEventListener("pointerdown", (event) => {
    const target = event.target;
    if (
      target instanceof Element &&
      (target.classList.contains("twisty") || target.classList.contains("twisty-hit")) &&
      map
    ) {
      const group = target.closest("[data-id]");
      const id = group?.getAttribute("data-id");
      const node = id ? find(map.root, id) : null;
      if (node && layout) {
        const before = layout.nodes.get(node.id);
        const screen = before ? { x: panX + before.x * zoom, y: panY + before.y * zoom } : null;
        toggleCollapsed(node);
        render();
        const after = layout?.nodes.get(node.id);
        if (screen && after) {
          panX = screen.x - after.x * zoom;
          panY = screen.y - after.y * zoom;
          view.setTransform(panX, panY, zoom);
        }
        return;
      }
    }
    drag = { x: event.clientX, y: event.clientY, panX, panY };
    canvas.classList.add("panning");
  });
  window.addEventListener("pointermove", (event) => {
    if (!drag) return;
    panX = drag.panX + (event.clientX - drag.x);
    panY = drag.panY + (event.clientY - drag.y);
    view.setTransform(panX, panY, zoom);
  });
  window.addEventListener("pointerup", () => {
    drag = null;
    canvas.classList.remove("panning");
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const next = Math.min(2.5, Math.max(0.25, zoom * (event.deltaY < 0 ? 1.08 : 0.92)));
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      panX = x - ((x - panX) * next) / zoom;
      panY = y - ((y - panY) * next) / zoom;
      zoom = next;
      view.setTransform(panX, panY, zoom);
    },
    { passive: false },
  );
  window.addEventListener("resize", () => render());
  $("public-fit").addEventListener("click", () => fit());

  await load(true);
  window.setInterval(() => void load(false), 2500);
}

function find(node: MapNode, id: string): MapNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
