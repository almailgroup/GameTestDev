const { contextBridge, ipcRenderer } = require("electron");
// (all the game may ask of the program it runs in: src/playground/ui/desktop.ts)
if (location.origin === "https://almailgroup.github.io") contextBridge.exposeInMainWorld("nation965", {
  quit: () => ipcRenderer.send("quit"),
  onUpdate: told => { ipcRenderer.on("update", (_e, s) => told(s)); void ipcRenderer.invoke("update").then(told); },
});
