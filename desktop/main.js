// Emily Nail Bar desktop wrapper.
// Loads the live website (staff area by default), keeps window size, opens
// outside links in the normal browser, and shows a friendly offline screen.
const { app, BrowserWindow, Menu, shell, nativeTheme, screen } = require("electron");
const path = require("path");
const fs = require("fs");

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
const BASE = process.env.EMILY_URL || cfg.url;
const START = new URL(cfg.startPath || "/", BASE).toString();
const ORIGIN = new URL(BASE).origin;
const stateFile = () => path.join(app.getPath("userData"), "window.json");

let win;

function loadState() {
  const fallback = { width: 1280, height: 860 };
  let s;
  try { s = JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { return fallback; }
  if (!(s.width > 0 && s.height > 0)) return fallback;
  // Only reuse the saved position if it is still (mostly) on a connected display.
  if (Number.isFinite(s.x) && Number.isFinite(s.y)) {
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      s.x + 100 > a.x && s.y + 50 > a.y && s.x + 100 < a.x + a.width && s.y + 50 < a.y + a.height);
    if (!visible) { delete s.x; delete s.y; }
  }
  return s;
}
function saveState() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}

function createWindow() {
  const s = loadState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height, minWidth: 380, minHeight: 600,
    title: "Emily Nail Bar",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#161416" : "#fdf8f5",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (s.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  ["resize", "move", "close"].forEach((e) => win.on(e, saveState));

  // Outside links (Instagram, maps, calendar) open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(ORIGIN)) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith("file:")) { e.preventDefault(); shell.openExternal(url); }
  });

  // Offline / server unreachable -> local page with a retry button.
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3 = aborted (normal during redirects)
    win.loadFile(path.join(__dirname, "offline.html"), { query: { retry: url || START } });
  });

  win.loadURL(START);
}

function buildMenu() {
  const go = (p) => () => win && win.loadURL(new URL(p, BASE).toString());
  const template = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { label: "Go", submenu: [
      { label: "Staff area", accelerator: "CmdOrCtrl+1", click: go("/staff") },
      { label: "Website", accelerator: "CmdOrCtrl+2", click: go("/") },
      { label: "New booking", accelerator: "CmdOrCtrl+N", click: go("/book") },
      { type: "separator" },
      { label: "Back", accelerator: "CmdOrCtrl+[", click: () => win?.webContents.navigationHistory?.goBack?.() ?? win?.webContents.goBack() },
      { label: "Open in browser", click: () => win && shell.openExternal(win.webContents.getURL()) },
    ] },
    { role: "editMenu" },
    { label: "View", submenu: [{ role: "reload" }, { role: "forceReload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { buildMenu(); createWindow(); });
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
