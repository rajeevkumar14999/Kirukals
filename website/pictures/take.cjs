/**
 * Takes the website's pictures of the app, from the app.
 *
 *     npm run website:pictures
 *
 * Run it again when the app looks different. It uses a profile of its own.
 */
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'website', 'static', 'img');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-pictures-')));
app.commandLine.appendSwitch('force-device-scale-factor', '1.5');
process.on('unhandledRejection', (err) => { console.error(err); app.exit(1); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const doc = execFileSync('node', ['--import', './test/extensions.mjs', 'website/pictures/sample.mjs'], { cwd: ROOT, encoding: 'utf8' });
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: true, alwaysOnTop: true, webPreferences: { backgroundThrottling: false, preload: path.join(ROOT, 'electron', 'preload.cjs') } });
  win.setIgnoreMouseEvents(true); // somebody is probably using this computer
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const q = (s) => document.querySelector(s); const press = async (within, text) => { [...document.querySelectorAll(within)].find((b) => (b.getAttribute('aria-label') || b.textContent).includes(text)).click(); await wait(500); }; ${code} })()`, true);
  const page = path.join(ROOT, 'dist', 'index.html');
  const shoot = async (name) => {
    await run('document.activeElement?.blur();');
    await wait(500);
    // The first capture can be of the frame before; asking for it draws this one.
    await win.webContents.capturePage();
    await wait(300);
    fs.writeFileSync(path.join(OUT, `${name}.jpg`), (await win.webContents.capturePage()).toJPEG(86));
    console.log(name);
  };
  const seed = async (theme) => {
    await run(`
      const doc = ${JSON.stringify(doc)};
      localStorage.setItem('kirukals.doc.u_web.sample', doc);
      localStorage.setItem('kirukals.index.u_web', JSON.stringify([{ id: 'sample', name: 'The Last Reel', updatedAt: 1, pages: 3 }]));
      localStorage.setItem('kirukals.migrated', '1');
      localStorage.setItem('kirukals.prefs', JSON.stringify({ theme: '${theme}' }));
      localStorage.setItem('kirukals.users', JSON.stringify([{ id: 'u_web', name: 'Kirukals', email: 'writer@example.com', role: 'writer', createdAt: 1 }]));
      localStorage.setItem('kirukals.session', JSON.stringify({ uid: 'u_web', name: 'Kirukals', email: 'writer@example.com', role: 'writer', provider: 'password', guest: false, startedAt: Date.now() }));
      sessionStorage.setItem('kirukals.session', localStorage.getItem('kirukals.session'));`);
    await win.loadFile(page);
    await wait(2500);
  };

  await win.loadFile(page);
  await wait(1000);
  await seed('dark');
  await shoot('editor');
  await run(`await press('.topbar__right button', 'Notepad');`);
  await shoot('notepad');
  await run(`await press('.notepad button', 'Close the notepad'); await press('.menubar__title', 'Production'); await press('.menubar__list button', 'Budget');`);
  await shoot('budget');
  app.exit(0);
});
