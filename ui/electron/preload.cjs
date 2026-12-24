const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("voiceFlow", {
  platform: process.platform,
  isElectron: true,
  onToggleRecording: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("voice-flow:toggle-recording", handler);
    return () => ipcRenderer.removeListener("voice-flow:toggle-recording", handler);
  },
  onHotkeyTriggered: (cb) => {
    const handler = (_evt, payload) => cb(payload);
    ipcRenderer.on("voice-flow:hotkey-triggered", handler);
    return () => ipcRenderer.removeListener("voice-flow:hotkey-triggered", handler);
  },
  onHistoryUpdated: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("voice-flow:history-updated", handler);
    return () => ipcRenderer.removeListener("voice-flow:history-updated", handler);
  },
  onSetLanguage: (cb) => {
    const handler = (_evt, lang) => cb(String(lang || "auto"));
    ipcRenderer.on("voice-flow:set-language", handler);
    return () => ipcRenderer.removeListener("voice-flow:set-language", handler);
  },
  onSetHoldToTalk: (cb) => {
    const handler = (_evt, enabled) => cb(Boolean(enabled));
    ipcRenderer.on("voice-flow:set-hold-to-talk", handler);
    return () => ipcRenderer.removeListener("voice-flow:set-hold-to-talk", handler);
  },
  onNavigate: (cb) => {
    const handler = (_evt, target) => cb(String(target || "home"));
    ipcRenderer.on("voice-flow:navigate", handler);
    return () => ipcRenderer.removeListener("voice-flow:navigate", handler);
  },
  notifyHistoryUpdated: () => ipcRenderer.send("voice-flow:history-updated"),
  resizePill: (width, height) => ipcRenderer.send("voice-flow:resize-pill", { width, height }),
  setPillBusy: (busy) => ipcRenderer.send("voice-flow:pill-busy", Boolean(busy)),
  openHub: () => ipcRenderer.send("voice-flow:open-hub"),
  togglePill: () => ipcRenderer.send("voice-flow:toggle-pill"),
  triggerDictation: () => ipcRenderer.send("voice-flow:trigger-dictation"),
  setAlwaysOnTop: (enabled) => ipcRenderer.send("voice-flow:set-always-on-top", enabled),
  copyText: (text) => ipcRenderer.invoke("voice-flow:copy-text", text),
  minimizeWindow: () => ipcRenderer.send("voice-flow:minimize"),
  closeWindow: () => ipcRenderer.send("voice-flow:close"),
});
