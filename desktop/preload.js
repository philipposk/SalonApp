// Lets the website know it runs inside the desktop app (adds a class for
// the macOS inset title bar). No Node access is exposed to the page.
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("emilyDesktop", { platform: process.platform });
window.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("is-desktop", `is-${process.platform}`);
});
