export function uiLang(): "de" | "en" {
  return navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}

export function applyToolbarLanguage(root: ParentNode = document): void {
  const lang = uiLang();
  for (const node of root.querySelectorAll<HTMLElement>("[data-en][data-de]")) {
    const text = lang === "de" ? node.dataset.de : node.dataset.en;
    if (!text) continue;
    const label = node.querySelector(".menu-label");
    if (label) label.textContent = text;
    else node.textContent = text;
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-en-label][data-de-label]")) {
    const label = lang === "de" ? node.dataset.deLabel : node.dataset.enLabel;
    if (label) node.setAttribute("aria-label", label);
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-en-title][data-de-title]")) {
    const title = lang === "de" ? node.dataset.deTitle : node.dataset.enTitle;
    if (title) node.setAttribute("title", title);
  }
  const undo = root.querySelector("#undo-btn");
  const redo = root.querySelector("#redo-btn");
  if (undo) undo.setAttribute("aria-label", lang === "de" ? "Rückgängig" : "Undo");
  if (redo) redo.setAttribute("aria-label", lang === "de" ? "Wiederholen" : "Redo");
}

function menuButtons(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>('[role="menuitem"], select')].filter(
    (item) => !item.hidden && !(item instanceof HTMLButtonElement && item.disabled),
  );
}

export function bindToolbarMenus(root: ParentNode = document): void {
  const menus = [...root.querySelectorAll<HTMLElement>(".menu")];

  const closeAll = (except?: HTMLElement) => {
    for (const menu of menus) {
      if (menu === except) continue;
      const button = menu.querySelector<HTMLButtonElement>(".menu-btn");
      const panel = menu.querySelector<HTMLElement>(".menu-panel");
      if (!button || !panel) continue;
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }
  };

  const openMenu = (menu: HTMLElement, focusFirst: boolean) => {
    const button = menu.querySelector<HTMLButtonElement>(".menu-btn");
    const panel = menu.querySelector<HTMLElement>(".menu-panel");
    if (!button || !panel) return;
    closeAll(menu);
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    if (focusFirst) menuButtons(panel)[0]?.focus();
  };

  for (const menu of menus) {
    const button = menu.querySelector<HTMLButtonElement>(".menu-btn");
    const panel = menu.querySelector<HTMLElement>(".menu-panel");
    if (!button || !panel) continue;

    button.addEventListener("click", () => {
      if (panel.hidden) openMenu(menu, false);
      else closeAll();
    });
    button.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openMenu(menu, true);
      }
    });
    panel.addEventListener("keydown", (event) => {
      const items = menuButtons(panel);
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === "Escape") {
        event.preventDefault();
        closeAll();
        button.focus();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[(index + 1) % items.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[(index - 1 + items.length) % items.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    });
    panel.addEventListener("click", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("button")) closeAll();
    });
  }

  document.addEventListener("pointerdown", (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest(".menu")) return;
    closeAll();
  });
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      const open = menus.find((menu) => menu.querySelector(".menu-panel:not([hidden])"));
      if (!open) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeAll();
      open.querySelector<HTMLButtonElement>(".menu-btn")?.focus();
    },
    true,
  );
}
