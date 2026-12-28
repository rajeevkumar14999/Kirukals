/** The website: its links, its tool cards and its download. Needs `npm run website` first. */
const { app, BrowserWindow, nativeTheme } = require('electron');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-check-')));
const PORT = '5491';
const AT = `http://localhost:${PORT}`;
const server = spawn('node', [path.join(__dirname, '..', 'website', 'serve.mjs')], { env: { ...process.env, PORT }, stdio: 'ignore' });
const leave = (code) => { server.kill(); app.exit(code); };
process.on('unhandledRejection', (err) => { console.error(`  FAIL ${err && err.message}`); leave(1); });

let bad = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) bad += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'light';
  await wait(800);
  const win = new BrowserWindow({ width: 1366, height: 860, useContentSize: true, show: true });
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`, true);
  const go = async (to) => { await win.loadURL(AT + to); await wait(500); };
  // The editor holds on to a page with something unsaved. Nothing here is.
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  // The whole page, a screen at a time.
  const shoot = async (name) => {
    if (!process.env.SHOT) return;
    await wait(1500);
    const tall = await run('return Math.ceil(document.documentElement.scrollHeight / innerHeight);');
    for (let i = 0; i < tall; i += 1) {
      await run(`scrollTo({ top: ${i} * (innerHeight - 70), behavior: 'instant' }); await wait(250);`);
      fs.writeFileSync(path.join(process.env.SHOT, `${name}${i}.png`), (await win.webContents.capturePage()).toPNG());
    }
  };

  const links = new Set();
  for (const page of ['/', '/download/', '/404.html']) {
    await go(page);
    for (const l of await run(`return [...document.querySelectorAll('a[href], link[href], script[src], img[src]')].map((a) => a.href || a.src);`)) links.add(l.replace(/^https:\/\/kirukals\.in/, AT));
    eq(await run(`return [...document.images].filter((i) => i.loading !== 'lazy' && !i.naturalWidth).length;`), 0, `${page} shows its pictures`);
    eq(await run(`return [...document.querySelectorAll('a[href*="#"]')].map((a) => new URL(a.href)).filter((u) => u.pathname === location.pathname && u.hash && !document.querySelector(u.hash)).map(String);`), [], `${page} jumps to places that exist`);
  }
  const dead = [];
  for (const l of links) if (!l.startsWith(AT) || !(await fetch(l, { method: 'HEAD' })).ok) dead.push(l);
  eq(dead, [], `all ${links.size} links lead somewhere on the site`);
  eq((await fetch(`${AT}/nothing-here`)).status, 404, 'and a wrong address says so');

  await go('/download/');
  const said = await run(`return [document.getElementById('get').href, document.querySelector('.hash').textContent];`);
  const file = Buffer.from(await (await fetch(said[0])).arrayBuffer());
  eq(createHash('sha256').update(file).digest('hex').toUpperCase(), said[1], 'the download is the file whose hash is shown');
  const feed = await (await fetch(`${AT}/downloads/latest.yml`)).text();
  eq(feed.includes(createHash('sha512').update(file).digest('base64')), true, 'and the one the app would update to');
  await shoot('get');

  await go('/');
  eq(await run(`document.querySelector('[data-show=plan]').click(); return [...document.querySelectorAll('.grid > li:not([hidden]) h3')].map((h) => h.textContent);`), ['Locations', 'Actors', 'Costumes', 'Shot division', 'Shoot plan', 'Budget', 'Pitch deck'], 'the tools can be narrowed to one kind');
  await go('/');
  await shoot('home');

  for (const width of [360, 768]) {
    win.setContentSize(width, 780);
    for (const page of ['/', '/download/']) {
      await go(page);
      eq(await run('return document.documentElement.scrollWidth - innerWidth <= 0 || [document.documentElement.scrollWidth, innerWidth];'), true, `${page} fits ${width} across`);
      if (width === 360) await shoot(page === '/' ? 'phone' : 'phoneget');
    }
  }

  // The drawings: beside the words and never on them, and still when asked.
  const covering = `await wait(400);
    const hold = document.querySelector('.hold').getBoundingClientRect();
    const words = [...document.querySelectorAll('.hero h1, .hero p, .hero .btn')].flatMap((el) => { const r = document.createRange(); r.selectNodeContents(el); return el.matches('.btn') ? [el.getBoundingClientRect()] : [...r.getClientRects()].filter((b) => b.width > 20); }).concat(hold);
    return [...document.querySelectorAll('.scene .doodle')].filter((d) => [...d.querySelectorAll('path')].some((p) => { const a = p.getBoundingClientRect(); return (a.width || a.height) && words.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom - 6 && a.bottom > b.top + 6); })).map((d) => d.className);`;
  for (const width of [360, 600, 768, 840, 900, 1000, 1130, 1265]) {
    win.setContentSize(width, 700);
    await go('/');
    eq(await run(covering), [], `no drawing covers the words or the pause button at ${width}`);
  }
  const moving = `return document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.scene')).length`;
  eq(await run(`${moving} > 0;`), true, 'the drawings move');
  eq(await run(`document.querySelector('.hold').click(); await wait(100); ${moving};`), 0, 'and stop when paused');
  eq(await run(`document.querySelector('.hold').click(); await wait(100); ${moving} > 0;`), true, 'and go on again');
  win.webContents.debugger.attach();
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await go('/');
  eq(await run(`return [document.getAnimations().length, !!document.querySelector('.hold'), getComputedStyle(document.querySelector('.doodle .pen')).strokeDashoffset];`), [0, false, '0px'], 'for someone who asks for less motion they are finished drawings');
  await shoot('calm');
  win.webContents.debugger.detach();
  win.setContentSize(1366, 860);

  // Every card, followed into the editor.
  await go('/app/?open=budget');
  await run(`[...document.querySelectorAll('button')].find((b) => /guest/i.test(b.textContent)).click(); await wait(1200);`);
  eq(await run(`return [document.querySelector('.canvas h2, .canvas h1')?.textContent, location.search];`), ['Budget', ''], 'a card opens its tool once signed in, and only once');
  await go('/');
  const cards = await run(`return [...document.querySelectorAll('.card')].map((a) => [a.querySelector('h3').textContent, new URL(a.href).searchParams.get('open')]);`);
  const seen = `return (document.querySelector('.modal h2, .modal h3, .notepad__bar b') || document.querySelector('.canvas--sheet h2, .canvas--sheet h1') || document.querySelector('.sidebar h2, .panel h2, aside h2, aside h3'))?.textContent;`;
  const opened = {};
  for (const [name, open] of cards) {
    if (!open) continue;
    await go(`/app/?open=${open}`);
    await wait(500);
    // Guests are asked again in a new visit only if the session ended.
    await run(`const g = [...document.querySelectorAll('button')].find((b) => /continue as a guest/i.test(b.textContent)); if (g) { g.click(); await wait(1000); }`);
    opened[name] = await run(seen);
  }
  console.log(opened);
  eq(errors, [], 'nothing went wrong in the console');
  leave(bad ? 1 : 0);
});
