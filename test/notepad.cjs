/** The notepad, with a real mouse and keyboard. Needs `npm run test:build` first. */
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
  const key = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode, modifiers }); await wait(200); };
  const type = async (text) => { await win.webContents.insertText(text); await wait(250); };
  const mid = (q) => run(`const b = document.querySelector(${JSON.stringify(q)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2];`);
  const press = (label) => run(`[...document.querySelectorAll('.notepad button')].find((b) => (b.getAttribute('aria-label') || b.textContent) === ${JSON.stringify(label)}).click(); await wait(250);`);
  const notes = () => run(`return document.querySelector('.notepad__text')?.value;`);
  const tabs = () => run(`return [...document.querySelectorAll('.notepad [role=tab]')].map((b) => b.textContent + (b.ariaSelected === 'true' ? '*' : ''));`);
  // What is stored for the documents beside the script, once saved.
  const bodies = async () => { await wait(1100); return run(`const k = Object.keys(localStorage).filter((x) => /^kirukals\\.doc\\./.test(x)).at(-1); return JSON.parse(localStorage[k]).documents.map((d) => d.body);`); };
  // The same answer electron/main.cjs gives.
  win.webContents.session.setPermissionRequestHandler((_c, permission, done) => done(permission === 'fullscreen'));
  const load = async () => { await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html')); await wait(1500); };
  const pull = async ([x, y], dx, dy) => { await mouse('left', x, y, 'mouseDown'); for (let s = 1; s <= 4; s += 1) await mouse('left', x + (dx * s) / 4, y + (dy * s) / 4, 'mouseMove'); await mouse('left', x + dx, y + dy, 'mouseUp'); await wait(200); };
  const box = () => run(`const b = document.querySelector('.notepad').getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round);`);

  await load();
  await run(`[...document.querySelectorAll('button')].find((b) => /guest/i.test(b.textContent)).click(); await wait(1500);`);
  const script = await run('return row(1).value;');

  await click('left', await mid('.topbar__right [aria-label="Notepad"]'));
  eq(await run(`return document.activeElement.className;`), 'notepad__text', 'the button in the top bar opens it, ready to type');
  await type('Ask about the coffee shop');
  await type('\nsecond line');
  eq([await notes(), await run(`return document.querySelector('.notepad__foot').textContent;`)], ['Ask about the coffee shop\nsecond line', 'Ln 2, Col 127 wordsSaved with the script'], 'it takes typing, and counts lines and words');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());

  await key('Z', ['control']);
  eq([await notes() !== 'Ask about the coffee shop\nsecond line', await run('return row(1).value;')], [true, script], 'Ctrl+Z undoes the note and not the script');
  await key('Y', ['control']);
  eq(await notes(), 'Ask about the coffee shop\nsecond line', 'and Ctrl+Y brings it back');

  await run(`row(1).focus(); row(1).setSelectionRange(0, 0);`);
  await type('Q');
  await run(`document.querySelector('.notepad__text').focus();`);
  await type('!');
  await run(`row(1).focus();`);
  await key('Z', ['control']);
  eq([await run('return row(1).value;'), await notes()], [script, 'Ask about the coffee shop\nsecond line!'], 'one Ctrl+Z in the script undoes the script, whatever was noted since');

  await run(`document.querySelector('.notepad__text').focus();`);
  await key('F', ['control']);
  await type('COFFEE');
  await key('Enter');
  eq(await run(`const t = document.querySelector('.notepad__text'); return [t.value.slice(t.selectionStart, t.selectionEnd), document.querySelectorAll('.modal').length];`), ['coffee', 0], 'Ctrl+F finds in the notes, not the script');
  await key('Escape');
  eq(await run(`return [!!document.querySelector('.notepad'), !!document.querySelector('.notepad__find')];`), [true, false], 'Escape closes the find bar and leaves the notepad');

  await run(`const t = document.querySelector('.notepad__text'); t.setSelectionRange(0, 0);`);
  const was = (await notes()).length;
  await press('Time/Date');
  eq((await notes()).length > was + 8, true, 'the time and date go in at the caret');

  await run(`const i = document.querySelector('.notepad input[type=file]'); const d = new DataTransfer(); d.items.add(new File([new Uint8Array([0xff, 0xfe, 0x95, 0x0b, 0x0d, 0, 0x0a, 0, 0x41, 0])], 'old.txt')); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); await wait(400);`);
  eq([await tabs(), await notes()], [['Private Pad', 'old*'], '\u0b95\nA'], 'a text file opens in a tab of its own, Tamil and all');

  await press('New note');
  await type('third');
  await run(`document.querySelectorAll('.notepad [role=tab]')[1].click(); await wait(250);`);
  await type('B');
  await run(`document.querySelectorAll('.notepad [role=tab]')[2].click(); await wait(250);`);
  await key('Z', ['control']);
  eq([await tabs(), await notes(), await bodies()], [['Private Pad', 'old', 'Note 3*'], '', ['\u0b95\nAB', '']], 'Ctrl+Z in one note leaves the others alone');
  await key('Y', ['control']);

  await run(`document.querySelectorAll('.notepad [role=tab]')[2].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(250);`);
  await type('Casting');
  await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(250);`);
  eq(await tabs(), ['Private Pad', 'old', 'Casting*'], 'a note can be renamed');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());

  await press('Delete Casting');
  eq([(await tabs()).length, await run(`return !!document.querySelector('.notepad__ask');`)], [3, true], 'deleting a note with words in it asks first');
  await press('Delete');
  eq(await tabs(), ['Private Pad', 'old*'], 'and then does');

  await press('Full screen');
  await wait(1200);
  eq(await run(`const b = document.querySelector('.notepad').getBoundingClientRect(); return [document.fullscreenElement?.className, b.width === screen.width, b.height === screen.height];`), ['notepad notepad--full', true, true], 'it fills the whole screen');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT.replace('.png', '2.png'), (await win.webContents.capturePage()).toPNG());
  await press('Leave full screen');
  await wait(1200);
  await run(`document.querySelectorAll('.notepad [role=tab]')[0].click(); await wait(250);`);

  await run(`document.querySelectorAll('.notepad__tools button')[4].click(); await wait(200);`);
  eq(await run(`return document.querySelector('.notepad__text').wrap;`), 'off', 'word wrap can be turned off');

  const [x, y, w, h] = await box();
  await pull(await mid('.notepad__bar b'), -200, 30);
  await pull(await mid('.notepad__corner'), 50, -40);
  const moved = await box();
  eq(moved, [x - 200, y + 30, w + 50, h - 40], 'it can be moved and sized');
  await pull(await mid('.notepad__bar b'), 3000, -3000);
  const edge = await box();
  eq(edge[0] + edge[2] <= await run('return innerWidth;') && edge[1] >= 0, true, 'but not off the screen');

  const text = await notes();
  await wait(1200);
  await load();
  eq(await run(`return !!document.querySelector('.notepad');`), false, 'it starts closed');
  await run(`row(1).focus();`);
  await key('N', ['control', 'alt']);
  eq([await notes(), await box()], [text, edge], 'opened again, by shortcut, the notes and its place are as they were left');
  await press('Close the notepad');
  await run(`[...document.querySelectorAll('.doclist button')].find((b) => /Private Pad/.test(b.textContent)).click(); await wait(400);`);
  eq(await run(`return document.querySelector('.pad__sheet').value;`), text, 'the Private Pad page shows the same notes');
  app.exit(bad ? 1 : 0);
});
