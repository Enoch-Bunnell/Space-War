const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('spacewar', {
  newGame: (opts) => ipcRenderer.invoke('spacewar:rpc', { method: 'new_game', params: opts || {} }),
  tick: (params) => ipcRenderer.invoke('spacewar:rpc', { method: 'tick', params: params || {} }),
  state: () => ipcRenderer.invoke('spacewar:rpc', { method: 'state', params: {} }),
  resetScore: () => ipcRenderer.invoke('spacewar:rpc', { method: 'reset_score', params: {} }),
});
