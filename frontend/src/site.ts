import { bindInstall } from "./pwa";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register("/sw.js");
}

const install = document.getElementById("install-btn");
if (install instanceof HTMLButtonElement) bindInstall(install);
