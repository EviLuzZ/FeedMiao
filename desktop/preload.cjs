'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('FeedMiaoDesktop', {
  isDesktop: true,
  getState: () => ipcRenderer.invoke('feedmiao:get-state'),
  togglePin: () => ipcRenderer.invoke('feedmiao:toggle-pin'),
  toggleExpand: () => ipcRenderer.invoke('feedmiao:toggle-expand'),
  toggleAutoStart: () => ipcRenderer.invoke('feedmiao:toggle-autostart'),
  minimize: () => ipcRenderer.invoke('feedmiao:minimize'),
  hide: () => ipcRenderer.invoke('feedmiao:hide'),
  openExternal: (url) => ipcRenderer.invoke('feedmiao:open-external', url),
  syncTheme: (theme) => ipcRenderer.invoke('feedmiao:sync-theme', theme),
  setOpacity: (opacity) => ipcRenderer.invoke('feedmiao:set-opacity', opacity),
  fetchUrl: (url, acceptHeader) => ipcRenderer.invoke('feedmiao:fetch-url', url, acceptHeader),
  onStateChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('feedmiao:state-changed', listener);
    return () => ipcRenderer.removeListener('feedmiao:state-changed', listener);
  },
});

contextBridge.exposeInMainWorld('SfogliaNative', {
  canShowNotifications: () => true,
  requestNotificationPermission: () => true,
  showTagNotification: (_id, title, body) => {
    void ipcRenderer.invoke('feedmiao:notify', { title, body });
    return true;
  },
  showTagNotificationWithUrl: (_id, title, body, _tagLabel, linkUrl) => {
    void ipcRenderer.invoke('feedmiao:notify', { title, body, linkUrl });
    return true;
  },
});
