import { History } from "./model/history";
import { nowIso } from "./model/ids";
import { createStarterMap } from "./model/starter";
import { createTemplateMap, TEMPLATE_IDS, templateLabel, type TemplateId, type TemplateLang } from "./model/templates";
import {
  addChild,
  addSibling,
  cloneMap,
  cloneNode,
  createEmptyMap,
  deleteNode,
  findNode,
  findParent,
  flattenVisible,
  indentNode,
  isDescendant,
  isGroup,
  moveNode,
  outdentNode,
  renameNode,
  reorderSibling,
  searchNodes,
  setRootSide,
  toggleCollapsed,
  toggleDone,
  type DropPlace,
} from "./model/tree";
import {
  collectDueTasks,
  localDate,
  normalizeTree,
  revealNode,
  setDue,
  setNote,
  setPriority,
  type DueRange,
} from "./model/due";
import { collectNextActions, normalizeNext, setNextAction, suggestNextSibling } from "./model/next";
import {
  buildFocus,
  focusHint,
  readFocusMode,
  writeFocusMode,
  type FocusMode,
  type FocusView,
} from "./model/focus";
import {
  assignInboxTask,
  captureTask,
  createInboxMap,
  isInbox,
  mergeInboxMaps,
  listInboxBranches,
  openInboxTasks,
  suggestBranch,
  workMaps,
  type InboxBranch,
} from "./model/inbox";
import {
  collectReviewBranches,
  defaultPostponeDate,
  laterReview,
  postponeBranch,
  reviewReminderDue,
  stampChangedNodes,
  type ReviewBranch,
} from "./model/review";
import { isThemeId, type MapNode, type MindMap, type Priority, type ThemeId } from "./model/types";
import { assignMissingRootSides, layoutMap, type LayoutResult } from "./layout/layout";
import { freemindToMap } from "./io/freemind";
import { jsonToMap, mapToJson } from "./io/jsonfmt";
import { mapToMarkdown, markdownToMap } from "./io/markdown";
import { mapToOpml, opmlToMap } from "./io/opml";
import { xmindToMap } from "./io/xmind";
import { migratePocStorage, readPocLocalStorage } from "./io/migrate";
import { measureNode } from "./render/measure";
import { MapView } from "./render/view";
import { visibleKey, visibleNodeIds } from "./render/visible";
import { MapStore, type TrashEntry } from "./storage/db";
import { customThemesAllowed, premiumBadgeVisible, type Entitlements } from "./sync/entitlements";
import { magicLinkStatus } from "./sync/magic-status";
import {
  downloadAccountExport,
  downloadMaps,
  loadSession,
  mergeRemote,
  overwriteRemote,
  pushMap,
  removeAccount,
  removeRemoteMap,
  sendMagicLink,
  signOut,
  SyncConflict,
  uploadLocalMaps,
} from "./sync/session";
import { ensureMapUuid, remoteToMap } from "./sync/maps";
import {
  createCalendar,
  createToken,
  completeReview,
  fetchCalendar,
  fetchEntitlements,
  fetchReview,
  getRemoteMap,
  listMapVersions,
  listRemoteTrash,
  restoreRemoteTrash,
  listTokens,
  publishRemoteMap,
  revokeCalendar,
  revokeToken,
  unpublishRemoteMap,
  type CreatedCalendar,
  type MeResponse,
  type TokenView,
} from "./sync/api";
import { applyTheme, THEMES, themeList } from "./themes/themes";
import { bindInstall } from "./pwa";
import { applyToolbarLanguage, bindToolbarMenus, uiLang } from "./ui/menus";
import {
  applyShortcutHints,
  decorateMenuItem,
  focusShortcut,
  matchesShortcut,
  menuShortcut,
  renderShortcutHelp,
  setMenuLabel,
  shortcutHint,
  withShortcut,
} from "./ui/shortcuts";

interface Camera {
  panX: number;
  panY: number;
  zoom: number;
}

function $(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node;
}

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export class App {
  private readonly store = new MapStore();
  private readonly history = new History();
  private readonly view: MapView;
  private maps: MindMap[] = [];
  private map: MindMap | null = null;
  private layout: LayoutResult | null = null;
  private selectedId: string | null = null;
  private dropId: string | null = null;
  private dropPlaceHint: DropPlace | null = null;
  private focusMapId: string | null = null;
  private focusMode: FocusMode = "all";
  private focusHold = new Set<string>();
  private focusView: FocusView | null = null;
  private camera: Camera = { panX: 0, panY: 0, zoom: 1 };
  private saveTimer = 0;
  private editing = false;
  private renamingMap = false;
  private session: MeResponse | null = null;
  private entitlements: Entitlements | null = null;
  private syncing = false;
  private clean = true;
  private conflict: { local: MindMap; server: MindMap } | null = null;
  private lastReviewAt: string | null = null;
  private reviewBranches: ReviewBranch[] = [];
  private reviewIndex = 0;
  private reviewReminderDismissed = false;
  private reviewDateStored = false;
  private filingNodeId: string | null = null;
  private inboxDragId: string | null = null;
  private activityBaseline: MindMap | null = null;
  private drag:
    | { kind: "pan"; x: number; y: number; panX: number; panY: number }
    | { kind: "node"; id: string; x: number; y: number; moved: boolean }
    | null = null;
  private pinch: { dist: number; zoom: number } | null = null;
  private lastTap: { id: string; at: number } | null = null;
  private lastCheckboxAt = 0;
  private visibleStamp = "";
  private visibleTimer = 0;

  constructor() {
    this.view = new MapView($("canvas") as unknown as SVGSVGElement);
  }

  async start(): Promise<void> {
    this.bindUi();
    try {
      await this.bootstrap();
      await this.store.purgeTrash();
    } catch {
      this.maps = [];
      this.map = null;
    }
    this.syncEmptyState();
    if (this.map) {
      this.render();
      this.fit();
      this.frameForTouch();
    }
    this.renderReviewReminder();
    void this.openLinkedNode();
    $("canvas").classList.add("ready");
    $("canvas").focus();
    window.setInterval(() => void this.pullRemote(), 2500);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void this.pullRemote();
    });
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker.register("/sw.js");
    }
    void this.refreshSession(true)
      .then(() => {
        this.syncEmptyState();
        if (this.map) this.render();
        void this.openLinkedNode();
      })
      .catch(() => undefined);
  }

  private async bootstrap(): Promise<void> {
    const meta = await this.store.getMeta();
    let maps = (await this.store.listMaps()).filter((item) => item?.root && typeof item.root.id === "string");
    for (const item of maps) normalizeTree(item.root);
    if (!meta.migratedPoc) {
      const poc = readPocLocalStorage();
      if (poc && maps.length === 0) {
        const migrated = migratePocStorage(poc);
        if (migrated.maps.length > 0) {
          await this.store.putMaps(migrated.maps);
          maps = migrated.maps;
          meta.activeMapId = migrated.activeMapId;
        }
      }
      meta.migratedPoc = true;
    }
    if (workMaps(maps).length === 0) {
      const starter = createStarterMap(uiLang());
      await this.store.putMap(starter);
      maps = [...maps, starter];
      meta.activeMapId = starter.id;
    }
    for (const item of maps) normalizeTree(item.root);
    this.maps = maps;
    const normal = workMaps(maps);
    const active = normal.find((item) => item.id === meta.activeMapId) ?? normal[0];
    if (!active) {
      this.map = null;
      this.selectedId = null;
      await this.store.setMeta(meta);
      this.fillThemeSelect();
      this.fillMapSelect();
      return;
    }
    this.map = cloneMap(active);
    this.selectedId = this.map.root.id;
    this.lastReviewAt = meta.lastReviewAt ?? null;
    this.activityBaseline = cloneMap(this.map);
    meta.activeMapId = this.map.id;
    await this.store.setMeta(meta);
    this.fillThemeSelect();
    this.fillMapSelect();
  }

  private bindUi(): void {
    applyToolbarLanguage();
    applyShortcutHints();
    bindToolbarMenus();
    $("hint").textContent = shortcutHint(uiLang());
    const helpList = $("help").querySelector("dl");
    if (helpList) renderShortcutHelp(helpList, uiLang());
    const helpHeading = $("help").querySelector("h1");
    if (helpHeading) helpHeading.textContent = uiLang() === "de" ? "Tastatur" : "Keyboard";
    $("map-add").addEventListener("click", () => this.toggleNewMap(true));
    $("empty-new").addEventListener("click", () => this.toggleNewMap(true));
    $("new-map-close").addEventListener("click", () => this.toggleNewMap(false));
    $("new-map").addEventListener("click", (event) => {
      if (event.target === $("new-map")) this.toggleNewMap(false);
    });
    $("new-map-lang").addEventListener("change", () => this.renderTemplateChoices());
    ($("new-map-lang") as HTMLSelectElement).value = navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
    this.renderTemplateChoices();
    $("map-rename").addEventListener("click", () => this.beginMapRename());
    $("map-delete").addEventListener("click", () => void this.deleteCurrentMap());
    $("undo-btn").addEventListener("click", () => this.undo());
    $("redo-btn").addEventListener("click", () => this.redo());
    $("trash-btn").addEventListener("click", () => void this.toggleTrash(true));
    $("trash-close").addEventListener("click", () => void this.toggleTrash(false));
    $("trash").addEventListener("click", (event) => {
      if (event.target === $("trash")) void this.toggleTrash(false);
    });
    $("map-select").addEventListener("change", (event) => {
      const id = (event.target as HTMLSelectElement).value;
      void this.switchMap(id);
    });
    $("theme-select").addEventListener("change", (event) => {
      const value = (event.target as HTMLSelectElement).value;
      if (isThemeId(value)) this.setTheme(value);
    });
    $("hide-done").addEventListener("click", () => this.toggleHideDone());
    $("due-today").addEventListener("click", () => this.toggleDue("today"));
    $("due-week").addEventListener("click", () => this.toggleDue("week"));
    $("next-view").addEventListener("click", () => this.toggleNextActions(true));
    for (const button of $("focus-modes").querySelectorAll<HTMLButtonElement>("[data-mode]")) {
      button.addEventListener("click", () => this.setFocusMode(button.dataset.mode as FocusMode));
    }
    $("focus-modes").addEventListener("keydown", (event) => this.onFocusKey(event));
    $("review-view").addEventListener("click", () => this.openReview());
    $("inbox-view").addEventListener("click", () => void this.toggleInbox(Boolean($("inbox").hidden)));
    $("inbox-close").addEventListener("click", () => void this.toggleInbox(false));
    $("inbox-search").addEventListener("input", () => this.renderInboxBranches());
    $("inbox-suggest-use").addEventListener("click", () => void this.fileInboxOnSuggestion());
    $("capture-input").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.saveCapture();
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.closeCapture();
      }
    });
    $("canvas").addEventListener("dragover", (event) => {
      if (!this.inboxDragId) return;
      event.preventDefault();
    });
    $("canvas").addEventListener("drop", (event) => {
      if (!this.inboxDragId) return;
      event.preventDefault();
      const node = (event.target as Element | null)?.closest?.(".node");
      const nodeId = node?.getAttribute("data-id");
      const taskId = this.inboxDragId;
      this.inboxDragId = null;
      if (nodeId && taskId) void this.fileInboxTask(taskId, nodeId);
    });
    $("review-close").addEventListener("click", () => this.closeReview());
    $("review").addEventListener("click", (event) => {
      if (event.target === $("review")) this.closeReview();
    });
    $("review-continue").addEventListener("click", () => void this.continueReview());
    $("review-postpone").addEventListener("click", () => void this.postponeReview());
    $("review-delete").addEventListener("click", () => void this.deleteReviewBranch());
    $("review-reminder-start").addEventListener("click", () => this.openReview());
    $("review-reminder-dismiss").addEventListener("click", () => {
      this.reviewReminderDismissed = true;
      $("review-reminder").hidden = true;
    });
    $("next-close").addEventListener("click", () => this.toggleNextActions(false));
    $("next-actions").addEventListener("click", (event) => {
      if (event.target === $("next-actions")) this.toggleNextActions(false);
    });
    $("next-hint-accept").addEventListener("click", () => this.acceptNextHint());
    $("next-hint-dismiss").addEventListener("click", () => this.hideNextHint());
    $("due-close").addEventListener("click", () => this.toggleDue(null));
    $("due").addEventListener("click", (event) => {
      if (event.target === $("due")) this.toggleDue(null);
    });
    $("details-btn").addEventListener("click", () => {
      if ($("details").hidden) {
        if (this.selectedId) this.openDetailsFor(this.selectedId);
      } else {
        this.toggleDetails(false);
      }
    });
    $("details-close").addEventListener("click", () => this.toggleDetails(false));
    $("detail-due").addEventListener("change", () => this.commitDetails());
    $("detail-time").addEventListener("change", () => this.commitDetails());
    $("detail-priority").addEventListener("change", () => this.commitDetails());
    $("detail-note").addEventListener("focus", () => this.snapshot());
    $("detail-note").addEventListener("input", () => this.commitNote());
    $("detail-text").addEventListener("focus", () => this.snapshot());
    $("detail-text").addEventListener("input", () => this.commitDetailText());
    $("detail-text").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.commitDetailText();
        this.toggleDetails(false);
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.toggleDetails(false);
      }
      event.stopPropagation();
    });
    $("detail-clear-due").addEventListener("click", () => this.clearDue());
    $("fit-view").addEventListener("click", () => this.fit());
    $("export-json").addEventListener("click", () => this.exportJson());
    $("export-opml").addEventListener("click", () => this.exportOpml());
    $("export-md").addEventListener("click", () => this.exportMarkdown());
    $("import-file").addEventListener("click", () => ($("file-input") as HTMLInputElement).click());
    $("file-input").addEventListener("change", (event) => void this.importFile(event));
    $("publish-btn").addEventListener("click", () => this.togglePublish(true));
    $("publish-copy-link").addEventListener("click", () => {
      if (this.map?.publishSlug) void this.copyPublishUrl();
      else this.togglePublish(true);
    });
    $("publish-close").addEventListener("click", () => this.togglePublish(false));
    $("publish").addEventListener("click", (event) => {
      if (event.target === $("publish")) this.togglePublish(false);
    });
    $("publish-create").addEventListener("click", () => void this.publishCurrent());
    $("publish-copy").addEventListener("click", () => void this.copyPublishUrl());
    $("publish-open").addEventListener("click", () => this.openPublishUrl());
    $("publish-retract").addEventListener("click", () => void this.retractCurrent());
    $("account-btn").addEventListener("click", () => this.toggleAccount(true));
    $("account-close").addEventListener("click", () => this.toggleAccount(false));
    $("account").addEventListener("click", (event) => {
      if (event.target === $("account")) this.toggleAccount(false);
    });
    $("magic-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.submitMagicLink();
    });
    $("account-logout").addEventListener("click", () => void this.logoutAccount());
    $("account-export").addEventListener("click", () => void this.exportAccountData());
    $("account-delete").addEventListener("click", () => void this.deleteSignedInAccount());
    $("token-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.createApiToken();
    });
    $("calendar-create").addEventListener("click", () => void this.createCalendarFeed());
    $("calendar-copy").addEventListener("click", () => void this.copyCalendarLink());
    $("calendar-revoke").addEventListener("click", () => void this.revokeCalendarFeed());
    $("conflict-local").addEventListener("click", () => void this.resolveConflict("local"));
    $("conflict-server").addEventListener("click", () => void this.resolveConflict("server"));
    $("help-btn").addEventListener("click", () => this.toggleHelp(true));
    bindInstall($("install-btn") as HTMLButtonElement);
    $("touch-child").addEventListener("click", () => this.addChildToSelection());
    $("touch-sibling").addEventListener("click", () => this.addSiblingToSelection());
    $("touch-edit").addEventListener("click", () => this.editSelection());
    $("touch-done").addEventListener("click", () => this.toggleSelectionDone());
    $("help-close").addEventListener("click", () => this.toggleHelp(false));
    $("help").addEventListener("click", (event) => {
      if (event.target === $("help")) this.toggleHelp(false);
    });

    const canvas = $("canvas");
    canvas.addEventListener("pointerdown", (event) => this.onPointerDown(event as PointerEvent));
    window.addEventListener("pointermove", (event) => this.onPointerMove(event));
    window.addEventListener("pointerup", (event) => this.onPointerUp(event));
    canvas.addEventListener("wheel", (event) => this.onWheel(event as WheelEvent), { passive: false });
    canvas.addEventListener("dblclick", (event) => this.onDoubleClick(event as MouseEvent));
    canvas.addEventListener("contextmenu", (event) => this.onContextMenu(event as MouseEvent));
    $("node-menu").addEventListener("click", (event) => this.onNodeMenuClick(event));
    $("node-menu").addEventListener("keydown", (event) => this.onNodeMenuKey(event));
    window.addEventListener("pointerdown", (event) => {
      if (!(event.target instanceof Node) || !$("node-menu").contains(event.target)) this.closeNodeMenu();
    });
    canvas.addEventListener("touchstart", (event) => this.onTouchStart(event as TouchEvent), { passive: false });
    canvas.addEventListener("touchmove", (event) => this.onTouchMove(event as TouchEvent), { passive: false });
    canvas.addEventListener("touchend", () => {
      this.pinch = null;
    });

    window.addEventListener("keydown", (event) => this.onKey(event));
    window.addEventListener("resize", () => this.render());

    const editor = $("node-editor") as HTMLInputElement;
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.commitEdit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.cancelEdit();
      }
      event.stopPropagation();
    });
    editor.addEventListener("blur", () => {
      if (this.editing) this.commitEdit();
    });

    const searchInput = $("search-input") as HTMLInputElement;
    searchInput.addEventListener("input", () => this.updateSearch());
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.toggleSearch(false);
      if (event.key === "Enter") {
        const first = $("search-results").querySelector("li");
        if (first instanceof HTMLElement) first.click();
      }
    });
  }

  private fillThemeSelect(): void {
    const select = $("theme-select") as HTMLSelectElement;
    select.replaceChildren();
    const custom = customThemesAllowed(this.entitlements);
    for (const theme of themeList()) {
      if (!custom && theme.id !== "light" && theme.id !== "dark") continue;
      const option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.label;
      select.append(option);
    }
  }

  private fillMapSelect(): void {
    const select = $("map-select") as HTMLSelectElement;
    select.replaceChildren();
    for (const map of workMaps(this.maps)) {
      const option = document.createElement("option");
      option.value = map.id;
      option.textContent = map.title;
      select.append(option);
    }
    if (this.map) select.value = this.map.id;
    ($("map-delete") as HTMLButtonElement).disabled = workMaps(this.maps).length <= 1;
    this.renderInboxButton();
    this.syncEmptyState();
    const hideDone = $("hide-done") as HTMLButtonElement;
    if (uiLang() === "de") setMenuLabel(hideDone, this.map?.hideDone ? "Erledigte zeigen" : "Erledigte ausblenden");
    else setMenuLabel(hideDone, this.map?.hideDone ? "Show done" : "Hide done");
    if (this.map) ($("theme-select") as HTMLSelectElement).value = this.map.theme;
    ($("undo-btn") as HTMLButtonElement).disabled = !this.history.canUndo;
    ($("redo-btn") as HTMLButtonElement).disabled = !this.history.canRedo;
  }

  private currentTheme() {
    return THEMES[this.map?.theme ?? "light"];
  }

  private snapshot(): void {
    if (this.map) this.history.push(this.map);
  }

  private touch(): void {
    if (!this.map) return;
    if (this.activityBaseline && this.activityBaseline.id === this.map.id) {
      stampChangedNodes(this.activityBaseline.root, this.map.root, nowIso());
    }
    normalizeNext(this.map.root);
    this.clean = false;
    this.map.updatedAt = nowIso();
    this.activityBaseline = cloneMap(this.map);
    this.scheduleSave();
    this.fillMapSelect();
    this.render();
    this.renderReviewReminder();
  }

  private scheduleSave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.persist(), 120);
  }

  private async persist(): Promise<void> {
    if (!this.map) return;
    await this.store.putMap(this.map);
    const index = this.maps.findIndex((item) => item.id === this.map!.id);
    if (index >= 0) this.maps[index] = cloneMap(this.map);
    const meta = await this.store.getMeta();
    meta.activeMapId = this.map.id;
    await this.store.setMeta(meta);
    if (this.session?.authenticated) await this.syncCurrentMap();
  }

  private render(): void {
    if (!this.map) return;
    if (this.focusMapId !== this.map.id) {
      this.focusMapId = this.map.id;
      this.focusMode = readFocusMode(this.map.id);
      this.focusHold.clear();
    }
    const theme = this.currentTheme();
    applyTheme(theme);
    if (assignMissingRootSides(this.map.root, (node) => measureNode(node, theme))) {
      this.scheduleSave();
    }
    this.focusView = buildFocus(this.map, this.focusMode, localDate(), this.focusHold);
    this.renderFocusBar();
    document.documentElement.style.setProperty("--toolbar-h", `${$("toolbar").offsetHeight}px`);
    this.layout = layoutMap(this.map.root, {
      hideDone: this.map.hideDone,
      measure: (node) => measureNode(node, theme),
      expanded: this.focusView.expand,
    });
    const canvas = $("canvas");
    const rect = canvas.getBoundingClientRect();
    if (this.camera.panX === 0 && this.camera.panY === 0) {
      this.camera.panX = rect.width / 2;
      this.camera.panY = rect.height / 2;
    }
    this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
    this.view.render(this.map, this.layout, theme, {
      selectedId: this.selectedId,
      dropId: this.dropId,
      dropPlace: this.dropPlaceHint,
      panX: this.camera.panX,
      panY: this.camera.panY,
      zoom: this.camera.zoom,
      visibleIds: this.currentVisible(),
      expanded: this.focusView.expand,
      focusActive: this.focusMode !== "all" && this.focusView.matches.size > 0,
      focusMatches: this.focusView.matches,
      focusPath: this.focusView.path,
    });
    this.visibleStamp = visibleKey(this.currentVisible());
    if (this.editing) this.positionEditor();
    this.syncDetails();
  }

  private currentVisible(): Set<string> | undefined {
    if (!this.layout) return undefined;
    const rect = $("canvas").getBoundingClientRect();
    return visibleNodeIds(this.layout, this.camera.panX, this.camera.panY, this.camera.zoom, rect.width, rect.height);
  }

  private refreshVisible(): void {
    const next = visibleKey(this.currentVisible());
    if (next !== this.visibleStamp) this.render();
  }

  private fit(): void {
    if (!this.layout) return;
    const canvas = $("canvas");
    const rect = canvas.getBoundingClientRect();
    const pad = 80;
    const width = Math.max(1, this.layout.bounds.maxX - this.layout.bounds.minX);
    const height = Math.max(1, this.layout.bounds.maxY - this.layout.bounds.minY);
    const zoom = Math.min(1.4, Math.max(0.35, Math.min((rect.width - pad * 2) / width, (rect.height - pad * 2) / height)));
    const cx = (this.layout.bounds.minX + this.layout.bounds.maxX) / 2;
    const cy = (this.layout.bounds.minY + this.layout.bounds.maxY) / 2;
    this.camera.zoom = zoom;
    this.camera.panX = rect.width / 2 - cx * zoom;
    this.camera.panY = rect.height / 2 - cy * zoom + 12;
    this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
    this.refreshVisible();
  }

  private frameForTouch(): void {
    if (!this.map || window.innerWidth > 820 || this.camera.zoom >= 1) return;
    this.camera.zoom = 1;
    this.panTo(this.selectedId ?? this.map.root.id);
  }

  private nodeFromEvent(target: EventTarget | null): string | null {
    if (!(target instanceof Element)) return null;
    const group = target.closest("[data-id]");
    return group?.getAttribute("data-id") ?? null;
  }

  private onPointerDown(event: PointerEvent): void {
    if (this.editing) this.commitEdit();
    $("canvas").focus();
    const id = this.nodeFromEvent(event.target);
    if (id) {
      this.selectedId = id;
      const target = event.target;
      if (
        target instanceof Element &&
        (target.classList.contains("checkbox") || target.classList.contains("checkbox-hit")) &&
        this.map
      ) {
        const node = findNode(this.map.root, id);
        if (node) {
          this.markDone(node);
          this.lastCheckboxAt = Date.now();
          return;
        }
      }
      if (
        target instanceof Element &&
        (target.classList.contains("twisty") || target.classList.contains("twisty-hit")) &&
        this.map
      ) {
        const node = findNode(this.map.root, id);
        if (node) {
          this.toggleGroup(node);
          return;
        }
      }
      this.drag = { kind: "node", id, x: event.clientX, y: event.clientY, moved: false };
      this.render();
    } else {
      this.drag = {
        kind: "pan",
        x: event.clientX,
        y: event.clientY,
        panX: this.camera.panX,
        panY: this.camera.panY,
      };
      $("canvas").classList.add("panning");
    }
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.pinch || !this.drag) return;
    if (this.drag.kind === "pan") {
      this.camera.panX = this.drag.panX + (event.clientX - this.drag.x);
      this.camera.panY = this.drag.panY + (event.clientY - this.drag.y);
      this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
      return;
    }
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    if (Math.hypot(dx, dy) > 5) this.drag.moved = true;
    if (this.drag.moved) {
      const over = document.elementFromPoint(event.clientX, event.clientY);
      const id = this.nodeFromEvent(over);
      const blocked =
        Boolean(id && this.map && (id === this.drag.id || isDescendant(this.map.root, this.drag.id, id)));
      this.dropId = id && !blocked ? id : null;
      this.dropPlaceHint = this.dropId ? this.dropPlace(event.clientX, event.clientY, this.dropId) : null;
      this.render();
    }
  }

  private onPointerUp(event: PointerEvent): void {
    $("canvas").classList.remove("panning");
    if (!this.drag) return;
    if (this.drag.kind === "node" && this.drag.moved && this.map) {
      this.finishDrop(event.clientX, event.clientY, this.drag.id);
    }
    const tapped = this.drag?.kind === "node" && !this.drag.moved ? this.drag.id : null;
    this.drag = null;
    this.dropId = null;
    this.dropPlaceHint = null;
    this.render();
    if (tapped) {
      const now = Date.now();
      if (this.lastTap && this.lastTap.id === tapped && now - this.lastTap.at < 400) {
        this.lastTap = null;
        this.openDetailsFor(tapped);
      } else {
        this.lastTap = { id: tapped, at: now };
      }
    }
  }

  private addChildToSelection(): void {
    if (!this.map || !this.selectedId) return;
    const node = findNode(this.map.root, this.selectedId);
    if (!node) return;
    this.snapshot();
    const child = addChild(node);
    this.selectedId = child.id;
    this.touch();
    this.panTo(child.id);
    this.beginEdit(child.id);
  }

  private addSiblingToSelection(): void {
    if (!this.map || !this.selectedId) return;
    this.snapshot();
    const sibling = addSibling(this.map.root, this.selectedId);
    if (!sibling) {
      this.history.discard();
      return;
    }
    this.selectedId = sibling.id;
    this.touch();
    this.panTo(sibling.id);
    this.beginEdit(sibling.id);
  }

  private editSelection(): void {
    if (this.selectedId) this.openDetailsFor(this.selectedId);
  }

  private toggleSelectionDone(): void {
    if (!this.map || !this.selectedId) return;
    const node = findNode(this.map.root, this.selectedId);
    if (!node) return;
    this.markDone(node);
  }

  private dropPlace(clientX: number, clientY: number, targetId: string): DropPlace {
    const box = this.layout?.nodes.get(targetId);
    if (!box || !this.map) return "child";
    if (targetId === this.map.root.id) return "child";
    const world = this.view.clientToWorld(clientX, clientY, this.camera.panX, this.camera.panY, this.camera.zoom);
    const top = box.y - box.height / 2;
    const bottom = box.y + box.height / 2;
    if (world.y < top + box.height * 0.28) return "before";
    if (world.y > bottom - box.height * 0.28) return "after";
    return "child";
  }

  private finishDrop(clientX: number, clientY: number, nodeId: string): void {
    if (!this.map) return;
    const parent = findParent(this.map.root, nodeId);
    const world = this.view.clientToWorld(clientX, clientY, this.camera.panX, this.camera.panY, this.camera.zoom);
    if (this.dropId) {
      const place = this.dropPlace(clientX, clientY, this.dropId);
      if (this.dropId === this.map.root.id && parent?.id === this.map.root.id) {
        const side = world.x < 0 ? "left" : "right";
        this.snapshot();
        const moved = setRootSide(this.map.root, nodeId, side);
        if (!moved) this.history.discard();
        else this.selectedId = nodeId;
        this.touch();
        return;
      }
      this.snapshot();
      const moved = moveNode(this.map.root, nodeId, this.dropId, place);
      if (!moved) this.history.discard();
      else this.selectedId = nodeId;
      this.touch();
      return;
    }
    if (parent?.id === this.map.root.id) {
      const side = world.x < 0 ? "left" : "right";
      this.snapshot();
      const moved = setRootSide(this.map.root, nodeId, side);
      if (!moved) this.history.discard();
      else this.selectedId = nodeId;
      this.touch();
    }
  }

  private toggleGroup(node: MapNode): void {
    const before = this.layout?.nodes.get(node.id);
    const screen = before
      ? {
          x: this.camera.panX + before.x * this.camera.zoom,
          y: this.camera.panY + before.y * this.camera.zoom,
        }
      : null;
    const temporary =
      this.focusMode !== "all" &&
      node.collapsed &&
      Boolean(this.focusView?.expand.has(node.id) || this.focusHold.has(node.id));
    if (temporary) {
      if (this.focusHold.has(node.id)) this.focusHold.delete(node.id);
      else this.focusHold.add(node.id);
      this.render();
    } else {
      this.snapshot();
      toggleCollapsed(node);
      this.touch();
    }
    if (!screen) return;
    const after = this.layout?.nodes.get(node.id);
    if (!after) return;
    this.camera.panX = screen.x - after.x * this.camera.zoom;
    this.camera.panY = screen.y - after.y * this.camera.zoom;
    this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
    this.refreshVisible();
  }

  private openDetailsFor(id: string): void {
    this.selectedId = id;
    this.toggleDetails(true);
    const node = this.map ? findNode(this.map.root, id) : null;
    const input = $("detail-text") as HTMLInputElement;
    if (node) input.value = node.text;
    input.focus();
    input.select();
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
    const next = Math.min(2.4, Math.max(0.3, this.camera.zoom * factor));
    const rect = $("canvas").getBoundingClientRect();
    const cx = event.clientX - rect.left;
    const cy = event.clientY - rect.top;
    const wx = (cx - this.camera.panX) / this.camera.zoom;
    const wy = (cy - this.camera.panY) / this.camera.zoom;
    this.camera.zoom = next;
    this.camera.panX = cx - wx * next;
    this.camera.panY = cy - wy * next;
    this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
    window.clearTimeout(this.visibleTimer);
    this.visibleTimer = window.setTimeout(() => this.refreshVisible(), 80);
    if (this.editing) this.positionEditor();
  }

  private onDoubleClick(event: MouseEvent): void {
    if (Date.now() - this.lastCheckboxAt < 500) return;
    const target = event.target;
    if (target instanceof Element && (target.classList.contains("checkbox") || target.classList.contains("checkbox-hit"))) {
      return;
    }
    const id = this.nodeFromEvent(event.target);
    if (id) this.openDetailsFor(id);
  }

  private onTouchStart(event: TouchEvent): void {
    if (event.touches.length === 2) {
      event.preventDefault();
      this.drag = null;
      $("canvas").classList.remove("panning");
      const a = event.touches[0]!;
      const b = event.touches[1]!;
      this.pinch = { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom: this.camera.zoom };
    }
  }

  private onTouchMove(event: TouchEvent): void {
    if (event.touches.length === 2 && this.pinch) {
      event.preventDefault();
      const a = event.touches[0]!;
      const b = event.touches[1]!;
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      this.camera.zoom = Math.min(2.4, Math.max(0.3, this.pinch.zoom * (dist / this.pinch.dist)));
      this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
      window.clearTimeout(this.visibleTimer);
      this.visibleTimer = window.setTimeout(() => this.refreshVisible(), 80);
    }
  }

  private onKey(event: KeyboardEvent): void {
    const target = event.target;
    const typingInField =
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
    if (this.editing) return;
    const focusKeys: { id: "focus-all" | "focus-today" | "focus-week" | "focus-next"; mode: FocusMode }[] = [
      { id: "focus-all", mode: "all" },
      { id: "focus-today", mode: "today" },
      { id: "focus-week", mode: "week" },
      { id: "focus-next", mode: "next" },
    ];
    const focusHit = typingInField ? undefined : focusKeys.find((item) => matchesShortcut(event, item.id));
    if (focusHit) {
      event.preventDefault();
      this.setFocusMode(focusHit.mode);
      return;
    }
    if (!typingInField && matchesShortcut(event, "capture")) {
      event.preventDefault();
      this.openCapture();
      return;
    }
    if (!$("capture").hidden && event.key === "Escape") {
      this.closeCapture();
      return;
    }
    if (!$("inbox").hidden && event.key === "Escape" && !typingInField) {
      void this.toggleInbox(false);
      return;
    }
    if (!$("search").hidden) {
      if (event.key === "Escape") this.toggleSearch(false);
      if (matchesShortcut(event, "search")) event.preventDefault();
      return;
    }
    if (!$("node-menu").hidden && event.key === "Escape") {
      this.closeNodeMenu();
      return;
    }
    if (!$("due").hidden) {
      if (event.key === "Escape") this.toggleDue(null);
      return;
    }
    if (!$("next-actions").hidden) {
      if (event.key === "Escape") this.toggleNextActions(false);
      return;
    }
    if (!$("review").hidden) {
      if (event.key === "Escape") this.closeReview();
      return;
    }
    if (!$("trash").hidden) {
      if (event.key === "Escape") void this.toggleTrash(false);
      return;
    }
    if (!$("help").hidden) {
      if (event.key === "Escape" || matchesShortcut(event, "help")) this.toggleHelp(false);
      return;
    }
    if (!$("account").hidden) {
      if (event.key === "Escape") this.toggleAccount(false);
      return;
    }
    if (!$("publish").hidden) {
      if (event.key === "Escape") this.togglePublish(false);
      return;
    }
    if (!$("conflict").hidden) return;
    if (typingInField && target !== $("canvas")) return;
    if (!$("details").hidden && event.key === "Escape") {
      this.toggleDetails(false);
      return;
    }

    const meta = event.ctrlKey || event.metaKey;
    if (matchesShortcut(event, "undo")) {
      event.preventDefault();
      this.undo();
      return;
    }
    if (matchesShortcut(event, "redo")) {
      event.preventDefault();
      this.redo();
      return;
    }
    if (matchesShortcut(event, "search")) {
      event.preventDefault();
      this.toggleSearch(true);
      return;
    }
    if (event.key === "Escape") this.closeNodeMenu();
    if (matchesShortcut(event, "help")) {
      event.preventDefault();
      this.toggleHelp(true);
      return;
    }
    if (!this.map || !this.selectedId) return;
    const node = findNode(this.map.root, this.selectedId);
    if (!node) return;

    if (matchesShortcut(event, "add-child")) {
      event.preventDefault();
      this.snapshot();
      const child = addChild(node);
      this.selectedId = child.id;
      this.touch();
      this.beginEdit(child.id);
      return;
    }
    if (matchesShortcut(event, "add-sibling")) {
      event.preventDefault();
      this.snapshot();
      const sibling = addSibling(this.map.root, node.id);
      if (sibling) {
        this.selectedId = sibling.id;
        this.touch();
        this.beginEdit(sibling.id);
      }
      return;
    }
    if (matchesShortcut(event, "toggle-done")) {
      event.preventDefault();
      this.markDone(node);
      return;
    }
    if (matchesShortcut(event, "next-action")) {
      event.preventDefault();
      this.toggleNextAction(node);
      return;
    }
    if (matchesShortcut(event, "rename")) {
      event.preventDefault();
      this.beginEdit(node.id);
      return;
    }
    if (matchesShortcut(event, "delete")) {
      if (node.id === this.map.root.id) return;
      event.preventDefault();
      this.snapshot();
      void this.trashNode(node);
      return;
    }
    if (matchesShortcut(event, "collapse") || matchesShortcut(event, "expand")) {
      if (isGroup(node)) {
        event.preventDefault();
        const shown = !node.collapsed || Boolean(this.focusView?.expand.has(node.id));
        const collapse = matchesShortcut(event, "collapse") && shown;
        const expand = matchesShortcut(event, "expand") && !shown;
        if (collapse || expand) this.toggleGroup(node);
      }
      return;
    }
    if (matchesShortcut(event, "reorder") || matchesShortcut(event, "indent")) {
      event.preventDefault();
      this.moveSelection(event.key);
      return;
    }
    if (matchesShortcut(event, "move-selection")) {
      event.preventDefault();
      this.navigate(event.key);
      return;
    }
    if (event.key.length === 1 && !meta && !event.altKey) {
      event.preventDefault();
      this.beginEdit(node.id, false, event.key);
    }
  }

  private moveSelection(key: string): void {
    if (!this.map || !this.selectedId) return;
    const side = this.layout?.nodes.get(this.selectedId)?.side ?? "right";
    this.snapshot();
    let moved = false;
    if (key === "ArrowUp") moved = reorderSibling(this.map.root, this.selectedId, -1);
    else if (key === "ArrowDown") moved = reorderSibling(this.map.root, this.selectedId, 1);
    else if (key === "ArrowRight") {
      moved = side === "left" ? outdentNode(this.map.root, this.selectedId) : indentNode(this.map.root, this.selectedId);
    } else if (key === "ArrowLeft") {
      moved = side === "left" ? indentNode(this.map.root, this.selectedId) : outdentNode(this.map.root, this.selectedId);
    }
    if (!moved) this.history.discard();
    else this.touch();
  }

  private navigate(key: string): void {
    if (!this.map || !this.selectedId || !this.layout) return;
    const current = this.layout.nodes.get(this.selectedId);
    if (!current) return;
    const visible = flattenVisible(this.map.root, this.map.hideDone, this.focusView?.expand)
      .map((node) => this.layout!.nodes.get(node.id))
      .filter((box): box is NonNullable<typeof box> => Boolean(box));

    if (key === "ArrowUp" || key === "ArrowDown") {
      const parent = findParent(this.map.root, this.selectedId);
      const siblings = parent
        ? parent.children.filter((child) => this.layout!.nodes.has(child.id))
        : [];
      const index = siblings.findIndex((child) => child.id === this.selectedId);
      if (index >= 0) {
        const next = key === "ArrowDown" ? siblings[index + 1] : siblings[index - 1];
        if (next) this.selectedId = next.id;
      } else {
        const ordered = [...visible].sort((a, b) => a.y - b.y);
        const i = ordered.findIndex((box) => box.id === this.selectedId);
        const next = key === "ArrowDown" ? ordered[i + 1] : ordered[i - 1];
        if (next) this.selectedId = next.id;
      }
      this.render();
      return;
    }

    const dir = key === "ArrowRight" ? 1 : -1;
    let best: { id: string; score: number } | null = null;
    for (const box of visible) {
      if (box.id === this.selectedId) continue;
      const dx = box.x - current.x;
      if (dx * dir <= 8) continue;
      const dy = Math.abs(box.y - current.y);
      const score = Math.abs(dx) + dy * 1.6;
      if (!best || score < best.score) best = { id: box.id, score };
    }
    if (best) this.selectedId = best.id;
    this.render();
  }

  private beginMapRename(): void {
    if (!this.map) return;
    this.renamingMap = true;
    this.beginEdit(this.map.root.id, true, this.map.title);
  }

  private beginEdit(id: string | null, selectAll = true, seed?: string): void {
    if (!this.map || !id) return;
    const node = findNode(this.map.root, id);
    if (!node) return;
    this.selectedId = id;
    this.editing = true;
    const editor = $("node-editor") as HTMLInputElement;
    editor.style.display = "block";
    editor.value = seed ?? node.text;
    this.positionEditor();
    editor.focus();
    if (selectAll && seed === undefined) editor.select();
    else editor.setSelectionRange(editor.value.length, editor.value.length);
    this.render();
  }

  private positionEditor(): void {
    if (!this.selectedId || !this.layout) return;
    const box = this.layout.nodes.get(this.selectedId);
    if (!box) return;
    const editor = $("node-editor") as HTMLInputElement;
    const rect = $("canvas").getBoundingClientRect();
    const left = rect.left + this.camera.panX + (box.x - box.width / 2) * this.camera.zoom;
    const top = rect.top + this.camera.panY + (box.y - box.height / 2) * this.camera.zoom;
    editor.style.left = `${left}px`;
    editor.style.top = `${top}px`;
    editor.style.width = `${Math.max(80, box.width * this.camera.zoom)}px`;
    editor.style.height = `${Math.max(24, box.height * this.camera.zoom)}px`;
  }

  private commitEdit(): void {
    if (!this.editing || !this.map || !this.selectedId) return;
    const editor = $("node-editor") as HTMLInputElement;
    const node = findNode(this.map.root, this.selectedId);
    const next = editor.value.trim();
    const renaming = this.renamingMap;
    this.editing = false;
    this.renamingMap = false;
    editor.style.display = "none";
    if (renaming && next && next !== this.map.title) {
      this.snapshot();
      this.map.title = next;
      const index = this.maps.findIndex((item) => item.id === this.map!.id);
      if (index >= 0) this.maps[index] = cloneMap(this.map);
      this.touch();
    } else if (!renaming && node && next !== node.text) {
      this.snapshot();
      renameNode(node, next || node.text);
      this.touch();
    } else {
      this.render();
    }
    $("canvas").focus();
  }

  private cancelEdit(): void {
    this.editing = false;
    this.renamingMap = false;
    const editor = $("node-editor") as HTMLInputElement;
    editor.style.display = "none";
    this.render();
    $("canvas").focus();
  }

  private undo(): void {
    if (!this.map) return;
    const selected = this.selectedId;
    const previous = this.history.undo(this.map);
    if (!previous) return;
    this.map = previous;
    this.selectedId = selected && findNode(this.map.root, selected) ? selected : this.map.root.id;
    this.touch();
  }

  private redo(): void {
    if (!this.map) return;
    const selected = this.selectedId;
    const next = this.history.redo(this.map);
    if (!next) return;
    this.map = next;
    this.selectedId = selected && findNode(this.map.root, selected) ? selected : this.map.root.id;
    this.touch();
  }

  private setTheme(theme: ThemeId): void {
    if (!this.map) return;
    const anchor = this.captureViewportAnchor();
    this.snapshot();
    this.map.theme = theme;
    this.touch();
    this.restoreViewportAnchor(anchor);
  }

  private toggleHideDone(): void {
    if (!this.map) return;
    const anchor = this.captureViewportAnchor();
    this.snapshot();
    this.map.hideDone = !this.map.hideDone;
    this.touch();
    this.restoreViewportAnchor(anchor);
  }

  private toggleNewMap(open: boolean): void {
    $("new-map").hidden = !open;
    if (!open) $("canvas").focus();
  }

  private renderTemplateChoices(): void {
    const lang = ($("new-map-lang") as HTMLSelectElement).value === "de" ? "de" : "en";
    const list = $("new-map-choices");
    list.replaceChildren();
    const empty = document.createElement("button");
    empty.type = "button";
    empty.textContent = lang === "de" ? "Leere Karte" : "Empty map";
    empty.addEventListener("click", () => void this.createMap(null, lang));
    list.append(empty);
    for (const id of TEMPLATE_IDS) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.template = id;
      button.textContent = templateLabel(id, lang);
      button.addEventListener("click", () => void this.createMap(id, lang));
      list.append(button);
    }
  }

  private async createMap(template: TemplateId | null, lang: TemplateLang): Promise<void> {
    const maxMaps = this.entitlements?.gating ? this.entitlements.limits.maxMaps : null;
    if (maxMaps != null && workMaps(this.maps).length >= maxMaps) {
      this.setSyncStatus("Map limit reached");
      return;
    }
    this.toggleNewMap(false);
    await this.persist();
    const theme = this.map?.theme ?? "light";
    const map = template ? createTemplateMap(template, lang, theme) : createEmptyMap(lang === "de" ? "Neue Karte" : "New map", theme);
    await this.store.putMap(map);
    this.maps.push(map);
    this.map = cloneMap(map);
    if (this.session?.authenticated) {
      try {
        const saved = await pushMap(map);
        await this.store.putMap(saved);
        this.maps[this.maps.length - 1] = saved;
        this.map = cloneMap(saved);
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    this.history.clear();
    this.selectedId = this.map.root.id;
    this.fillMapSelect();
    this.syncEmptyState();
    this.render();
    this.fit();
    if (!template) this.beginEdit(this.map.root.id);
  }

  private async switchMap(id: string): Promise<void> {
    await this.persist();
    const map = await this.store.getMap(id);
    if (!map) return;
    normalizeTree(map.root);
    this.map = map;
    this.activityBaseline = cloneMap(map);
    this.history.clear();
    this.selectedId = map.root.id;
    this.camera = { panX: 0, panY: 0, zoom: 1 };
    this.fillMapSelect();
    this.render();
    this.fit();
  }

  private async deleteCurrentMap(): Promise<void> {
    if (!this.map || isInbox(this.map) || workMaps(this.maps).length <= 1) return;
    const id = this.map.id;
    await this.store.putTrash({
      id: `map:${id}`,
      kind: "map",
      mapId: id,
      title: this.map.title,
      deletedAt: nowIso(),
      map: cloneMap(this.map),
    });
    if (this.session?.authenticated) {
      try {
        await removeRemoteMap(id);
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    await this.store.deleteMap(id);
    this.maps = this.maps.filter((item) => item.id !== id);
    const next = workMaps(this.maps)[0]!;
    this.map = cloneMap(next);
    this.history.clear();
    this.selectedId = this.map.root.id;
    this.fillMapSelect();
    this.render();
    this.fit();
    await this.persist();
  }

  private exportJson(): void {
    if (!this.map) return;
    download(`${slug(this.map.title)}.json`, mapToJson(this.map), "application/json");
  }

  private exportMarkdown(): void {
    if (!this.map) return;
    download(`${slug(this.map.title)}.md`, mapToMarkdown(this.map), "text/markdown");
  }

  private exportOpml(): void {
    if (!this.map) return;
    download(`${slug(this.map.title)}.opml`, mapToOpml(this.map), "text/x-opml");
  }

  private async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    let imported;
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith(".xmind")) imported = await xmindToMap(await file.arrayBuffer(), file.name);
      else if (name.endsWith(".mm")) imported = freemindToMap(await file.text(), file.name);
      else if (name.endsWith(".opml")) imported = opmlToMap(await file.text(), file.name);
      else if (name.endsWith(".json")) imported = jsonToMap(await file.text());
      else imported = markdownToMap(await file.text(), file.name);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not import that file");
      return;
    }
    imported.theme = this.map?.theme ?? "light";
    await this.store.putMap(imported);
    this.maps.push(imported);
    if (this.session?.authenticated) {
      try {
        const saved = await pushMap(imported);
        await this.store.putMap(saved);
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    this.map = cloneMap(imported);
    this.history.clear();
    this.selectedId = this.map.root.id;
    this.fillMapSelect();
    this.render();
    this.fit();
    await this.persist();
  }

  private toggleHelp(open: boolean): void {
    $("help").hidden = !open;
  }

  private toggleAccount(open: boolean): void {
    $("account").hidden = !open;
    if (open) {
      this.renderAccount();
      if (this.session?.authenticated) {
        void this.refreshTokens();
        void this.refreshCalendar();
      }
    } else $("canvas").focus();
  }

  private togglePublish(open: boolean): void {
    $("publish").hidden = !open;
    if (open) this.renderPublish();
    else $("canvas").focus();
  }

  private publishUrl(): string | null {
    const slug = this.map?.publishSlug;
    return slug ? `${location.origin}/p/${slug}` : null;
  }

  private renderPublish(): void {
    const signedIn = Boolean(this.session?.authenticated);
    const url = this.publishUrl();
    $("publish-text").textContent = signedIn
      ? "A published map gets a stable read-only link. Anyone with the link sees the current map."
      : "Sign in to publish this map.";
    const urlNode = $("publish-url");
    urlNode.hidden = !url;
    urlNode.textContent = url ?? "";
    ($("publish-create") as HTMLButtonElement).hidden = Boolean(url) || !signedIn;
    ($("publish-copy") as HTMLButtonElement).hidden = !url;
    ($("publish-open") as HTMLButtonElement).hidden = !url;
    ($("publish-retract") as HTMLButtonElement).hidden = !url;
  }

  private async publishCurrent(): Promise<void> {
    if (!this.map || !this.session?.authenticated) {
      this.toggleAccount(true);
      return;
    }
    $("publish-text").textContent = "Publishing…";
    try {
      await this.persist();
      await this.syncCurrentMap();
      const published = await publishRemoteMap(this.map.id);
      this.map.publishSlug = published.slug;
      await this.store.putMap(this.map);
      this.renderPublish();
    } catch {
      $("publish-text").textContent = "Could not publish this map.";
    }
  }

  private async retractCurrent(): Promise<void> {
    if (!this.map?.publishSlug) return;
    try {
      await unpublishRemoteMap(this.map.id);
      delete this.map.publishSlug;
      await this.store.putMap(this.map);
      this.renderPublish();
    } catch {
      $("publish-text").textContent = "Could not retract this map.";
    }
  }

  private async copyPublishUrl(): Promise<void> {
    const url = this.publishUrl();
    if (!url) return;
    await navigator.clipboard.writeText(url);
    $("publish-text").textContent = "Link copied.";
  }

  private openPublishUrl(): void {
    const url = this.publishUrl();
    if (url) window.open(url, "_blank", "noopener");
  }

  private async refreshTokens(): Promise<void> {
    const list = $("token-list");
    list.replaceChildren();
    try {
      const tokens = await listTokens();
      for (const token of tokens) list.append(this.tokenRow(token));
    } catch {
      const item = document.createElement("li");
      item.textContent = "Could not load tokens.";
      list.append(item);
    }
  }

  private tokenRow(token: TokenView): HTMLLIElement {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = `${token.name} · ${token.prefix}…`;
    const revoke = document.createElement("button");
    revoke.type = "button";
    revoke.textContent = "Revoke";
    revoke.addEventListener("click", () => void this.revokeApiToken(token.id));
    item.append(label, revoke);
    return item;
  }

  private async createApiToken(): Promise<void> {
    const name = ($("token-name") as HTMLInputElement).value.trim() || "API token";
    try {
      const created = await createToken(name);
      ($("token-name") as HTMLInputElement).value = "";
      const secret = $("token-secret");
      secret.hidden = false;
      secret.textContent = `Copy this token now: ${created.secret}`;
      await this.refreshTokens();
    } catch {
      $("token-secret").hidden = false;
      $("token-secret").textContent = "Could not create the token.";
    }
  }

  private async revokeApiToken(id: string): Promise<void> {
    await revokeToken(id);
    await this.refreshTokens();
  }

  private calendarLink: CreatedCalendar | null = null;

  private calendarText(en: string, de: string): string {
    return uiLang() === "de" ? de : en;
  }

  private async refreshCalendar(): Promise<void> {
    const status = $("calendar-status");
    const create = $("calendar-create");
    try {
      const feed = await fetchCalendar();
      if (this.calendarLink) {
        this.showCalendarLink(this.calendarLink);
        return;
      }
      $("calendar-secret").hidden = true;
      $("calendar-copy").hidden = true;
      $("calendar-webcal").hidden = true;
      $("calendar-revoke").hidden = !feed.active;
      create.textContent = feed.active
        ? this.calendarText("New address", "Neue Adresse")
        : this.calendarText("Create feed", "Feed anlegen");
      status.textContent = feed.active
        ? this.calendarText(
            `A feed is active (${feed.prefix}…). The address was shown once. Create a new one if you lost it.`,
            `Ein Feed ist aktiv (${feed.prefix}…). Die Adresse wurde einmal angezeigt. Lege eine neue an, wenn du sie verloren hast.`,
          )
        : this.calendarText("No calendar feed yet.", "Noch kein Kalender-Feed.");
    } catch {
      status.textContent = this.calendarText("Could not load the calendar feed.", "Kalender-Feed konnte nicht geladen werden.");
    }
  }

  private showCalendarLink(created: CreatedCalendar): void {
    this.calendarLink = created;
    const secret = $("calendar-secret");
    secret.hidden = false;
    secret.textContent = this.calendarText(`Copy this address now: ${created.url}`, `Diese Adresse jetzt kopieren: ${created.url}`);
    $("calendar-status").textContent = this.calendarText(
      "This address is shown once.",
      "Diese Adresse wird einmal angezeigt.",
    );
    $("calendar-copy").hidden = false;
    const webcal = $("calendar-webcal") as HTMLAnchorElement;
    webcal.hidden = false;
    webcal.href = created.webcal;
    $("calendar-revoke").hidden = false;
    $("calendar-create").textContent = this.calendarText("New address", "Neue Adresse");
  }

  private async createCalendarFeed(): Promise<void> {
    try {
      const created = await createCalendar();
      this.showCalendarLink(created);
    } catch {
      $("calendar-status").textContent = this.calendarText("Could not create the calendar feed.", "Kalender-Feed konnte nicht angelegt werden.");
    }
  }

  private async copyCalendarLink(): Promise<void> {
    if (!this.calendarLink) return;
    try {
      await navigator.clipboard.writeText(this.calendarLink.url);
      $("calendar-status").textContent = this.calendarText("Link copied.", "Link kopiert.");
    } catch {
      $("calendar-status").textContent = this.calendarLink.url;
    }
  }

  private async revokeCalendarFeed(): Promise<void> {
    try {
      await revokeCalendar();
      this.calendarLink = null;
      await this.refreshCalendar();
    } catch {
      $("calendar-status").textContent = this.calendarText("Could not revoke the calendar feed.", "Kalender-Feed konnte nicht widerrufen werden.");
    }
  }

  private async openLinkedNode(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const mapId = params.get("map");
    const nodeId = params.get("node");
    if (!mapId || !nodeId) return;
    await this.jumpTo(mapId, nodeId);
  }

  private setSyncStatus(text: string): void {
    $("sync-status").textContent = text;
  }

  private renderAccount(): void {
    const signedIn = Boolean(this.session?.authenticated);
    $("account-signed-out").hidden = signedIn;
    $("account-signed-in").hidden = !signedIn;
    $("account-email").textContent = signedIn ? this.session?.email ?? "" : "";
    $("premium-badge").hidden = !signedIn || !premiumBadgeVisible(this.entitlements);
    const oauth = $("oauth-buttons");
    oauth.replaceChildren();
    if (!signedIn && this.session?.loginMethods.google) {
      oauth.append(this.oauthLink("google", "Google"));
    }
    if (!signedIn && this.session?.loginMethods.github) {
      oauth.append(this.oauthLink("github", "GitHub"));
    }
  }

  private oauthLink(provider: string, label: string): HTMLAnchorElement {
    const link = document.createElement("a");
    link.href = `/oauth2/authorization/${provider}`;
    link.textContent = label;
    return link;
  }

  private async submitMagicLink(): Promise<void> {
    const email = ($("magic-email") as HTMLInputElement).value.trim();
    const language = navigator.language;
    $("magic-status").textContent = magicLinkStatus(language, "sending");
    try {
      await sendMagicLink(email);
      $("magic-status").textContent = magicLinkStatus(language, "sent");
    } catch (error) {
      const limited = error instanceof Error && error.message === "rate-limited";
      $("magic-status").textContent = magicLinkStatus(language, limited ? "limited" : "failed");
    }
  }

  private async refreshSession(sync: boolean): Promise<void> {
    this.session = await loadSession();
    this.entitlements = this.session?.authenticated ? await fetchEntitlements() : null;
    this.fillThemeSelect();
    this.renderAccount();
    if (!this.session?.authenticated) {
      this.setSyncStatus(this.session ? "Local" : "Local");
      this.renderReviewReminder();
      return;
    }
    this.setSyncStatus("Signed in");
    await this.syncReviewDate();
    if (sync) await this.syncAllMaps();
    this.renderReviewReminder();
  }

  private async syncAllMaps(): Promise<void> {
    if (!this.session?.authenticated || this.syncing) return;
    this.syncing = true;
    this.setSyncStatus("Syncing");
    try {
      await this.persistLocalOnly();
      const rewritten = await this.rewriteLocalIds();
      await uploadLocalMaps(rewritten);
      const remote = await downloadMaps();
      const remoteById = new Map(remote.map((map) => [map.id, map]));
      const merged: MindMap[] = [];
      const trashed = new Set(
        this.session?.authenticated
          ? (await listRemoteTrash().catch(() => [])).filter((item) => item.kind === "map").map((item) => item.mapId)
          : [],
      );
      for (const local of rewritten) {
        const server = remoteById.get(local.id);
        if (!server) {
          if (trashed.has(local.id)) {
            await this.store.putTrash({
              id: `map:${local.id}`,
              kind: "map",
              mapId: local.id,
              title: local.title,
              deletedAt: nowIso(),
              map: cloneMap(local),
            });
            await this.store.deleteMap(local.id);
            continue;
          }
          merged.push(local);
          continue;
        }
        const result = mergeRemote(local, server);
        if (result.conflict) {
          this.openConflict(local, server);
          merged.push(local);
        } else {
          merged.push(result.map);
        }
        remoteById.delete(local.id);
      }
      for (const leftover of remoteById.values()) merged.push(leftover);
      this.maps = merged;
      await this.reconcileInboxes();
      await this.store.putMaps(this.maps);
      const activeId = this.map?.id;
      const current = this.maps.find((map) => map.id === activeId) ?? this.maps[0];
      const active = current && isInbox(current) ? (workMaps(this.maps)[0] ?? current) : current;
      if (active) {
        this.map = cloneMap(active);
        this.selectedId = this.map.root.id;
      }
      const meta = await this.store.getMeta();
      meta.activeMapId = this.map?.id ?? null;
      await this.store.setMeta(meta);
      this.fillMapSelect();
      this.render();
      this.clean = !this.conflict;
      this.setSyncStatus(this.conflict ? "Conflict" : "Synced");
    } catch {
      this.setSyncStatus("Offline");
    } finally {
      this.syncing = false;
    }
  }

  private async persistLocalOnly(): Promise<void> {
    if (!this.map) return;
    await this.store.putMap(this.map);
    const index = this.maps.findIndex((item) => item.id === this.map!.id);
    if (index >= 0) this.maps[index] = cloneMap(this.map);
  }

  private async rewriteLocalIds(): Promise<MindMap[]> {
    const next: MindMap[] = [];
    for (const map of this.maps) {
      const rewritten = ensureMapUuid(map);
      if (rewritten.id !== map.id) {
        await this.store.replaceMapId(map.id, rewritten);
        if (this.map?.id === map.id) this.map = cloneMap(rewritten);
      }
      next.push(rewritten);
    }
    this.maps = next;
    await this.store.putMaps(next);
    return next.map(cloneMap);
  }

  private async syncCurrentMap(): Promise<void> {
    if (!this.map || !this.session?.authenticated || this.syncing || this.conflict) return;
    this.setSyncStatus("Syncing");
    try {
      const saved = await pushMap(this.map);
      if (saved.version !== undefined) this.map.version = saved.version;
      if (saved.publishSlug) this.map.publishSlug = saved.publishSlug;
      else delete this.map.publishSlug;
      this.map.updatedAt = saved.updatedAt;
      await this.store.putMap(this.map);
      this.clean = true;
      this.setSyncStatus("Synced");
    } catch (error) {
      if (error instanceof SyncConflict && this.map) {
        this.openConflict(this.map, error.server);
        return;
      }
      this.setSyncStatus("Offline");
    }
  }

  private async pullRemote(): Promise<void> {
    if (document.visibilityState === "hidden") return;
    if (!this.map || !this.session?.authenticated || this.syncing || this.conflict || this.editing || !this.clean) {
      return;
    }
    if (this.map.version == null) return;
    try {
      const versions = await listMapVersions();
      const known = new Set(this.maps.map((map) => map.id));
      if (versions.some((item) => !known.has(item.id))) {
        await this.syncAllMaps();
        this.renderInboxButton();
        if (!$("inbox").hidden) this.renderInbox();
        return;
      }
      await this.pullInbox(versions);
      const summary = versions.find((item) => item.id === this.map?.id);
      if (!summary) {
        await this.syncAllMaps();
        return;
      }
      if (summary.version === this.map.version) return;
      const remote = await getRemoteMap(this.map.id);
      if (!remote || remote.version === this.map.version || !this.clean || this.editing) return;
      const next = remoteToMap(remote);
      const selected = this.selectedId;
      this.map = next;
      this.selectedId = selected && findNode(next.root, selected) ? selected : next.root.id;
      const index = this.maps.findIndex((item) => item.id === next.id);
      if (index >= 0) this.maps[index] = cloneMap(next);
      await this.store.putMap(next);
      this.fillMapSelect();
      this.render();
      this.setSyncStatus("Synced");
    } catch {
      this.setSyncStatus("Offline");
    }
  }

  private async pullInbox(versions: Array<{ id: string; version: number }>): Promise<void> {
    const inbox = this.maps.find((map) => isInbox(map));
    if (!inbox || inbox.version == null) return;
    const summary = versions.find((item) => item.id === inbox.id);
    if (!summary || summary.version === inbox.version) return;
    const remote = await getRemoteMap(inbox.id);
    if (!remote || remote.version === inbox.version) return;
    const next = remoteToMap(remote);
    const index = this.maps.findIndex((map) => map.id === next.id);
    if (index >= 0) this.maps[index] = cloneMap(next);
    await this.store.putMap(next);
    this.renderInboxButton();
    if (!$("inbox").hidden) this.renderInbox();
  }

  private openConflict(local: MindMap, server: MindMap): void {
    this.conflict = { local: cloneMap(local), server: cloneMap(server) };
    $("conflict-text").textContent =
      `“${local.title}” changed on another device. Keep this device, or use the server copy.`;
    $("conflict").hidden = false;
    this.setSyncStatus("Conflict");
  }

  private async resolveConflict(choice: "local" | "server"): Promise<void> {
    if (!this.conflict) return;
    const { local, server } = this.conflict;
    this.conflict = null;
    $("conflict").hidden = true;
    try {
      const kept = choice === "server" ? server : await overwriteRemote(local, server.version ?? 0);
      await this.store.putMap(kept);
      const index = this.maps.findIndex((map) => map.id === kept.id);
      if (index >= 0) this.maps[index] = cloneMap(kept);
      if (this.map?.id === kept.id) {
        this.map = cloneMap(kept);
        this.history.clear();
        this.selectedId = this.map.root.id;
      }
      this.fillMapSelect();
      this.render();
      this.setSyncStatus("Synced");
    } catch {
      this.setSyncStatus("Offline");
    }
  }

  private async logoutAccount(): Promise<void> {
    await signOut();
    this.session = await loadSession();
    this.renderAccount();
    this.setSyncStatus("Local");
  }

  private async exportAccountData(): Promise<void> {
    const data = await downloadAccountExport();
    download("todomaps-account.json", `${JSON.stringify(data, null, 2)}\n`, "application/json");
  }

  private async deleteSignedInAccount(): Promise<void> {
    if (!window.confirm("Delete this account and its synced maps? Local copies in this browser stay.")) return;
    await removeAccount();
    this.session = await loadSession();
    this.renderAccount();
    this.setSyncStatus("Local");
  }

  private toggleSearch(open: boolean): void {
    $("search").hidden = !open;
    if (open) {
      const input = $("search-input") as HTMLInputElement;
      input.placeholder = uiLang() === "de" ? "Knoten suchen" : "Search nodes";
      input.value = "";
      this.updateSearch();
      input.focus();
    } else {
      $("canvas").focus();
    }
  }

  private syncEmptyState(): void {
    const empty = $("empty-state");
    const lang = uiLang();
    empty.hidden = Boolean(this.map);
    $("empty-copy").textContent = lang === "de" ? "Keine Karte geöffnet." : "No map is open.";
    $("empty-new").textContent = lang === "de" ? "Neue Karte" : "New map";
  }

  private onContextMenu(event: MouseEvent): void {
    if (!this.map) return;
    const id = this.nodeFromEvent(event.target);
    if (!id) return;
    event.preventDefault();
    this.selectedId = id;
    this.render();
    this.openNodeMenu(id, event.clientX, event.clientY);
  }

  private openNodeMenu(id: string, x: number, y: number): void {
    if (!this.map) return;
    const node = findNode(this.map.root, id);
    if (!node) return;
    const lang = uiLang();
    const menu = $("node-menu");
    const group = isGroup(node);
    const root = node.id === this.map.root.id;
    const items: { action: string; label: string; hidden?: boolean }[] = [
      { action: "child", label: lang === "de" ? "Kind hinzufügen" : "Add child" },
      { action: "sibling", label: lang === "de" ? "Geschwister hinzufügen" : "Add sibling", hidden: root },
      { action: "rename", label: lang === "de" ? "Umbenennen" : "Rename" },
      { action: "details", label: lang === "de" ? "Details" : "Details" },
      { action: "done", label: lang === "de" ? "Erledigt umschalten" : "Toggle done", hidden: group },
      {
        action: "next",
        label: node.next
          ? lang === "de"
            ? "Nächsten Schritt aufheben"
            : "Clear next action"
          : lang === "de"
            ? "Als nächsten Schritt setzen"
            : "Set next action",
        hidden: group || node.done,
      },
      {
        action: "collapse",
        label: node.collapsed ? (lang === "de" ? "Ausklappen" : "Expand") : lang === "de" ? "Einklappen" : "Collapse",
        hidden: !group,
      },
      { action: "delete", label: lang === "de" ? "Löschen" : "Delete", hidden: root },
    ];
    menu.replaceChildren();
    for (const item of items) {
      if (item.hidden) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.role = "menuitem";
      button.dataset.action = item.action;
      button.textContent = item.label;
      decorateMenuItem(button, menuShortcut(item.action, Boolean(node.collapsed)));
      menu.append(button);
    }
    menu.hidden = false;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
    menu.querySelector("button")?.focus();
  }

  private closeNodeMenu(): void {
    $("node-menu").hidden = true;
  }

  private onNodeMenuKey(event: KeyboardEvent): void {
    const items = [...$("node-menu").querySelectorAll<HTMLButtonElement>("button")];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closeNodeMenu();
      $("canvas").focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Home") items[0]?.focus();
    else if (event.key === "End") items[items.length - 1]?.focus();
    else if (event.key === "ArrowDown") items[(index + 1) % items.length]?.focus();
    else items[(index - 1 + items.length) % items.length]?.focus();
  }

  private onNodeMenuClick(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    const action = button?.dataset.action;
    if (!action || !this.map || !this.selectedId) return;
    const node = findNode(this.map.root, this.selectedId);
    this.closeNodeMenu();
    if (!node) return;
    if (action === "child") {
      this.snapshot();
      const child = addChild(node);
      this.selectedId = child.id;
      this.touch();
      this.beginEdit(child.id);
      return;
    }
    if (action === "sibling") {
      this.snapshot();
      const sibling = addSibling(this.map.root, node.id);
      if (sibling) {
        this.selectedId = sibling.id;
        this.touch();
        this.beginEdit(sibling.id);
      }
      return;
    }
    if (action === "rename") {
      this.beginEdit(node.id);
      return;
    }
    if (action === "details") {
      this.openDetailsFor(node.id);
      return;
    }
    if (action === "done" && !isGroup(node)) {
      this.markDone(node);
      return;
    }
    if (action === "next" && !isGroup(node)) {
      this.toggleNextAction(node);
      return;
    }
    if (action === "collapse" && isGroup(node)) {
      this.toggleGroup(node);
      return;
    }
    if (action === "delete" && node.id !== this.map.root.id) {
      this.snapshot();
      void this.trashNode(node);
    }
  }

  private markDone(node: MapNode): void {
    if (!this.map) return;
    const wasNext = Boolean(node.next) && !node.done;
    const nodeId = node.id;
    this.snapshot();
    toggleDone(node);
    normalizeNext(this.map.root);
    this.touch();
    if (wasNext && node.done) this.offerNextSibling(nodeId);
    else this.hideNextHint();
  }

  private toggleNextAction(node: MapNode): void {
    if (!this.map) return;
    const current = findNode(this.map.root, node.id);
    if (!current) return;
    const next = !current.next;
    this.snapshot();
    if (!setNextAction(this.map.root, current.id, next)) {
      this.history.discard();
      return;
    }
    this.hideNextHint();
    this.touch();
  }

  private offerNextSibling(nodeId: string): void {
    if (!this.map) return;
    const suggestion = suggestNextSibling(this.map.root, nodeId);
    const hint = $("next-hint");
    if (!suggestion) {
      hint.hidden = true;
      return;
    }
    const lang = uiLang();
    hint.dataset.nodeId = suggestion.id;
    $("next-hint-text").textContent =
      lang === "de"
        ? `Nächster offener Schritt: ${suggestion.text || "(leer)"}`
        : `Next open task: ${suggestion.text || "(empty)"}`;
    $("next-hint-accept").textContent = lang === "de" ? "Übernehmen" : "Accept";
    $("next-hint-dismiss").textContent = lang === "de" ? "Schließen" : "Dismiss";
    hint.hidden = false;
  }

  private acceptNextHint(): void {
    const nodeId = $("next-hint").dataset.nodeId;
    this.hideNextHint();
    if (!this.map || !nodeId) return;
    this.snapshot();
    setNextAction(this.map.root, nodeId, true);
    this.touch();
  }

  private hideNextHint(): void {
    $("next-hint").hidden = true;
    delete $("next-hint").dataset.nodeId;
  }

  private toggleNextActions(open: boolean): void {
    $("next-actions").hidden = !open;
    if (!open) {
      $("canvas").focus();
      return;
    }
    const lang = uiLang();
    $("next-title").textContent = lang === "de" ? "Nächste Schritte" : "Next actions";
    $("next-empty").textContent = lang === "de" ? "Kein nächster Schritt ist markiert." : "No next action is marked.";
    $("next-close").textContent = lang === "de" ? "Schließen" : "Close";
    const maps = workMaps(this.maps.map((item) => (this.map && item.id === this.map.id ? this.map : item)));
    const hits = collectNextActions(maps);
    const list = $("next-results");
    list.replaceChildren();
    $("next-empty").hidden = hits.length > 0;
    for (const hit of hits) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = hit.text || "(empty)";
      const meta = document.createElement("span");
      meta.className = "next-meta";
      meta.textContent = `${hit.mapTitle} · ${hit.path}`;
      item.append(title, meta);
      item.addEventListener("click", () => {
        this.toggleNextActions(false);
        void this.jumpTo(hit.mapId, hit.nodeId);
      });
      list.append(item);
    }
  }

  private onFocusKey(event: KeyboardEvent): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    const buttons = [...$("focus-modes").querySelectorAll<HTMLButtonElement>("[data-mode]")];
    const index = buttons.findIndex((button) => button === document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    const next = buttons[(index + delta + buttons.length) % buttons.length];
    if (!next) return;
    next.focus();
    this.setFocusMode(next.dataset.mode as FocusMode);
  }

  private setFocusMode(mode: FocusMode): void {
    if (!this.map || mode === this.focusMode) {
      this.renderFocusBar();
      return;
    }
    const anchor = this.captureViewportAnchor();
    this.focusMode = mode;
    this.focusHold.clear();
    writeFocusMode(this.map.id, mode);
    this.render();
    this.restoreViewportAnchor(anchor);
  }

  private captureViewportAnchor(): { id: string; x: number; y: number } | null {
    if (!this.layout || !this.map) return null;
    const rect = $("canvas").getBoundingClientRect();
    const centreX = rect.width / 2;
    const centreY = rect.height / 2;
    let id = this.selectedId && this.layout.nodes.has(this.selectedId) ? this.selectedId : null;
    if (!id) {
      let best = Infinity;
      for (const [nodeId, box] of this.layout.nodes) {
        const screenX = this.camera.panX + box.x * this.camera.zoom;
        const screenY = this.camera.panY + box.y * this.camera.zoom;
        const distance = (screenX - centreX) ** 2 + (screenY - centreY) ** 2;
        if (distance < best) {
          best = distance;
          id = nodeId;
        }
      }
    }
    const box = id ? this.layout.nodes.get(id) : undefined;
    if (!id || !box) return null;
    return {
      id,
      x: this.camera.panX + box.x * this.camera.zoom,
      y: this.camera.panY + box.y * this.camera.zoom,
    };
  }

  private restoreViewportAnchor(anchor: { id: string; x: number; y: number } | null): void {
    if (!anchor || !this.layout || !this.map) return;
    let id: string | null = anchor.id;
    while (id && !this.layout.nodes.has(id)) id = findParent(this.map.root, id)?.id ?? null;
    const after = id ? this.layout.nodes.get(id) : undefined;
    if (!after) return;
    const panX = anchor.x - after.x * this.camera.zoom;
    const panY = anchor.y - after.y * this.camera.zoom;
    if (panX === this.camera.panX && panY === this.camera.panY) return;
    this.camera.panX = panX;
    this.camera.panY = panY;
    this.view.setTransform(this.camera.panX, this.camera.panY, this.camera.zoom);
    this.refreshVisible();
  }

  private renderFocusBar(): void {
    if (!this.focusView) return;
    const lang = uiLang();
    const labels = lang === "de"
      ? { all: "Alle", today: "Heute", week: "Woche", next: "Nächste" }
      : { all: "All", today: "Today", week: "Week", next: "Next" };
    const counts = {
      all: this.focusView.open,
      today: this.focusView.todayCount,
      week: this.focusView.weekCount,
      next: this.focusView.nextCount,
    };
    for (const button of $("focus-modes").querySelectorAll<HTMLButtonElement>("[data-mode]")) {
      const mode = button.dataset.mode as FocusMode;
      button.textContent = `${labels[mode]} ${counts[mode]}`;
      const shortcut = focusShortcut(mode);
      if (shortcut) button.setAttribute("aria-label", withShortcut(button.textContent, shortcut));
      button.setAttribute("aria-checked", mode === this.focusMode ? "true" : "false");
      button.tabIndex = mode === this.focusMode ? 0 : -1;
    }
    const empty = $("focus-empty");
    const showEmpty = this.focusMode !== "all" && this.focusView.matches.size === 0;
    empty.hidden = !showEmpty;
    empty.textContent = showEmpty ? focusHint(this.focusMode, lang) : "";
  }

  private toggleDue(range: DueRange | null): void {
    $("due").hidden = range === null;
    if (!range) {
      $("canvas").focus();
      return;
    }
    $("due-title").textContent = range === "today" ? "Today" : "This week";
    const maps = workMaps(this.maps.map((item) => (this.map && item.id === this.map.id ? this.map : item)));
    const hits = collectDueTasks(maps, range, localDate());
    const list = $("due-results");
    list.replaceChildren();
    $("due-empty").hidden = hits.length > 0;
    for (const hit of hits) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = hit.text || "(empty)";
      const meta = document.createElement("span");
      meta.className = "due-meta";
      const when = hit.dueTime ? `${hit.due} ${hit.dueTime}` : hit.due;
      meta.textContent = `${hit.mapTitle} · ${when} · ${hit.status}`;
      item.append(title, meta);
      item.addEventListener("click", () => void this.jumpTo(hit.mapId, hit.nodeId));
      list.append(item);
    }
  }

  private async jumpTo(mapId: string, nodeId: string): Promise<void> {
    this.toggleDue(null);
    if (!this.map || this.map.id !== mapId) await this.switchMap(mapId);
    if (!this.map || !findNode(this.map.root, nodeId)) return;
    this.snapshot();
    revealNode(this.map.root, nodeId);
    this.selectedId = nodeId;
    this.touch();
    this.panTo(nodeId);
    this.keepSelectionClearOfDetails();
  }

  private panTo(nodeId: string): void {
    const box = this.layout?.nodes.get(nodeId);
    if (!box) return;
    const rect = $("canvas").getBoundingClientRect();
    this.camera.panX = rect.width / 2 - box.x * this.camera.zoom;
    this.camera.panY = rect.height / 2 - box.y * this.camera.zoom;
    this.render();
  }

  private toggleDetails(open: boolean): void {
    if (!open) this.commitDetailText();
    $("details").hidden = !open;
    if (open) {
      this.syncDetails();
      this.keepSelectionClearOfDetails();
    } else {
      $("canvas").focus();
    }
  }

  private keepSelectionClearOfDetails(): void {
    if ($("details").hidden || !this.selectedId || !this.layout) return;
    const box = this.layout.nodes.get(this.selectedId);
    if (!box) return;
    const panel = $("details").getBoundingClientRect();
    const canvas = $("canvas").getBoundingClientRect();
    const nodeRight = canvas.left + this.camera.panX + (box.x + box.width / 2) * this.camera.zoom;
    const limit = panel.left - 16;
    if (nodeRight > limit) {
      this.camera.panX -= nodeRight - limit;
      this.render();
    }
  }

  private syncDetails(): void {
    const panel = $("details");
    if (panel.hidden || !this.map || !this.selectedId) return;
    const active = document.activeElement;
    if (
      panel.contains(active) &&
      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement)
    ) {
      return;
    }
    const node = findNode(this.map.root, this.selectedId);
    if (!node) return;
    ($("detail-text") as HTMLInputElement).value = node.text;
    ($("detail-due") as HTMLInputElement).value = node.due ?? "";
    ($("detail-time") as HTMLInputElement).value = node.dueTime ?? "";
    ($("detail-priority") as HTMLSelectElement).value = node.priority ?? "none";
    ($("detail-note") as HTMLTextAreaElement).value = node.note ?? "";
  }

  private commitDetailText(): void {
    const node = this.selectedNode();
    if (!node) return;
    const next = ($("detail-text") as HTMLInputElement).value.trim();
    if (!next || next === node.text) return;
    renameNode(node, next);
    this.touch();
  }

  private selectedNode() {
    if (!this.map || !this.selectedId) return null;
    return findNode(this.map.root, this.selectedId);
  }

  private commitDetails(): void {
    const node = this.selectedNode();
    if (!node) return;
    this.snapshot();
    const due = ($("detail-due") as HTMLInputElement).value;
    const time = ($("detail-time") as HTMLInputElement).value.slice(0, 5);
    const priority = ($("detail-priority") as HTMLSelectElement).value as Priority;
    setDue(node, due || null, time || null);
    setPriority(node, priority);
    this.touch();
    this.keepSelectionClearOfDetails();
  }

  private commitNote(): void {
    const node = this.selectedNode();
    if (!node) return;
    setNote(node, ($("detail-note") as HTMLTextAreaElement).value);
    this.touch();
  }

  private clearDue(): void {
    const node = this.selectedNode();
    if (!node) return;
    this.snapshot();
    setDue(node, null);
    this.touch();
    this.keepSelectionClearOfDetails();
  }

  private async trashNode(node: MapNode): Promise<void> {
    if (!this.map) return;
    const parent = findParent(this.map.root, node.id);
    if (!parent) return;
    const position = parent.children.findIndex((child) => child.id === node.id);
    const removed = cloneNode(node);
    const next = deleteNode(this.map.root, node.id);
    this.selectedId = next?.id ?? this.map.root.id;
    await this.store.putTrash({
      id: `node:${this.map.id}:${removed.id}:${Date.now()}`,
      kind: "node",
      mapId: this.map.id,
      mapTitle: this.map.title,
      title: removed.text || "(empty)",
      parentId: parent.id,
      position: Math.max(0, position),
      deletedAt: nowIso(),
      node: removed,
    });
    this.touch();
  }

  private async toggleTrash(open: boolean): Promise<void> {
    $("trash").hidden = !open;
    if (!open) {
      $("canvas").focus();
      return;
    }
    await this.persist();
    await this.renderTrash();
  }

  private async renderTrash(): Promise<void> {
    const entries = await this.visibleTrash();
    const list = $("trash-list");
    list.replaceChildren();
    $("trash-empty").hidden = entries.length > 0;
    for (const entry of entries) {
      const item = document.createElement("li");
      const text = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = entry.title || "(empty)";
      const meta = document.createElement("span");
      meta.className = "due-meta";
      meta.textContent =
        entry.kind === "map"
          ? "Map"
          : entry.mapTrashed
            ? `${entry.mapTitle || "Node"} · restore the map first`
            : entry.mapTitle || "Node";
      text.append(title, meta);
      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = "Restore";
      restore.disabled = entry.kind === "node" && Boolean(entry.mapTrashed);
      restore.addEventListener("click", () => void this.restoreTrash(entry));
      item.append(text, restore);
      list.append(item);
    }
  }

  private async visibleTrash(): Promise<TrashEntry[]> {
    if (this.session?.authenticated) {
      try {
        const remote = await listRemoteTrash();
        return remote.map((item) => ({
          id: item.id,
          kind: item.kind,
          mapId: item.mapId,
          title: item.title,
          deletedAt: item.deletedAt,
          ...(item.mapTitle ? { mapTitle: item.mapTitle } : {}),
          ...(item.mapTrashed ? { mapTrashed: true } : {}),
        }));
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    const local = await this.store.listTrash();
    return local.flatMap((entry) => {
      if (entry.kind !== "node" || !entry.node) return [entry];
      const map = this.maps.find((item) => item.id === entry.mapId) ?? (this.map?.id === entry.mapId ? this.map : null);
      if (map && findNode(map.root, entry.node.id)) return [];
      return [{ ...entry, mapTrashed: !map }];
    });
  }

  private async restoreTrash(entry: TrashEntry): Promise<void> {
    if (this.session?.authenticated && !entry.id.startsWith("map:") && !entry.id.startsWith("node:")) {
      const restored = await restoreRemoteTrash(entry.id);
      if (restored.kind === "map") {
        const remote = await getRemoteMap(restored.mapId);
        if (remote) {
          const map = remoteToMap(remote);
          await this.store.putMap(map);
          this.maps.push(map);
        }
      } else {
        const remote = await getRemoteMap(restored.mapId);
        if (remote) {
          const map = remoteToMap(remote);
          await this.store.putMap(map);
          const index = this.maps.findIndex((item) => item.id === map.id);
          if (index >= 0) this.maps[index] = cloneMap(map);
          if (this.map?.id === map.id) this.map = map;
        }
      }
      this.fillMapSelect();
      this.render();
      await this.renderTrash();
      return;
    }
    const stored = (await this.store.getTrash(entry.id)) ?? entry;
    if (stored.kind === "map" && stored.map) {
      await this.store.putMap(stored.map);
      this.maps.push(cloneMap(stored.map));
      await this.store.deleteTrash(stored.id);
      this.fillMapSelect();
      await this.renderTrash();
      return;
    }
    if (stored.kind === "node" && stored.node) {
      const map = this.map?.id === stored.mapId ? this.map : await this.store.getMap(stored.mapId);
      if (!map) {
        await this.renderTrash();
        return;
      }
      if (!findNode(map.root, stored.node.id)) {
        const parent = (stored.parentId && findNode(map.root, stored.parentId)) || map.root;
        const index = Math.max(0, Math.min(stored.position ?? parent.children.length, parent.children.length));
        parent.children.splice(index, 0, cloneNode(stored.node));
        parent.done = false;
        parent.collapsed = false;
        map.updatedAt = nowIso();
        await this.store.putMap(map);
        if (this.map?.id === map.id) this.map = map;
        const mapIndex = this.maps.findIndex((item) => item.id === map.id);
        if (mapIndex >= 0) this.maps[mapIndex] = cloneMap(map);
      }
      await this.store.deleteTrash(stored.id);
      this.render();
      await this.renderTrash();
    }
  }

  private reviewMaps(): MindMap[] {
    return workMaps(this.maps.map((item) => (this.map && item.id === this.map.id ? this.map : item)));
  }

  private openReview(): void {
    this.toggleDue(null);
    this.toggleNextActions(false);
    this.reviewBranches = collectReviewBranches(this.reviewMaps());
    this.reviewIndex = 0;
    this.reviewDateStored = false;
    $("review").hidden = false;
    $("review-reminder").hidden = true;
    this.renderReview();
  }

  private closeReview(): void {
    $("review").hidden = true;
    $("canvas").focus();
    this.renderReviewReminder();
  }

  private renderReview(): void {
    const lang = uiLang();
    $("review-title").textContent = lang === "de" ? "Wochenrückblick" : "Weekly review";
    $("review-close").textContent = lang === "de" ? "Schließen" : "Close";
    $("review-continue").textContent = lang === "de" ? "Weiter" : "Continue";
    $("review-postpone").textContent = lang === "de" ? "Verschieben" : "Postpone";
    $("review-delete").textContent = lang === "de" ? "In den Papierkorb" : "Move to trash";
    $("review-next-label").childNodes[0]!.textContent = lang === "de" ? "Nächster Schritt " : "Next action ";
    $("review-due-label").childNodes[0]!.textContent = lang === "de" ? "Fällig " : "Due date ";
    const total = this.reviewBranches.length;
    const finished = this.reviewIndex >= total;
    $("review-step").hidden = finished;
    $("review-done").hidden = !finished;
    if (finished) {
      $("review-progress").textContent = total === 0
        ? lang === "de"
          ? "Kein offener Zweig."
          : "No open branch."
        : `${total} / ${total}`;
      ($("review-bar-fill") as HTMLElement).style.width = "100%";
      $("review-done-text").textContent = lang === "de" ? "Rückblick erledigt" : "Review done";
      if (!this.reviewDateStored) void this.storeReviewDate();
      return;
    }
    const branch = this.reviewBranches[this.reviewIndex]!;
    $("review-progress").textContent = `${this.reviewIndex + 1} / ${total}`;
    ($("review-bar-fill") as HTMLElement).style.width = `${((this.reviewIndex + 1) / total) * 100}%`;
    $("review-path").textContent = branch.path;
    $("review-stats").textContent = `${branch.done}/${branch.total}`;
    const stale = $("review-stale");
    stale.hidden = !branch.stale;
    stale.textContent = lang === "de" ? "Seit 14 Tagen kein Fortschritt." : "No progress for 14 days.";
    $("review-step").classList.toggle("stale", branch.stale);
    const list = $("review-tasks");
    list.replaceChildren();
    for (const task of branch.tasks) {
      const item = document.createElement("li");
      item.textContent = task.text || (lang === "de" ? "(leer)" : "(empty)");
      list.append(item);
    }
    const select = $("review-next") as HTMLSelectElement;
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = lang === "de" ? "Unverändert" : "Leave unchanged";
    select.append(none);
    for (const task of branch.tasks) {
      const option = document.createElement("option");
      option.value = task.id;
      option.textContent = task.text || (lang === "de" ? "(leer)" : "(empty)");
      select.append(option);
    }
    ($("review-due") as HTMLInputElement).value = defaultPostponeDate();
    ($("review-delete") as HTMLButtonElement).hidden = !branch.canDelete;
    ($("review-postpone") as HTMLButtonElement).hidden = branch.tasks.length === 0;
    ($("review-next-label") as HTMLElement).hidden = branch.tasks.length === 0;
  }

  private async continueReview(): Promise<void> {
    const branch = this.reviewBranches[this.reviewIndex];
    if (!branch) return;
    const nextId = ($("review-next") as HTMLSelectElement).value;
    if (nextId) {
      await this.switchMap(branch.mapId);
      if (!this.map) return;
      this.snapshot();
      if (!setNextAction(this.map.root, nextId, true)) this.history.discard();
      else this.touch();
    }
    this.reviewIndex += 1;
    this.renderReview();
  }

  private async postponeReview(): Promise<void> {
    const branch = this.reviewBranches[this.reviewIndex];
    if (!branch) return;
    const due = ($("review-due") as HTMLInputElement).value;
    await this.switchMap(branch.mapId);
    if (!this.map) return;
    this.snapshot();
    if (!postponeBranch(this.map.root, branch.nodeId, due)) {
      this.history.discard();
      return;
    }
    this.touch();
    this.reviewIndex += 1;
    this.renderReview();
  }

  private async deleteReviewBranch(): Promise<void> {
    const branch = this.reviewBranches[this.reviewIndex];
    if (!branch || !branch.canDelete) return;
    await this.switchMap(branch.mapId);
    if (!this.map) return;
    const node = findNode(this.map.root, branch.nodeId);
    if (!node || node.id === this.map.root.id) return;
    this.snapshot();
    await this.trashNode(node);
    this.reviewBranches = collectReviewBranches(this.reviewMaps());
    if (this.reviewIndex >= this.reviewBranches.length) this.reviewIndex = this.reviewBranches.length;
    this.renderReview();
  }

  private async storeReviewDate(): Promise<void> {
    this.reviewDateStored = true;
    const at = nowIso();
    this.lastReviewAt = at;
    const meta = await this.store.getMeta();
    meta.lastReviewAt = at;
    await this.store.setMeta(meta);
    if (this.session?.authenticated) {
      try {
        const saved = await completeReview();
        this.lastReviewAt = saved.lastReviewAt ?? at;
      } catch {
        // The local date still counts until the next sign-in sync.
      }
    }
    this.renderReviewReminder();
  }

  private async syncReviewDate(): Promise<void> {
    if (!this.session?.authenticated) return;
    try {
      const remote = await fetchReview();
      const merged = laterReview(this.lastReviewAt, remote.lastReviewAt);
      this.lastReviewAt = merged;
      const meta = await this.store.getMeta();
      meta.lastReviewAt = merged;
      await this.store.setMeta(meta);
      if (merged && merged !== remote.lastReviewAt) await completeReview();
    } catch {
      // Stay on the local review date when the account request fails.
    }
  }

  private renderReviewReminder(): void {
    const lang = uiLang();
    const due = !this.reviewReminderDismissed && $("review").hidden && reviewReminderDue(this.lastReviewAt, this.reviewMaps());
    $("review-view").classList.toggle("review-due", due);
    $("review-reminder").hidden = !due;
    if (!due) return;
    $("review-reminder-text").textContent =
      lang === "de" ? "Der Wochenrückblick ist fällig." : "The weekly review is due.";
    $("review-reminder-start").textContent = lang === "de" ? "Rückblick starten" : "Start review";
    $("review-reminder-dismiss").textContent = lang === "de" ? "Später" : "Later";
  }

  private updateSearch(): void {
    if (!this.map) return;
    const query = ($("search-input") as HTMLInputElement).value;
    const hits = searchNodes(this.map.root, query).slice(0, 20);
    const list = $("search-results");
    list.replaceChildren();
    for (const hit of hits) {
      const item = document.createElement("li");
      item.textContent = hit.text || "(empty)";
      item.addEventListener("click", () => {
        this.selectedId = hit.id;
        this.toggleSearch(false);
        this.render();
      });
      list.append(item);
    }
  }

  private renderInboxButton(): void {
    const inbox = this.maps.find((map) => isInbox(map));
    const count = inbox ? openInboxTasks(inbox).length : 0;
    const lang = uiLang();
    const label = lang === "de" ? "Eingang" : "Inbox";
    $("inbox-view").textContent = count > 0 ? `${label} ${count}` : label;
  }

  private openCapture(): void {
    const lang = uiLang();
    const input = $("capture-input") as HTMLInputElement;
    input.placeholder = lang === "de" ? "Aufgabe erfassen" : "Capture a task";
    input.value = "";
    $("capture").hidden = false;
    input.focus();
  }

  private closeCapture(): void {
    $("capture").hidden = true;
    ($("capture-input") as HTMLInputElement).value = "";
    $("canvas").focus();
  }

  private async saveCapture(): Promise<void> {
    const input = $("capture-input") as HTMLInputElement;
    const text = input.value;
    const inbox = await this.ensureInbox();
    if (!captureTask(inbox, text)) return;
    await this.storeInbox(inbox);
    input.value = "";
    input.focus();
    this.renderInboxButton();
    if (!$("inbox").hidden) this.renderInbox();
  }

  private async toggleInbox(open: boolean): Promise<void> {
    $("inbox").hidden = !open;
    if (!open) {
      this.filingNodeId = null;
      $("inbox-file").hidden = true;
      $("canvas").focus();
      return;
    }
    await this.ensureInbox();
    this.renderInbox();
  }

  private renderInbox(): void {
    const lang = uiLang();
    $("inbox-title").textContent = lang === "de" ? "Eingang" : "Inbox";
    $("inbox-empty").textContent = lang === "de" ? "Der Eingang ist leer." : "Inbox is empty.";
    $("inbox-close").textContent = lang === "de" ? "Schließen" : "Close";
    ($("inbox-search") as HTMLInputElement).placeholder = lang === "de" ? "Zweig suchen" : "Search branches";
    const inbox = this.maps.find((map) => isInbox(map));
    const tasks = inbox ? openInboxTasks(inbox) : [];
    const list = $("inbox-list");
    list.replaceChildren();
    $("inbox-empty").hidden = tasks.length > 0;
    for (const task of tasks) {
      const item = document.createElement("li");
      item.draggable = true;
      item.dataset.id = task.id;
      const label = document.createElement("span");
      label.className = "inbox-task";
      const text = document.createElement("span");
      text.textContent = task.text;
      label.append(text);
      if (task.due) {
        const due = document.createElement("span");
        due.className = "inbox-due";
        due.textContent = task.due;
        label.append(due);
      }
      const file = document.createElement("button");
      file.type = "button";
      file.textContent = lang === "de" ? "Einsortieren" : "File";
      file.addEventListener("click", () => this.openInboxFile(task.id));
      item.append(label, file);
      item.addEventListener("dragstart", (event) => {
        this.inboxDragId = task.id;
        event.dataTransfer?.setData("text/plain", task.id);
      });
      item.addEventListener("dragend", () => {
        this.inboxDragId = null;
      });
      list.append(item);
    }
    this.renderInboxButton();
    if (this.filingNodeId) this.renderInboxBranches();
  }

  private openInboxFile(nodeId: string): void {
    this.filingNodeId = nodeId;
    $("inbox-file").hidden = false;
    ($("inbox-search") as HTMLInputElement).value = "";
    this.renderInboxBranches();
    ($("inbox-search") as HTMLInputElement).focus();
  }

  private renderInboxBranches(): void {
    if (!this.filingNodeId) return;
    const lang = uiLang();
    const inbox = this.maps.find((map) => isInbox(map));
    const task = inbox?.root.children.find((child) => child.id === this.filingNodeId);
    const maps = this.liveMaps();
    const branches = listInboxBranches(maps);
    const suggestion = task ? suggestBranch(task.text, branches, maps) : null;
    const suggest = $("inbox-suggest");
    const use = $("inbox-suggest-use") as HTMLButtonElement;
    if (suggestion) {
      suggest.hidden = false;
      use.hidden = false;
      suggest.textContent = lang === "de" ? `Vorschlag: ${suggestion.path}` : `Suggestion: ${suggestion.path}`;
      use.textContent = lang === "de" ? "Vorschlag übernehmen" : "Use suggestion";
      use.dataset.mapId = suggestion.mapId;
      use.dataset.nodeId = suggestion.nodeId;
    } else {
      suggest.hidden = true;
      use.hidden = true;
    }
    const query = ($("inbox-search") as HTMLInputElement).value.trim().toLowerCase();
    const list = $("inbox-branches");
    list.replaceChildren();
    for (const branch of branches) {
      if (query && !branch.path.toLowerCase().includes(query)) continue;
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = branch.path;
      button.addEventListener("click", () => void this.fileInboxTask(this.filingNodeId!, branch.nodeId, branch.mapId));
      item.append(button);
      list.append(item);
    }
  }

  private async fileInboxOnSuggestion(): Promise<void> {
    const use = $("inbox-suggest-use") as HTMLButtonElement;
    if (!this.filingNodeId || !use.dataset.mapId || !use.dataset.nodeId) return;
    await this.fileInboxTask(this.filingNodeId, use.dataset.nodeId, use.dataset.mapId);
  }

  private async fileInboxTask(taskId: string, targetNodeId: string, mapId?: string): Promise<void> {
    const inbox = this.maps.find((map) => isInbox(map));
    if (!inbox) return;
    const maps = this.liveMaps();
    const target = mapId
      ? maps.find((map) => map.id === mapId)
      : maps.find((map) => map.id === this.map?.id) ?? null;
    if (!target || isInbox(target)) return;
    const branchId = this.branchForDrop(target, targetNodeId);
    if (!branchId) return;
    const moved = assignInboxTask(inbox, taskId, target, branchId);
    if (!moved) return;
    if (this.map?.id === target.id) {
      this.map = cloneMap(target);
      this.selectedId = moved.id;
    }
    const index = this.maps.findIndex((map) => map.id === target.id);
    if (index >= 0) this.maps[index] = cloneMap(target);
    await this.store.putMap(target);
    await this.storeInbox(inbox);
    if (this.session?.authenticated) {
      try {
        await pushMap(target);
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    this.filingNodeId = null;
    $("inbox-file").hidden = true;
    this.renderInbox();
    this.render();
  }

  private branchForDrop(map: MindMap, nodeId: string): string | null {
    const node = findNode(map.root, nodeId);
    if (!node) return null;
    if (node.children.length > 0 || node.id === map.root.id) return node.id;
    return findParent(map.root, node.id)?.id ?? map.root.id;
  }

  private liveMaps(): MindMap[] {
    return this.maps.map((item) => (this.map && item.id === this.map.id ? this.map : item));
  }

  private async reconcileInboxes(): Promise<void> {
    const merged = mergeInboxMaps(this.maps);
    if (merged.removed.length === 0) return;
    this.maps = merged.maps;
    for (const extra of merged.removed) {
      await this.store.deleteMap(extra.id);
      if (this.session?.authenticated && extra.version != null) {
        try {
          await removeRemoteMap(extra.id);
        } catch {
          this.setSyncStatus("Offline");
        }
      }
    }
    const inbox = this.maps.find((map) => isInbox(map));
    if (inbox) await this.storeInbox(inbox);
  }

  private async ensureInbox(): Promise<MindMap> {
    const existing = this.maps.find((map) => isInbox(map));
    if (existing) return existing;
    if (this.session?.authenticated) {
      try {
        const remote = await downloadMaps();
        const found = remote.find((map) => isInbox(map));
        if (found) {
          await this.store.putMap(found);
          this.maps.push(found);
          return found;
        }
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    const inbox = createInboxMap();
    await this.store.putMap(inbox);
    this.maps.push(inbox);
    if (this.session?.authenticated) {
      try {
        const saved = await pushMap(inbox);
        await this.store.replaceMapId(inbox.id, saved);
        this.maps[this.maps.length - 1] = saved;
        return saved;
      } catch {
        this.setSyncStatus("Offline");
      }
    }
    return inbox;
  }

  private async storeInbox(inbox: MindMap): Promise<void> {
    await this.store.putMap(inbox);
    const index = this.maps.findIndex((map) => map.id === inbox.id);
    if (index >= 0) this.maps[index] = cloneMap(inbox);
    if (this.session?.authenticated) {
      try {
        const saved = await pushMap(inbox);
        await this.store.putMap(saved);
        if (index >= 0) this.maps[index] = saved;
      } catch {
        this.setSyncStatus("Offline");
      }
    }
  }
}

function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "map";
}
