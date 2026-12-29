const { BrowserWindow, Menu, ipcMain } = require('electron');

/**
 * The menu that Alt brings up, holding what the app's own menu bar holds.
 *
 * The page owns the list (src/menus.js) and sends it here whenever something
 * in it changes: a tick, a name, whether there is anything to undo. Choosing
 * an item sends its place in the list back, and the page runs it. So there is
 * one list of commands, and nothing here knows what any of them does.
 */

// The letter underlined in each title, which opens it with Alt.
const MNEMONIC = { File: '&File', Edit: '&Edit', Format: 'F&ormat', View: '&View', Tools: '&Tools', Production: '&Production', Customize: '&Customize', Help: '&Help' };

// What a window has of its own, added to the menus people look for it in.
const OWN = {
  File: [{ type: 'separator' }, { role: 'reload' }, { role: 'quit', label: 'Exit' }],
  Edit: [{ type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
  View: [
    { type: 'separator' },
    { label: 'Size of the whole window', submenu: [{ role: 'zoomIn', label: 'Larger' }, { role: 'zoomOut', label: 'Smaller' }, { role: 'resetZoom', label: 'Normal' }] },
    { role: 'togglefullscreen', label: 'Full screen' },
  ],
};

const KEYS = /^(Ctrl\+)?(Alt\+)?(Shift\+)?[A-Z0-9]$/;

function toTemplate(items, run, path) {
  return items.map((item, i) => {
    if (item.sep) return { type: 'separator' };
    const at = [...path, i];
    const out = { label: String(item.label).replace(/&/g, '&&'), enabled: !item.disabled };
    if (item.items) return { ...out, submenu: toTemplate(item.items, run, at) };
    if (item.on !== undefined) Object.assign(out, { type: 'checkbox', checked: Boolean(item.on) });
    // Shown, not listened for: the page already answers these keys itself.
    if (KEYS.test(item.keys || '')) Object.assign(out, { accelerator: item.keys, registerAccelerator: false });
    return { ...out, click: () => run(at) };
  });
}

function setMenu(win, menu) {
  if (process.platform === 'darwin') Menu.setApplicationMenu(menu);
  else win.setMenu(menu);
}

function setUpMenus() {
  const usual = Menu.getApplicationMenu();

  ipcMain.on('menu:set', (event, menus) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    // Signed out, or on a page with no menu bar: the window's own menu again.
    if (!Array.isArray(menus)) { setMenu(win, usual); return; }

    const build = () => setMenu(win, Menu.buildFromTemplate(menus.map((menu, i) => ({
      label: MNEMONIC[menu.label] || menu.label,
      submenu: [...toTemplate(menu.items, run, [i]), ...(OWN[menu.label] || [])],
    }))));
    const run = (path) => {
      // As a gesture, because Import opens a file picker and a page may only
      // do that in answer to a person.
      win.webContents.executeJavaScript(`window.__kirukalsMenu?.(${JSON.stringify(path)})`, true).catch(() => {});
      // Windows flips a tick when it is clicked, whether or not anything
      // changed. Put it back to what the page said; the page will say if not.
      build();
    };
    build();
  });
}

module.exports = { setUpMenus };
