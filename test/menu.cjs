/** The window's own menu, the one Alt shows. Needs `npm run test:build` first. */
const { app, BrowserWindow, Menu } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setUpMenus } = require('../electron/menu.cjs');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-check-')));
process.on('unhandledRejection', (err) => { console.error(`  FAIL ${err && err.message}`); app.exit(1); });

let bad = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) bad += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Usual', submenu: [{ role: 'quit' }] }]));
  setUpMenus();
  const win = new BrowserWindow({
    width: 1300, height: 860, show: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '..', 'electron', 'preload.cjs') },
  });
  // Electron gives no way to ask a window for its menu, so listen to it being set.
  let menu = null;
  const real = win.setMenu.bind(win);
  win.setMenu = (m) => { menu = m; real(m); };
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`, true);
  const item = (...names) => names.reduce((at, name) => at.submenu.items.find((m) => m.label.replace(/&(?!&)/g, '') === name), { submenu: menu });
  const click = async (...names) => { item(...names).click(); await wait(500); };

  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  await wait(1200);
  await run(`[...document.querySelectorAll('button')].find((b) => /guest/i.test(b.textContent)).click(); await wait(1500);`);

  const bar = await run(`return [...document.querySelectorAll('.menubar__title')].map((b) => b.textContent);`);
  eq(menu.items.map((m) => m.label.replace('&', '')), bar, 'the window menu has the same menus as the app');
  eq(win.isMenuBarVisible(), false, 'and stays out of sight until Alt is pressed');

  await run(`document.querySelectorAll('.row__input')[1].focus(); await wait(500);`);
  eq([item('Format', 'Action').checked, item('Format', 'Dialogue').checked], [true, false], 'the kind of line is ticked');
  await click('Format', 'Dialogue');
  eq([await run(`return document.querySelector('.type-select').value;`), item('Format', 'Dialogue').checked, item('Format', 'Action').checked], ['dialogue', true, false], 'choosing another changes the line, and the tick follows');
  await click('Format', 'Dialogue');
  eq(item('Format', 'Dialogue').checked, true, 'choosing it again does not lose the tick');
  eq([item('Edit', 'Undo').enabled, item('Edit', 'Redo').enabled], [true, false], 'undo is offered only when there is something to undo');
  await click('Edit', 'Undo');
  eq(await run(`return document.querySelector('.type-select').value;`), 'action', 'and undoes');

  await click('Customize', 'Document Language', item('Customize', 'Document Language').submenu.items[1].label);
  eq(item('Customize', 'Document Language').submenu.items.map((m) => m.checked).indexOf(true), 1, 'a submenu works too');

  await run(`window.picked = 0; HTMLInputElement.prototype.showPicker = null; const real = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') window.picked = navigator.userActivation.isActive ? 'allowed' : 'blocked'; else real.call(this); };`);
  await wait(5500); // let the activation this very call gave the page run out
  await click('File', 'Import…');
  eq(await win.webContents.executeJavaScript('window.picked'), 'allowed', 'Import may open its file picker');

  eq([item('File', 'Exit').role, item('Edit', 'Copy').role, item('View', 'Full screen').role], ['quit', 'copy', 'togglefullscreen'], "the window's own commands are still there");

  if (process.env.SHOT) { win.setMenuBarVisibility(true); win.setAutoHideMenuBar(false); await wait(Number(process.env.HOLD) || 500); }
  await click('Help', 'Leave guest session');
  eq(menu.items.map((m) => m.label), ['Usual'], 'signed out, the commands go');
  app.exit(bad ? 1 : 0);
});
