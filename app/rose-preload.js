const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  transcript: (fn) => ipcRenderer.on("rose:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("rose:action", op, data),
  watch: (fn) => ipcRenderer.on("rose:event", (_, data) => fn(data)),
});
