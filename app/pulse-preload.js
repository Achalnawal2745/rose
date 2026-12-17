const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("readPulse", (fn) =>
  ipcRenderer.on("rose:pulse", (_, event) => fn(event)),
);
contextBridge.exposeInMainWorld("readChime", (fn) =>
  ipcRenderer.on("rose:chime", (_, kind) => fn(kind)),
);
