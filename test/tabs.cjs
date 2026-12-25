/**
 * Projects in tabs.
 *
 * The risk is in the switching: autosave waits for a pause, so leaving a
 * script mid-word is where words get lost, and one script's undo must never
 * reach into another. Needs `npm run test:build` first.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-check-')));
const URL = process.env.PERF_URL || pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
process.on('unhandledRejection', (err) => { console.error(`  FAIL ${err && err.message}`); app.exit(1); });

let bad = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) bad += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1300, height: 860, show: true });
  const run = (code) => win.webContents.executeJavaScript(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const rows = () => [...document.querySelectorAll('.row__input')];
    const tabs = () => [...document.querySelectorAll('.ptabs__name')].map((b) => b.textContent);
    const on = () => document.querySelector('.ptabs .is-on .ptabs__name').textContent;
    const go = async (name) => { [...document.querySelectorAll('.ptabs__name')].find((b) => b.textContent === name).click(); await wait(500); };
    const shut = async (name) => { [...document.querySelectorAll('.ptabs li')].find((l) => l.textContent.startsWith(name)).querySelector('.ptabs__close').click(); await wait(500); };
    const type = (i, text) => {
      const el = rows()[i]; el.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text);
      el.setSelectionRange(text.length, text.length);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const key = async (init) => { (document.activeElement || document).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, ...init })); await wait(500); };
    ${code}
  })()`, true);
  const ready = async () => { await win.loadURL(URL); await new Promise((r) => setTimeout(r, 1500)); };

  await ready();
  await run(`[...document.querySelectorAll('button')].find((b) => /guest/i.test(b.textContent)).click(); await wait(1500);`);
  await run(`const file = (name, text) => new File([text], name);
    for (const [name, line] of [['alpha', 'INT. ALPHA - DAY'], ['beta', 'INT. BETA - DAY']]) {
      const input = document.querySelector('input[type=file]'); const dt = new DataTransfer();
      dt.items.add(file(name + '.fountain', 'Title: ' + name + '\\n\\n' + line + '\\n\\nFirst line of ' + name + '.\\n\\n' + 'Filler.\\n\\n'.repeat(120)));
      input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); await wait(900);
    }`);
  const start = await run('return tabs();');
  eq([start.slice(1), await run('return on();')], [['alpha', 'beta'], 'beta'], 'each script opened gets a tab, and the newest is on screen');

  eq(await run(`await go('alpha'); type(1, 'Changed alpha.'); await go('beta'); return [rows()[0].value, rows()[1].value];`),
    ['INT. BETA - DAY', 'First line of beta.'], 'switching shows the other script');
  eq(await run(`await go('alpha'); return rows()[1].value;`), 'Changed alpha.', 'words typed the instant before switching are kept');

  eq(await run(`await go('beta'); type(1, 'Changed beta.'); await go('alpha'); await key({ key: 'z' }); const a = rows()[1].value; await key({ key: 'z' }); await go('beta'); return [a, rows()[1].value];`),
    ['First line of alpha.', 'Changed beta.'], 'undo comes back with its script, and stops at it');
  eq(await run(`await key({ key: 'z' }); return rows()[1].value;`), 'First line of beta.', 'and the other script still has its own');

  eq(await run(`const c = document.querySelector('.canvas'); c.scrollTop = 900; await wait(300); await go('alpha'); const top = document.querySelector('.canvas').scrollTop; await go('beta'); return [top < 300, Math.abs(document.querySelector('.canvas').scrollTop - 900) < 700];`),
    [true, true], 'each script keeps its own place on the page');

  eq(await run(`const seen = [on()]; for (const shiftKey of [false, true]) { await key({ key: 'Tab', shiftKey }); seen.push(on()); } return [seen, rows().length > 0];`),
    [['beta', start[0], 'beta'], true], 'Ctrl+Tab goes round, and Shift goes back');
  eq(await run(`await go('alpha'); rows()[1].focus(); await wait(200); await key({ key: 'Tab' }); await key({ key: 'Tab', shiftKey: true }); return rows()[1].closest('.row').classList.contains('row--action');`),
    true, 'without changing the kind of line it was pressed on');

  eq(await run(`await go('beta'); type(1, 'Closed mid-word.'); await shut('beta'); return [tabs().includes('beta'), on()];`), [false, 'alpha'], 'closing a tab moves to its neighbour');
  eq(await run(`await key({ key: 'o' }); [...document.querySelectorAll('.portfolio button')].find((b) => b.textContent.startsWith('beta')).click(); await wait(600); return [on(), rows()[1].value];`),
    ['beta', 'Closed mid-word.'], 'and the script is still in the portfolio, with its last words');

  await new Promise((r) => setTimeout(r, 1000));
  const before = await run('return tabs();');
  await ready();
  eq(await run('return [tabs(), on()];'), [before, 'beta'], 'the same tabs are there when the app is opened again');
  eq(await run(`for (const t of tabs().slice(1)) await shut(t); return [tabs().length, document.querySelectorAll('.ptabs__close').length];`), [1, 0], 'the last tab cannot be closed');
  if (process.env.SHOT) {
    await run(`await key({ key: 'o' }); [...document.querySelectorAll('.portfolio button')].find((b) => b.textContent.startsWith('alpha')).click(); await wait(700);`);
    fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  }
  app.exit(bad ? 1 : 0);
});
