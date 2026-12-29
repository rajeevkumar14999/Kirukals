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

// Windows stops drawing a window that another one covers, and animation and
// scrolling stop with it. Somebody is probably using this computer.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.whenReady().then(async () => {
  nativeTheme.themeSource = 'light';
  await wait(800);
  const win = new BrowserWindow({ webPreferences: { backgroundThrottling: false }, width: 1366, height: 860, focusable: false, useContentSize: true, show: true });
  win.setIgnoreMouseEvents(true); // the wheel would scroll the page away from what is being measured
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
  for (const page of ['/', '/download/', '/account/', '/privacy/', '/404.html']) {
    await go(page);
    for (const l of await run(`return [...document.querySelectorAll('a[href], link[href], script[src], img[src]')].map((a) => a.href || a.src);`)) links.add(l.replace(/^https:\/\/kirukals\.in/, AT));
    eq(await run(`return [...document.images].filter((i) => i.loading !== 'lazy' && !i.naturalWidth).length;`), 0, `${page} shows its pictures`);
    eq(await run(`return [...document.querySelectorAll('a[href*="#"]')].map((a) => new URL(a.href)).filter((u) => u.pathname === location.pathname && u.hash && !document.querySelector(u.hash)).map(String);`), [], `${page} jumps to places that exist`);
  }
  const dead = [];
  for (const l of links) if (!/^mailto:/.test(l) && (!l.startsWith(AT) || !(await fetch(l, { method: 'HEAD' })).ok)) dead.push(l);
  eq(dead, [], `all ${links.size} links lead somewhere on the site`);
  eq((await fetch(`${AT}/nothing-here`)).status, 404, 'and a wrong address says so');

  // What a visitor's browser is told to refuse, and that it does.
  const { LIVE, LOCAL } = await import('../website/security.mjs');
  for (const page of ['/', '/download/', '/404.html', '/nothing-here', '/site.js', '/downloads/latest.yml']) {
    const { headers } = await fetch(AT + page);
    eq(Object.keys(LOCAL).filter((h) => headers.get(h) !== LOCAL[h]), [], `${page} is sent with every protection`);
  }
  const apache = fs.readFileSync(path.join(__dirname, '..', 'dist-site', '.htaccess'), 'utf8');
  eq(Object.entries(LIVE).filter(([h, v]) => !apache.includes(`Header always set ${h} "${v}"`)), [], 'and .htaccess has them for another host');
  await go('/');
  const before = errors.length;
  eq(await run(`const refused = new Set(); document.addEventListener('securitypolicyviolation', (e) => refused.add(e.effectiveDirective));
    const attempt = (what, go) => { try { go(); } catch { refused.add(what); } };
    attempt('inline code', () => { const p = document.createElement('p'); p.setAttribute('onclick', 'window.broken = 1'); p.click(); });
    attempt('foreign script', () => { document.createElement('script').src = 'https://example.invalid/x.js'; });
    attempt('raw html', () => document.body.insertAdjacentHTML('beforeend', '<b>x</b>'));
    new Image().src = 'https://example.invalid/x.png';
    await fetch('https://example.invalid/').catch(() => {}); await wait(300); return [[...refused].sort(), window.broken === undefined];`), [['connect-src', 'foreign script', 'img-src', 'inline code', 'raw html', 'require-trusted-types-for'], true], 'the browser refuses code, pictures and requests that are not the site’s own');
  errors.length = before; // those were on purpose

  await go('/download/');
  const said = await run(`return [null, document.querySelector('.hash').textContent, [...document.querySelectorAll('main a')].filter((a) => /downloads/.test(a.href)).length, document.querySelector('.get .btn').pathname];`);
  eq(said.slice(2), [0, '/account/'], 'the download asks people to register first');

  // Registering, with a stand-in for api.kirukals.in.
  await go('/account/');
  await shoot('account');
  const form = (answers) => `const sent = window.sent = []; const answers = ${JSON.stringify(answers)};
    window.fetch = async (url, o) => { sent.push([new URL(url).pathname, JSON.parse(o.body)]); const s = answers.shift(); if (!s) throw new Error('offline'); return new Response(s < 300 && s !== 204 ? JSON.stringify({ name: 'Asha <b>' }) : null, { status: s }); };
    const put = (id, v) => { document.getElementById(id).value = v; };
    const press = async () => { const n = sent.length; document.getElementById('go').click(); for (let i = 0; i < 80 && (sent.length === n || document.getElementById('go').disabled); i += 1) await wait(50); return document.getElementById('wrong').textContent; };
    const seen = (id) => document.getElementById(id).checkVisibility();`;
  eq(await run(`${form([])} put('name', 'Asha'); put('email', 'nope'); put('password', 'long enough'); document.getElementById('go').click(); await wait(100); put('email', 'a@example.com'); put('password', ''); document.getElementById('go').click(); await wait(100); return [sent.length, seen('get')];`), [0, false], 'a wrong email or no password is not sent, and there is no download yet');
  eq(await run(`${form([409, 0])} put('name', 'Asha'); put('email', ' Asha@Example.com'); put('password', 'correct horse');
    const said = [await press(), await press()]; return [...said, seen('get'), Object.keys(sent[0][1]).sort(), sent[0][0], sent[0][1].email, /^[0-9a-f]{64}$/.test(sent[0][1].key), JSON.stringify(sent).includes('horse')];`),
  ['That email is already registered. Log in instead.', 'Kirukals could not be reached. Check the internet and try again.', false, ['agreedTo', 'email', 'key', 'name'], '/v1/register', 'asha@example.com', true, false], 'somebody already registered is told so, and the password itself is never sent');
  eq(await run(`${form([401, 200])} document.getElementById('swap').click(); const name = seen('name'); put('password', 'correct horse'); const no = await press(); await press(); return [name, no, seen('get'), seen('account'), document.getElementById('hello').textContent, sent.map((s) => s[0])];`),
    [false, 'That email and password do not match.', true, false, 'Welcome, Asha <b>', ['/v1/sign-in', '/v1/sign-in']], 'logging in with the right password shows the download');
  await shoot('ready');
  said[0] = await run(`return document.getElementById('get').href;`);
  eq(await run(`const n = window.sent.length, get = document.getElementById('get'); get.addEventListener('click', (e) => e.preventDefault()); get.click(); await wait(100); return window.sent.slice(n).map((s) => [s[0], Object.keys(s[1])]);`), [['/v1/downloaded', ['email', 'key']]], 'and pressing it is noted');
  await go('/account/#forgot');
  eq(await run(`return [document.getElementById('forgot').open, document.getElementById('title').textContent];`), [true, 'Log in to download'], 'the app can lead to help with a forgotten password');
  await go('/download/');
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
    for (const page of ['/', '/download/', '/account/', '/privacy/']) {
      await go(page);
      eq(await run('return document.documentElement.scrollWidth - innerWidth <= 0 || [document.documentElement.scrollWidth, innerWidth];'), true, `${page} fits ${width} across`);
      if (width === 360) await shoot({ '/': 'phone', '/download/': 'phoneget', '/account/': 'phoneaccount', '/privacy/': 'phoneprivacy' }[page]);
    }
  }

  // The tools menu in the top bar, on a phone and on a computer.
  for (const width of [360, 768, 1000, 1366]) {
    win.setContentSize(width, 780);
    await go('/download/');
    eq(await run(`const m = document.querySelector('.menu'); m.querySelector('summary').click(); await wait(300);
      const p = m.querySelector('.menu__panel'), b = p.getBoundingClientRect(), bar = document.querySelector('.top__row');
      return [m.querySelectorAll('li a').length, b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight + 1, p.scrollWidth <= p.clientWidth, bar.scrollWidth <= bar.clientWidth, document.documentElement.scrollWidth <= innerWidth];`), [19, true, true, true, true], `the tools menu fits ${width}`);
    if (width !== 1000) await shoot(`menu-${width}`);
    eq(await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await wait(50); return [document.querySelector('.menu').open, document.activeElement.tagName];`), [false, 'SUMMARY'], 'and Escape closes it');
  }
  eq(await run(`return [...document.querySelectorAll('.top [aria-current]')].map((a) => a.textContent);`), ['Getting started', 'Getting started'], 'the bar says which page this is');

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
  // On the download page a crushed draft is thrown, so look all the way through one throw.
  const TURN = 7000, START = 1400;
  for (const width of [360, 600, 768, 899, 901, 1000, 1121, 1181, 1265, 1600]) {
    win.setContentSize(width, 700);
    await go('/download/');
    eq(await run(`await wait(300);
      const words = [...document.querySelectorAll('.get h1, .get p:not([hidden]), .get .btn')].flatMap((el) => { const r = document.createRange(); r.selectNodeContents(el); return el.matches('.btn') ? [el.getBoundingClientRect()] : [...r.getClientRects()].filter((b) => b.width > 20); }).concat(document.querySelector('.get .hold').getBoundingClientRect());
      const bar = document.querySelector('.top').getBoundingClientRect().bottom, bad = new Set();
      const all = document.getAnimations();
      all.forEach((a) => a.pause());
      for (const at of [0.03, 0.2, 0.35, 0.43, 0.47, 0.59, 0.63, 0.66, 0.7, 0.74, 0.77, 0.82]) {
        all.forEach((a) => { a.currentTime = ${START} + ${TURN} * (1 + at); });
        for (const p of document.querySelectorAll('.toss path')) {
          const a = p.getBoundingClientRect();
          if (!(a.width || a.height) || !p.checkVisibility({ opacityProperty: true })) continue;
          if (a.top < bar || words.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom - 6 && a.bottom > b.top + 6)) bad.add(p.closest('.doodle').className + ' ' + at);
        }
      }
      return [[...bad], document.documentElement.scrollWidth <= innerWidth];`), [[], true], `the thrown draft misses the words and the top bar at ${width}`);
  }
  await go('/download/');
  eq(await run(`const running = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.toss')).length;
    const before = running() > 0; document.querySelector('.get .hold').click(); await wait(700); return [before, running()];`), [true, 0], 'and can be paused');
  win.setContentSize(1265, 700);
  await go('/');
  const moving = `return document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.scene')).length`;
  eq(await run(`${moving} > 0;`), true, 'the drawings move');
  eq(await run(`document.querySelector('.hold').click(); await wait(700); ${moving};`), 0, 'and stop when paused');
  eq(await run(`return document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.btn')).length;`), 0, 'the buttons wait too');
  eq(await run(`document.querySelector('.hold').click(); await wait(100); ${moving} > 0;`), true, 'and go on again');
  // The buttons and the small icons move by themselves, and lift under the pointer.
  eq(await run(`return ['.hero .win path', '.hero .btn--main', '.top .drop', '.hero .go'].filter((s) => !document.querySelector(s).getAnimations({ subtree: true }).length);`), [], 'the icons on the buttons move');
  win.webContents.debugger.attach();
  const mouse = async (type, on, more) => {
    const [x, y] = await run(`const r = document.querySelector('${on}').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];`);
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...more });
    await wait(350);
  };
  const lifted = (on) => run(`return getComputedStyle(document.querySelector('${on}')).transform;`);
  for (const on of ['.hero .btn--main', '.hero .btn--line', '.top .btn']) {
    await mouse('mouseMoved', on);
    eq(await lifted(on), 'matrix(1, 0, 0, 1, -2, -3)', `${on} lifts under the pointer`);
  }
  await mouse('mouseMoved', '.hero h1');
  eq(await lifted('.top .btn'), 'none', 'and settles when it leaves');
  win.webContents.debugger.detach();

  // The first picture highlights, opens the notepad and types, when it is scrolled to.
  const states = `[...new Set(document.querySelector('.live').getAnimations({ subtree: true }).map((a) => a.playState))]`;
  eq(await run(`return [document.querySelector('.live').className, ${states}];`), ['live on wait', ['paused']], 'the picture waits until it is scrolled to');
  eq(await run(`document.querySelector('.live').scrollIntoView({ block: 'center', behavior: 'instant' }); await wait(700); return [document.querySelector('.live').className, ${states}];`), ['live on', ['running']], 'and then plays');
  const still = async (ms, x, y, w, h) => {
    const r = await run(`const l = document.querySelector('.live'); l.getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = ${ms}; }); l.querySelector('.live__hand').style.visibility = 'hidden'; await wait(400);
      const b = l.getBoundingClientRect(), u = b.width / 1899; return [b.left + ${x} * u, b.top + ${y} * u, ${w} * u, ${h} * u].map(Math.round);`);
    const shot = (await win.webContents.capturePage({ x: r[0], y: r[1], width: r[2], height: r[3] })).toBitmap();
    let dark = 0, green = 0;
    for (let i = 0; i < shot.length; i += 4) { if (shot[i + 1] < 120) dark += 1; if (shot[i + 1] - shot[i] > 40) green += 1; }
    return [dark > 20, green > 200];
  };
  const NOTES = [1232, 336, 610, 366], WORDS = [1223, 884, 440, 24];
  eq(await still(900, ...WORDS), [true, false], 'the words start without a highlight');
  eq(await still(2700, ...WORDS), [true, true], 'and get one');
  eq(await still(4950, ...NOTES), [false, false], 'the notepad opens empty');
  eq(await still(20000, ...NOTES), [true, false], 'and is typed into');
  eq(await run(`scrollTo({ top: 0, behavior: 'instant' }); await wait(400); return [document.querySelector('.live').className, ${states}];`), ['live on wait', ['paused']], 'leaving it sets it up to play again');

  // Every card has a drawing of its own. It moves on screen, waits off it, and stays off the words.
  for (const width of [360, 768, 1265]) {
    win.setContentSize(width, 700);
    await go('/');
    eq(await run(`const cards = [...document.querySelectorAll('.card')], art = cards.map((c) => c.querySelector('.art svg').innerHTML);
      const bad = new Set(), all = document.getAnimations().filter((a) => a.effect.target.closest('.art'));
      all.forEach((a) => a.pause());
      for (let at = 1; at < 9; at += 0.8) {
        all.forEach((a) => { a.currentTime = at * 1000; });
        for (const c of cards) {
          const edge = c.getBoundingClientRect(), words = [...c.querySelectorAll('h3, p')].map((el) => el.getBoundingClientRect());
          for (const p of c.querySelectorAll('.art path')) {
            const a = p.getBoundingClientRect();
            if (!(a.width || a.height) || !p.checkVisibility({ opacityProperty: true })) continue;
            if (a.left < edge.left || a.right > edge.right || a.top < edge.top || words.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top + 3)) bad.add(c.id);
          }
        }
      }
      return [new Set(art).size, [...bad]];`), [19, []], `all 19 cards have their own drawing, clear of the words, at ${width}`);
  }
  await go('/');
  eq(await run(`const going = (id) => document.getAnimations().some((a) => a.playState === 'running' && a.effect.target.closest('#' + id + ' .art'));
    const before = going('pitch-deck'); document.getElementById('pitch-deck').scrollIntoView({ behavior: 'instant' }); await wait(500); return [before, going('pitch-deck')];`), [false, true], 'a card moves only while it can be seen');
  win.webContents.debugger.attach();
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await go('/');
  eq(await run(`return [document.getAnimations().length, !!document.querySelector('.hold'), getComputedStyle(document.querySelector('.doodle .pen')).strokeDashoffset];`), [0, false, '0px'], 'for someone who asks for less motion they are finished drawings');
  await shoot('calm');
  eq(await run(`return [document.querySelector('.live').className, getComputedStyle(document.querySelector('.live__pad')).opacity, getComputedStyle(document.querySelector('.live__mark')).transform];`), ['live', '1', 'none'], 'the picture is the finished one');
  eq(await run(`return [...document.querySelectorAll('.card')].filter((c) => { const r = c.querySelector('.art svg').getBoundingClientRect(); return ![...c.querySelectorAll('.art .pen')].some((p) => p.checkVisibility({ opacityProperty: true }) && getComputedStyle(p).strokeDashoffset === '0px') || r.width < 60; }).map((c) => c.id);`), [], 'and so is the one on every card');
  await go('/download/');
  eq(await run(`const seen = (s) => document.querySelector(s).checkVisibility({ opacityProperty: true }); return [document.getAnimations().length, seen('.wad'), seen('.draft'), seen('.throw__on')];`), [0, true, false, false], 'and the draft stays crushed in the hand');
  win.webContents.debugger.detach();
  win.setContentSize(1366, 860);

  // The menu leads to each tool's card, even one that had been filtered away.
  await go('/');
  eq(await run(`document.querySelector('[data-show=write]').click(); document.querySelector('.menu summary').click();
    [...document.querySelectorAll('.menu li a')].find((a) => a.textContent === 'Budget').click(); await wait(1200);
    const card = document.querySelector(':target'), at = card?.getBoundingClientRect();
    return [card?.querySelector('h3').textContent, at?.top > 60 && at?.bottom < innerHeight, document.querySelector('.menu').open];`), ['Budget', true, false], 'the menu leads to a tool');
  await go('/');
  eq(await run(`return [...document.querySelectorAll('.menu li a')].every((a) => document.querySelector(new URL(a.href).hash)) && !/online|guest/i.test(document.body.innerText);`), true, 'and nothing offers the online editor');
  eq(errors, [], 'nothing went wrong in the console');
  leave(bad ? 1 : 0);
});
