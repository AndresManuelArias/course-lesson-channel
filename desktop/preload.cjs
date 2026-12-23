const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  version: "bootstrap",
});
