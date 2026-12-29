/** Signing in, in the real app, with a stand-in for api.kirukals.in. Needs `npm run test:build` first. */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'kirukals-check-')));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
process.on('unhandledRejection', (err) => { console.error(`  FAIL ${err && err.message}`); app.exit(1); });
let bad = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) bad += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const heard = [];
let status = 401;
const server = http.createServer((q, r) => {
  let text = '';
  q.on('data', (d) => { text += d; });
  q.on('end', () => {
    heard.push([q.method, q.url, JSON.parse(text)]);
    r.writeHead(status, { 'Content-Type': 'application/json' }).end(status === 200 ? JSON.stringify({ name: 'Asha', email: heard.at(-1)[2].email }) : undefined);
  });
});

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.KIRUKALS_API_URL = `http://127.0.0.1:${server.address().port}`;
  require('../electron/account.cjs').setUpAccount();
  const win = new BrowserWindow({
    width: 1300, height: 860, show: true, focusable: false,
    webPreferences: { backgroundThrottling: false, preload: path.join(__dirname, '..', 'electron', 'preload.cjs') },
  });
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`, true);
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault()); // it asks about unsaved work
  const page = path.join(__dirname, '..', 'dist', 'index.html');
  const open = () => run(`return [!!document.querySelector('.auth'), !!document.querySelector('.row__input')];`);
  const enter = (email, password, old) => run(`for (const [id, text] of Object.entries(${JSON.stringify({ email, password, ...(old && { old }) })})) {
      const box = document.getElementById('auth-' + id);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const go = document.querySelector('.sheet__submit'); go.click(); await wait(100);
    for (let i = 0; i < 100 && document.querySelector('.sheet__submit')?.disabled; i += 1) await wait(50);
    await wait(500); return document.querySelector('.sheet__alert')?.textContent || '';`);
  const again = async () => { await run('localStorage.removeItem("kirukals.session"); sessionStorage.clear();'); await win.loadFile(page); await wait(1200); };

  await win.loadFile(page); await wait(1200);
  eq([heard.length, await open(), await run(`return [!!document.getElementById('auth-name'), document.querySelector('.sheet__switch a').href];`)], [0, [true, false], [false, 'https://kirukals.in/account/']], 'it opens on signing in, and registering is on the website');
  if (process.env.SHOT) { await wait(1500); fs.writeFileSync(path.join(process.env.SHOT, 'signin.png'), (await win.webContents.capturePage()).toPNG()); }
  eq([(await enter('nobody@example.com', 'correct horse')).includes('Only an email registered'), await open()], [true, [true, false]], 'an email that is not registered does not get in');
  status = 200;
  await enter('asha@example.com', 'correct horse');
  const [method, url, body] = heard.at(-1);
  eq([method, url, Object.keys(body).sort(), body.email, JSON.stringify(heard).includes('horse')], ['POST', '/v1/sign-in', ['computer', 'email', 'key', 'version'], 'asha@example.com', false], 'a registered one is asked about without sending the password');
  eq(await open(), [false, true], 'and the editor opens');

  await run(`await window.kirukals.account.ask('sign-in', { email: 'a', script: 'INT. HOUSE' }); await window.kirukals.account.ask('scripts', { email: 'a' });`);
  eq([heard.length, Object.keys(heard.at(-1)[2]).sort()], [3, ['email', 'version']], 'the shell cannot be made to send anything else');

  // Nobody answers.
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  await again();
  eq([(await enter('ben@example.com', 'correct horse')).includes('Connect to the internet'), await open()], [true, [true, false]], 'without the internet nobody new gets in');
  await enter('asha@example.com', 'correct horse');
  eq(await open(), [false, true], 'and somebody who has been here does');
  app.exit(bad ? 1 : 0);
});
