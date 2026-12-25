/** Highlighting from the right-click menu, with a real mouse. Needs `npm run test:build` first. */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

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
  const win = new BrowserWindow({
    width: 1300, height: 860, show: true,
    webPreferences: { preload: path.join(__dirname, '..', 'electron', 'preload.cjs') },
  });
  const run = (code) => win.webContents.executeJavaScript(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const row = (i) => document.querySelectorAll('.row__input')[i];
    const marks = (i) => [...row(i).closest('.row').querySelectorAll('.row__highlight mark')].map((m) => [m.className.slice(3), m.textContent]);
    ${code}
  })()`, true);
  const mouse = async (button, x, y, type) => { win.webContents.sendInputEvent({ type, button, x: Math.round(x), y: Math.round(y), clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] }); await wait(60); };
  const click = async (button, [x, y]) => { await mouse(button, x, y, 'mouseDown'); await mouse(button, x, y, 'mouseUp'); await wait(250); };
  // The middle of a character on the first row of a line.
  const at = (i, ch) => run(`const m = row(i).closest('.row').querySelector('.row__mirror'); const r = document.createRange(); const w = document.createTreeWalker(m, NodeFilter.SHOW_TEXT); let n = w.nextNode(), c = ${ch}; while (c >= n.length) { c -= n.length; n = w.nextNode(); } r.setStart(n, c); r.setEnd(n, c + 1); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2];`.replace('row(i)', `row(${i})`));
  const pick = (name) => run(`const b = [...document.querySelectorAll('.hlmenu button')].find((x) => (x.getAttribute('aria-label') || x.textContent) === ${JSON.stringify(name)}); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); b.click(); await wait(350);`);

  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  await wait(1200);
  await run(`[...document.querySelectorAll('button')].find((b) => /guest/i.test(b.textContent)).click(); await wait(1500);`);

  // "Rain streaks the window. MAYA, 30s, ..."
  await run(`row(1).focus(); row(1).setSelectionRange(5, 12);`);
  await click('right', await at(1, 8));
  eq(await run(`return [document.querySelector('.hlmenu p')?.textContent, row(1).selectionStart, row(1).selectionEnd];`), ['Highlight', 5, 12], 'a right click on a selection opens the menu and keeps it');
  await pick('Yellow');
  eq(await run(`return [marks(1), !!document.querySelector('.hlmenu'), row(1).selectionStart, row(1).selectionEnd];`), [[['yellow', 'streaks']], false, 12, 12], 'the words are highlighted, and let go of');

  await run(`const t = row(1); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'The ' + t.value); t.dispatchEvent(new Event('input', { bubbles: true })); await wait(300);`);
  eq(await run('return marks(1);'), [['yellow', 'streaks']], 'the colour follows the words as the line is edited');

  await run(`row(1).setSelectionRange(9, 13);`);
  await click('right', await at(1, 11));
  await pick('Pink');
  eq(await run('return marks(1);'), [['pink', 'stre'], ['yellow', 'aks']], 'another colour over part of it replaces only that part');

  await run(`row(1).setSelectionRange(0, 0);`);
  await click('right', await at(4, 2));
  eq(await run(`return [document.querySelector('.hlmenu'), marks(4)];`), [null, []], 'with nothing selected, a right click offers no highlighting');
  await run(`row(4).focus(); row(4).select();`);
  await click('right', await at(4, 2));
  await pick('Blue');
  eq(await run('return marks(4)[0][0] + marks(4)[0][1].length === "blue" + row(4).value.length;'), true, 'a whole line can be selected and highlighted');

  // Drag from the action down into the dialogue.
  const [ax, ay] = await at(1, 20);
  const [bx, by] = await at(4, 8);
  await mouse('left', ax, ay, 'mouseDown');
  for (let s = 1; s <= 6; s += 1) await mouse('left', ax + ((bx - ax) * s) / 6, ay + ((by - ay) * s) / 6, 'mouseMove');
  await mouse('left', bx, by, 'mouseUp');
  await wait(200);
  await click('right', await at(2, 1));
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  await pick('Green');
  eq(await run(`return [marks(1).at(-1)[0], marks(2), marks(3).length, marks(4).map((m) => m[0])];`), ['green', [['green', 'MAYA']], 1, ['green', 'blue']], 'a selection over several lines is highlighted in every one');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT.replace('.png', '2.png'), (await win.webContents.capturePage()).toPNG());

  await run(`row(2).focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); await wait(400);`);
  eq(await run('return [marks(2), marks(4).map((m) => m[0])];'), [[], ['blue']], 'one undo takes all of that back');

  await run(`row(4).focus(); row(4).select();`);
  await click('right', await at(4, 2));
  await pick('Remove highlight');
  eq(await run('return marks(4);'), [], 'and it can be removed');

  // The clipboard is the person's, so catch what would go on it instead.
  await run(`window.clip = []; for (const kind of ['copy', 'cut']) document.addEventListener(kind, (e) => { const t = e.target; clip.push([kind, t.value.slice(t.selectionStart, t.selectionEnd)]); e.preventDefault(); }, true); row(1).focus(); row(1).setSelectionRange(4, 8);`);
  await click('right', await at(1, 5));
  await run(`[...document.querySelectorAll('.hlmenu button')].find((b) => b.textContent.startsWith('Copy')).click(); await wait(200);`);
  await click('right', await at(1, 5));
  await run(`[...document.querySelectorAll('.hlmenu button')].find((b) => b.textContent.startsWith('Cut')).click(); await wait(200);`);
  eq(await run('return clip;'), [['copy', 'Rain'], ['cut', 'Rain']], 'Copy and Cut take what is selected');

  await click('right', await at(1, 5));
  eq(await run(`return !!document.querySelector('.hlmenu');`), true, 'the menu opens again');
  await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(150);`);
  eq(await run(`return document.querySelector('.hlmenu');`), null, 'Escape closes the menu');

  await wait(1200);
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  await wait(1500);
  eq(await run('return marks(1).length;'), 2, 'highlights are still there when the app is opened again');
  app.exit(bad ? 1 : 0);
});
