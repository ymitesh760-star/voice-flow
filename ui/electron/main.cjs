const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  clipboard,
  screen,
  Tray,
  Menu,
  nativeImage,
} = require("electron");
const { execFile, spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

let hubWindow = null;
let pillWindow = null;
let tray = null;
let engineProcess = null;
let saveTimer = null;
let watcherTimer = null;
let isPollInFlight = false;
let isPillBusy = false;
let pillManuallyHidden = false;
let smartAutoHide = true;
let holdToTalkEnabled = false;
let selectedLanguage = "auto";

const isDev = !app.isPackaged;
const DEV_URL = "http://localhost:5173";
const ENGINE_DIR = "/Users/miteshhyadav/voice-flow/engine";
const ENGINE_UVICORN = path.join(ENGINE_DIR, "venv/bin/uvicorn");
const ENGINE_HEALTH_URL = "http://127.0.0.1:8765/health";

const PILL_IDLE_SIZE = { width: 52, height: 52 };
const PILL_BOTTOM_MARGIN = 18;
const WATCH_INTERVAL_MS = 1200;

const TYPING_APP_PATTERNS = [
  "chrome",
  "google chrome",
  "code",
  "visual studio code",
  "whatsapp",
  "notes",
  "slack",
  "cursor",
  "discord",
  "antigravity",
  "mail",
  "messages",
  "arc",
  "safari",
  "firefox",
  "brave",
  "notion",
  "obsidian",
  "linear",
  "telegram",
  "terminal",
  "iterm",
  "ghostty",
  "warp",
  "figma",
  "chatgpt",
  "claude",
  "sublime",
  "zed",
  "xcode",
];

const TEXT_ELEMENT_ROLES = new Set([
  "AXTextField",
  "AXTextArea",
  "AXComboBox",
  "AXSearchField",
]);

function getPositionFilePath() {
  return path.join(app.getPath("userData"), "pill-position.json");
}

function getPrefsFilePath() {
  return path.join(app.getPath("userData"), "pill-prefs.json");
}

function loadPrefs() {
  try {
    const file = getPrefsFilePath();
    if (!fs.existsSync(file)) return;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof data.smartAutoHide === "boolean") {
      smartAutoHide = data.smartAutoHide;
    }
    if (typeof data.holdToTalkEnabled === "boolean") {
      holdToTalkEnabled = data.holdToTalkEnabled;
    }
    if (typeof data.selectedLanguage === "string" && data.selectedLanguage) {
      selectedLanguage = data.selectedLanguage;
    }
  } catch {
    // keep defaults
  }
}

function savePrefs() {
  try {
    fs.writeFileSync(
      getPrefsFilePath(),
      JSON.stringify({ smartAutoHide, holdToTalkEnabled, selectedLanguage }),
      "utf8"
    );
  } catch {
    // ignore
  }
}

function broadcast(channel, payload) {
  if (pillWindow && !pillWindow.isDestroyed()) {
    pillWindow.webContents.send(channel, payload);
  }
  if (hubWindow && !hubWindow.isDestroyed()) {
    hubWindow.webContents.send(channel, payload);
  }
}

function openHubAndNavigate(target) {
  const win = createHubWindow();
  const send = () => win.webContents.send("voice-flow:navigate", target);
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", send);
  } else {
    send();
  }
}

function loadSavedPillPosition() {
  try {
    const file = getPositionFilePath();
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof data.x === "number" && typeof data.y === "number") {
      const displays = screen.getAllDisplays();
      const visible = displays.some((d) => {
        const b = d.workArea;
        return (
          data.x >= b.x - 20 &&
          data.x <= b.x + b.width - 20 &&
          data.y >= b.y - 20 &&
          data.y <= b.y + b.height - 20
        );
      });
      if (visible) return { x: Math.round(data.x), y: Math.round(data.y) };
    }
  } catch {
    // ignore corrupt file
  }
  return null;
}

function savePillPosition(x, y) {
  try {
    fs.writeFileSync(
      getPositionFilePath(),
      JSON.stringify({ x: Math.round(x), y: Math.round(y) }),
      "utf8"
    );
  } catch {
    // ignore write errors
  }
}

function clearSavedPillPosition() {
  try {
    const file = getPositionFilePath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
}

function getDefaultPillPosition(width, height) {
  const { x, y, width: workW, height: workH } = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(x + (workW - width) / 2),
    y: Math.round(y + workH - height - PILL_BOTTOM_MARGIN),
  };
}

function clampToWorkArea(x, y, width, height) {
  const display = screen.getDisplayNearestPoint({ x, y });
  const area = display.workArea;
  const cx = Math.max(area.x, Math.min(x, area.x + area.width - width));
  const cy = Math.max(area.y, Math.min(y, area.y + area.height - height));
  return { x: Math.round(cx), y: Math.round(cy) };
}

function resetPillPosition() {
  clearSavedPillPosition();
  if (!pillWindow || pillWindow.isDestroyed()) return;
  const [w, h] = pillWindow.getSize();
  const pos = getDefaultPillPosition(w, h);
  pillWindow.setBounds({ x: pos.x, y: pos.y, width: w, height: h }, false);
  pillManuallyHidden = false;
  showPillSmooth();
}

function showPillSmooth() {
  if (!pillWindow || pillWindow.isDestroyed()) return;
  if (!pillWindow.isVisible()) {
    try {
      pillWindow.setOpacity(1);
    } catch {
      // ignore
    }
    pillWindow.showInactive();
  } else {
    try {
      if (pillWindow.getOpacity() < 1) pillWindow.setOpacity(1);
    } catch {
      // ignore
    }
  }
}

function hidePillSmooth() {
  if (!pillWindow || pillWindow.isDestroyed()) return;
  if (!pillWindow.isVisible()) return;
  try {
    pillWindow.setOpacity(0);
  } catch {
    // ignore
  }
  pillWindow.hide();
}

function checkEngineHealth() {
  return new Promise((resolve) => {
    const req = http.get(ENGINE_HEALTH_URL, { timeout: 1200 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function startEngineIfNeeded() {
  if (!app.isPackaged) return;
  const alreadyRunning = await checkEngineHealth();
  if (alreadyRunning) {
    console.log("[voice-flow] Engine already responding on :8765 — skipping spawn.");
    return;
  }
  if (!fs.existsSync(ENGINE_UVICORN)) {
    console.error("[voice-flow] Engine uvicorn not found at:", ENGINE_UVICORN);
    return;
  }
  try {
    engineProcess = spawn(
      ENGINE_UVICORN,
      ["main:app", "--host", "127.0.0.1", "--port", "8765"],
      {
        cwd: ENGINE_DIR,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PATH: `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ""}`,
        },
      }
    );
    engineProcess.stdout?.on("data", (chunk) => {
      console.log(`[engine] ${chunk.toString().trim()}`);
    });
    engineProcess.stderr?.on("data", (chunk) => {
      console.error(`[engine] ${chunk.toString().trim()}`);
    });
    engineProcess.on("exit", (code) => {
      console.log(`[voice-flow] Engine exited with code ${code}`);
      engineProcess = null;
    });
    console.log("[voice-flow] Spawned local FastAPI engine (PID:", engineProcess.pid, ")");
  } catch (err) {
    console.error("[voice-flow] Failed to spawn engine:", err);
  }
}

function stopEngine() {
  if (!engineProcess) return;
  const proc = engineProcess;
  engineProcess = null;
  try {
    console.log("[voice-flow] Stopping spawned FastAPI engine (PID:", proc.pid, ")");
    proc.kill("SIGTERM");
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill("SIGKILL");
      } catch {
        // already exited
      }
    }, 1200);
  } catch {
    // ignore
  }
}

function loadRoute(win, hashRoute = "") {
  if (isDev) {
    win.loadURL(`${DEV_URL}${hashRoute ? `#${hashRoute}` : ""}`);
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"), {
      hash: hashRoute || undefined,
    });
  }
}

function createHubWindow() {
  if (hubWindow && !hubWindow.isDestroyed()) {
    if (process.platform === "darwin" && app.dock) app.dock.show();
    hubWindow.show();
    hubWindow.focus();
    return hubWindow;
  }

  hubWindow = new BrowserWindow({
    width: 980,
    height: 680,
    minWidth: 740,
    minHeight: 480,
    frame: false,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    backgroundColor: "#111113",
    hasShadow: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadRoute(hubWindow, "");

  hubWindow.once("ready-to-show", () => {
    if (process.platform === "darwin" && app.dock) app.dock.show();
    hubWindow.show();
    hubWindow.focus();
  });

  hubWindow.on("close", (event) => {
    if (process.platform === "darwin" && !app.isQuitting) {
      event.preventDefault();
      hubWindow.hide();
      if (app.dock) app.dock.hide();
    }
  });

  hubWindow.on("closed", () => {
    hubWindow = null;
    if (process.platform === "darwin" && app.dock && !app.isQuitting) {
      app.dock.hide();
    }
  });

  return hubWindow;
}

function createPillWindow() {
  if (pillWindow && !pillWindow.isDestroyed()) {
    return pillWindow;
  }

  const saved = loadSavedPillPosition();
  const pos = saved || getDefaultPillPosition(PILL_IDLE_SIZE.width, PILL_IDLE_SIZE.height);

  pillWindow = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: PILL_IDLE_SIZE.width,
    height: PILL_IDLE_SIZE.height,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false, // Never steal focus from WhatsApp / Chrome / VS Code / Slack
    alwaysOnTop: true,
    type: process.platform === "darwin" ? "panel" : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  pillWindow.setAlwaysOnTop(true, "screen-saver", 1);
  if (process.platform === "darwin") {
    pillWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    pillWindow.setFullScreenable(false);
  }

  // Persist dragged position so the mic button stays right where the user parks it
  pillWindow.on("moved", () => {
    if (!pillWindow || pillWindow.isDestroyed()) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!pillWindow || pillWindow.isDestroyed()) return;
      const [x, y] = pillWindow.getPosition();
      const [w] = pillWindow.getSize();
      if (w <= 64) {
        savePillPosition(x, y);
      }
    }, 180);
  });

  loadRoute(pillWindow, "/pill");

  pillWindow.once("ready-to-show", () => {
    if (!smartAutoHide) {
      showPillSmooth();
    } else {
      pollActiveApp();
    }
  });

  pillWindow.on("closed", () => {
    pillWindow = null;
  });

  return pillWindow;
}

function isTypingFriendlyContext(appName, focusedRole) {
  if (!appName) return false;
  const lower = appName.toLowerCase();

  // Never keep floating pill over Finder / empty desktop while idle
  if (lower === "finder") return false;

  // Explicit editable field role always qualifies (even in unlisted apps)
  if (focusedRole && TEXT_ELEMENT_ROLES.has(focusedRole)) return true;

  // Typing-friendly app allowlist
  return TYPING_APP_PATTERNS.some((pat) => lower.includes(pat));
}

function pollActiveApp() {
  if (process.platform !== "darwin") return;
  if (!pillWindow || pillWindow.isDestroyed()) return;
  if (pillManuallyHidden) return;

  if (!smartAutoHide || isPillBusy) {
    showPillSmooth();
    return;
  }

  if (isPollInFlight) return;
  isPollInFlight = true;

  const script = `
    tell application "System Events"
      set frontApp to name of first application process whose frontmost is true
      set focusedRole to ""
      try
        set focusedEl to value of attribute "AXFocusedUIElement" of process frontApp
        set focusedRole to value of attribute "AXRole" of focusedEl
      end try
      return frontApp & "||" & focusedRole
    end tell
  `;

  execFile("osascript", ["-e", script], { timeout: 1000 }, (err, stdout) => {
    isPollInFlight = false;
    if (!pillWindow || pillWindow.isDestroyed() || pillManuallyHidden) return;

    if (!smartAutoHide || isPillBusy) {
      showPillSmooth();
      return;
    }

    if (err || !stdout) {
      // If System Events lookup fails, keep current state quietly without flickering
      return;
    }

    const raw = stdout.trim();
    const parts = raw.split("||");
    const appName = (parts[0] || "").trim();
    const role = (parts[1] || "").trim();

    if (isTypingFriendlyContext(appName, role)) {
      showPillSmooth();
    } else {
      hidePillSmooth();
    }
  });
}

function startActiveAppWatcher() {
  if (watcherTimer) clearInterval(watcherTimer);
  if (process.platform !== "darwin") return;
  watcherTimer = setInterval(pollActiveApp, WATCH_INTERVAL_MS);
}

function triggerDictation() {
  pillManuallyHidden = false;
  if (!pillWindow || pillWindow.isDestroyed()) {
    createPillWindow();
    pillWindow.once("ready-to-show", () => {
      showPillSmooth();
      pillWindow.webContents.send("voice-flow:toggle-recording");
    });
    return;
  }
  showPillSmooth();
  pillWindow.webContents.send("voice-flow:toggle-recording");
  pillWindow.webContents.send("voice-flow:hotkey-triggered", { hotkey: "Alt+Space" });
}

function createTray() {
  // Use native macOS menu bar title ("VF") instead of an SVG data URL
  // (Electron/AppKit often renders inline SVG data URLs blank in Tray).
  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setTitle("VF");
  tray.setToolTip("voice-flow");

  const setLang = (lang) => {
    selectedLanguage = lang;
    savePrefs();
    broadcast("voice-flow:set-language", lang);
  };

  const buildMenu = () =>
    Menu.buildFromTemplate([
      {
        label: "Start / Stop Dictation (⌥ Space)",
        click: () => triggerDictation(),
      },
      {
        label: "Toggle Floating Pill",
        click: () => {
          if (!pillWindow || pillWindow.isDestroyed()) {
            pillManuallyHidden = false;
            createPillWindow();
            showPillSmooth();
          } else if (pillWindow.isVisible()) {
            pillManuallyHidden = true;
            hidePillSmooth();
          } else {
            pillManuallyHidden = false;
            showPillSmooth();
          }
        },
      },
      { type: "separator" },
      {
        label: "Hold-to-Talk",
        type: "checkbox",
        checked: holdToTalkEnabled,
        click: (menuItem) => {
          holdToTalkEnabled = menuItem.checked;
          savePrefs();
          broadcast("voice-flow:set-hold-to-talk", holdToTalkEnabled);
        },
      },
      {
        label: "Language",
        submenu: [
          {
            label: "Auto-detect",
            type: "radio",
            checked: selectedLanguage === "auto",
            click: () => setLang("auto"),
          },
          {
            label: "Hinglish (Roman)",
            type: "radio",
            checked: selectedLanguage === "hinglish",
            click: () => setLang("hinglish"),
          },
          {
            label: "English",
            type: "radio",
            checked: selectedLanguage === "en-IN",
            click: () => setLang("en-IN"),
          },
          {
            label: "Marathi",
            type: "radio",
            checked: selectedLanguage === "mr",
            click: () => setLang("mr"),
          },
        ],
      },
      {
        label: "Smart Auto-Hide",
        type: "checkbox",
        checked: smartAutoHide,
        click: (menuItem) => {
          smartAutoHide = menuItem.checked;
          savePrefs();
          pillManuallyHidden = false;
          if (!smartAutoHide) {
            showPillSmooth();
          } else {
            pollActiveApp();
          }
        },
      },
      {
        label: "Reset Pill Position",
        click: () => resetPillPosition(),
      },
      { type: "separator" },
      {
        label: "Open Control Hub",
        click: () => openHubAndNavigate("home"),
      },
      {
        label: "Open History",
        click: () => openHubAndNavigate("history"),
      },
      {
        label: "Open Settings",
        click: () => openHubAndNavigate("settings"),
      },
      { type: "separator" },
      {
        label: "Quit voice-flow",
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ]);

  tray.setContextMenu(buildMenu());
  tray.on("click", () => {
    tray.setContextMenu(buildMenu());
    tray.popUpContextMenu();
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const ok = globalShortcut.register("Alt+Space", () => {
    triggerDictation();
  });
  if (!ok) {
    console.warn("voice-flow: Failed to register global shortcut Alt+Space");
  }
}

app.whenReady().then(() => {
  loadPrefs();
  if (process.platform === "darwin" && app.dock) {
    app.dock.hide();
  }
  startEngineIfNeeded();
  createPillWindow();
  createTray();
  registerShortcuts();
  startActiveAppWatcher();

  // Resize pill horizontally around its parked center, clamped to display bounds
  ipcMain.on("voice-flow:resize-pill", (_evt, payload) => {
    if (!pillWindow || pillWindow.isDestroyed()) return;
    const newW = Math.max(48, Math.min(340, Number(payload?.width || PILL_IDLE_SIZE.width)));
    const newH = Math.max(48, Math.min(72, Number(payload?.height || PILL_IDLE_SIZE.height)));
    const [currX, currY] = pillWindow.getPosition();
    const [currW, currH] = pillWindow.getSize();
    const centerX = currX + currW / 2;
    const centerY = currY + currH / 2;
    const rawX = Math.round(centerX - newW / 2);
    const rawY = Math.round(centerY - newH / 2);
    const clamped = clampToWorkArea(rawX, rawY, newW, newH);
    pillWindow.setBounds({ x: clamped.x, y: clamped.y, width: newW, height: newH }, false);
  });

  ipcMain.on("voice-flow:pill-busy", (_evt, busy) => {
    isPillBusy = Boolean(busy);
    if (isPillBusy) {
      showPillSmooth();
    } else if (smartAutoHide) {
      pollActiveApp();
    }
  });

  ipcMain.on("voice-flow:open-hub", () => {
    createHubWindow();
  });

  ipcMain.on("voice-flow:toggle-pill", () => {
    if (!pillWindow || pillWindow.isDestroyed()) {
      pillManuallyHidden = false;
      createPillWindow();
      showPillSmooth();
    } else if (pillWindow.isVisible()) {
      pillManuallyHidden = true;
      hidePillSmooth();
    } else {
      pillManuallyHidden = false;
      showPillSmooth();
    }
  });

  ipcMain.on("voice-flow:trigger-dictation", () => {
    triggerDictation();
  });

  ipcMain.on("voice-flow:history-updated", () => {
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.webContents.send("voice-flow:history-updated");
    }
  });

  ipcMain.on("voice-flow:set-always-on-top", (_evt, enabled) => {
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.setAlwaysOnTop(Boolean(enabled), "floating");
    }
  });

  ipcMain.handle("voice-flow:copy-text", (_evt, text) => {
    clipboard.writeText(String(text || ""));
    return true;
  });

  ipcMain.on("voice-flow:minimize", () => {
    if (hubWindow && !hubWindow.isDestroyed()) hubWindow.minimize();
  });

  ipcMain.on("voice-flow:close", () => {
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.hide();
      if (process.platform === "darwin" && app.dock) app.dock.hide();
    }
  });

  app.on("activate", () => {
    createHubWindow();
  });
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (watcherTimer) clearInterval(watcherTimer);
  stopEngine();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
