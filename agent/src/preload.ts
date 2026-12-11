import { contextBridge, ipcRenderer } from 'electron';

const api = {
  getStatus: () => ipcRenderer.invoke('agent:status'),
  login: (payload: { apiUrl: string; email: string; password: string }) =>
    ipcRenderer.invoke('agent:login', payload),
  logout: () => ipcRenderer.invoke('agent:logout'),
  togglePause: () => ipcRenderer.invoke('agent:toggle-pause'),
  toggleBreak: () => ipcRenderer.invoke('agent:toggle-break'),
  openDashboard: () => ipcRenderer.invoke('agent:open-dashboard'),
  hide: () => ipcRenderer.invoke('agent:hide'),
  quit: () => ipcRenderer.invoke('agent:quit'),
  onStatusChanged: (handler: (snapshot: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: unknown) => handler(snapshot);
    ipcRenderer.on('agent:status-changed', listener);
    return () => ipcRenderer.removeListener('agent:status-changed', listener);
  },
};

contextBridge.exposeInMainWorld('agent', api);
