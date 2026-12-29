const { contextBridge, ipcRenderer } = require('electron');

/**
 * The only bridge between the page and the machine.
 *
 * The app is trusted, but it still gets no general access to Node — just the
 * things listed here, each a named call rather than an open door.
 */
contextBridge.exposeInMainWorld('kirukals', {
  desktop: true,
  version: () => ipcRenderer.invoke('app:version'),

  /** The app's own menus, for the window's menu. See menu.cjs. */
  menu: { set: (menus) => ipcRenderer.send('menu:set', menus) },

  /** Saving a script out, through a real save dialog. */
  files: {
    save: (filename, text, kind) => ipcRenderer.invoke('export:save', { filename, text, kind }),
    reveal: (filePath) => ipcRenderer.invoke('export:reveal', filePath),
    pdf: (html, paper) => ipcRenderer.invoke('export:pdf', { html, paper }),
  },

  /** Whether somebody may sign in. See account.cjs. */
  account: { ask: (what, said) => ipcRenderer.invoke('account:ask', what, said) },

  update: {
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),

    /** Progress and outcomes, pushed from the main process. */
    on: (fn) => {
      const relay = (_event, payload) => fn(payload);
      ipcRenderer.on('update:state', relay);
      return () => ipcRenderer.removeListener('update:state', relay);
    },
  },
});
