interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export function bindInstall(button: HTMLButtonElement): void {
  let pending: InstallPromptEvent | null = null;
  button.hidden = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pending = event as InstallPromptEvent;
    button.hidden = false;
  });
  button.addEventListener("click", () => {
    if (!pending) return;
    const prompt = pending;
    pending = null;
    button.hidden = true;
    void prompt.prompt();
  });
  window.addEventListener("appinstalled", () => {
    pending = null;
    button.hidden = true;
  });
}
