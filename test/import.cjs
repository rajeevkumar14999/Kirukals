/**
 * Does Import work, from everywhere it is offered?
 *
 * It once pressed a file input that lived inside the Project panel, so the
 * menu did nothing whenever that panel was shut, and in a narrow window the
 * panel could not be opened at all. Needs `npm run test:build` first.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const zlib = require('node:zlib');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-check-')));
const URL = process.env.PERF_URL || pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;

process.on('unhandledRejection', (err) => {
  console.error(`  FAIL ${err && err.message}`);
  app.exit(1);
});

const FOUNTAIN = `Title: Imported One

INT. TEA STALL - NIGHT

Steam rises. KAVI wipes the counter.

KAVI
(quietly)
நாளை பார்க்கலாம். We open at five.

CUT TO:
`;
const FDX = `<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Template="No" Version="5"><Content>
<Paragraph Type="Scene Heading"><Text>EXT. HARBOUR - DAWN</Text></Paragraph>
<Paragraph Type="Action"><Text>Boats knock together.</Text></Paragraph>
<Paragraph Type="Character"><Text>MEENA</Text></Paragraph>
<Paragraph Type="Dialogue"><Text>He is late again.</Text></Paragraph>
</Content></FinalDraft>`;
const FILES = [
  ['one.fountain', Buffer.from(FOUNTAIN), 'INT. TEA STALL - NIGHT'],
  ['two.fdx', Buffer.from(FDX), 'EXT. HARBOUR - DAWN'],
  ['three.txt', Buffer.from(FOUNTAIN.replace(/^Title.*\n\n/, '').replace('TEA STALL', 'BUS STAND')), 'INT. BUS STAND - NIGHT'],
  ['four.fdx.gz', zlib.gzipSync(FDX.replace('HARBOUR', 'QUARRY')), 'EXT. QUARRY - DAWN'],
  ['five.json', Buffer.from(JSON.stringify({ elements: [{ type: 'scene_heading', text: 'INT. LIBRARY - DAY' }] })), 'INT. LIBRARY - DAY'],
].map(([name, bytes, first]) => ({ name, first, b64: bytes.toString('base64') }));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, width: 1300, height: 800 });
  const run = (code) => win.webContents.executeJavaScript(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const byText = (sel, text) => [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().startsWith(text));
    const shown = (el) => Boolean(el && el.checkVisibility() && el.getBoundingClientRect().width);
    // Count the pickers asked for, without putting one on the screen.
    if (!window.asked) {
      window.asked = [];
      HTMLInputElement.prototype.click = function click() { if (this.type === 'file') window.asked.push(this); };
    }
    const dock = (name) => byText('.dock__item', name);
    const fromMenu = async () => {
      const n = window.asked.length;
      byText('.menubar__title', 'File').click(); await wait(80);
      byText('.menubar__list button', 'Import').click(); await wait(80);
      return window.asked.length === n + 1;
    };
    ${code}
  })()`, true);

  await win.loadURL(URL);
  await new Promise((r) => setTimeout(r, 1200));
  await run(`byText('button', 'Continue as a guest').click(); await wait(1200);`);

  let bad = 0;
  const ok = (pass, label, detail) => {
    if (!pass) bad += 1;
    console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
  };

  ok(await run('return fromMenu();'), 'File > Import opens the picker with the Project panel open');
  ok(await run(`const n = window.asked.length; byText('.sidebar button', 'Import').click(); return window.asked.length === n + 1;`), 'so does Import in the panel');
  ok(await run(`dock('Comments').click(); await wait(100); return fromMenu();`), 'and the menu, with another panel open');
  ok(await run(`dock('Comments').click(); await wait(100); return !document.querySelector('.sidebar') && fromMenu();`), 'and with no panel open');

  const give = (file) => run(`
    const file = ${JSON.stringify(file)};
    const bytes = Uint8Array.from(atob(file.b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bytes], file.name));
    const input = window.asked.at(-1);
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(700);
    return { first: document.querySelector('.row__input')?.value, notice: document.querySelector('.notice span')?.textContent };`);
  for (const file of FILES) {
    const got = await give(file);
    ok(got.first === file.first && /^Imported/.test(got.notice), `${file.name} becomes the open script`, got);
  }
  const refused = await give({ name: 'photo.txt', b64: Buffer.from(Array.from({ length: 600 }, (_, i) => (i * 73) % 256)).toString('base64') });
  ok(/^Could not import/.test(refused.notice), 'a file that is not a script is refused out loud', refused);

  // Smaller than the space a panel needs beside the page.
  win.setContentSize(640, 600);
  await win.loadURL(URL);
  await new Promise((r) => setTimeout(r, 1500));
  ok(await run(`return !document.querySelector('.sidebar') && shown(document.querySelector('.row__input'));`), 'a narrow window opens on the script');
  ok(await run('return fromMenu();'), 'File > Import opens the picker there');
  ok(await run(`dock('Project').click(); await wait(400); const b = byText('.sidebar button', 'Import'); if (!shown(b)) return false;
    b.scrollIntoView(); const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));`), 'and the Project panel can be opened, with Import in reach');
  await run(`byText('.sidebar button', 'Import').click();`);
  const last = await give({ ...FILES[0], name: 'narrow.fountain' });
  ok(last.first === FILES[0].first && await run(`return !document.querySelector('.sidebar');`), 'after importing, the panel makes way for the script', last);
  if (process.env.SHOT) {
    await run(`dock('Project').click(); await wait(700);`);
    fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  }
  app.exit(bad ? 1 : 0);
});
