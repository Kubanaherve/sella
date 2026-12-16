const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sellaDesktop", {
  product: "Sella",
  company: "KUBANA Friend TECHNOLOGIES LTD",
  platform: process.platform,
  print: () => ipcRenderer.invoke("sella:print"),
});
