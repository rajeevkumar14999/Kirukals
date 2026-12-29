// The console's service, run here against a real SQLite with the real tables.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { countDownloads, csv, dayOf, newEachDay, people, summary } from '../console/src/figures.js';
import worker from '../console/src/worker.js';

const ok = (c, l) => { console.log((c ? '  ok   ' : '  FAIL ') + l); if (!c) process.exitCode = 1; };
const eq = (a, b, l) => { const same = JSON.stringify(a) === JSON.stringify(b); ok(same, l); if (!same) console.log('       got', JSON.stringify(a), '\n      want', JSON.stringify(b)); };

const sqlite = new DatabaseSync(':memory:');
for (const f of ['0001_init', '0002_sign_in', '0003_accounts']) sqlite.exec(readFileSync(new URL(`../console/migrations/${f}.sql`, import.meta.url), 'utf8'));
const statement = (sql, values = []) => {
  const args = /\?\d/.test(sql) ? [Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v]))] : values;
  return {
    bind: (...v) => statement(sql, v),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    write: !/^\s*SELECT/i.test(sql),
  };
};
const DB = { prepare: (sql) => statement(sql), batch: (all) => Promise.all(all.map((s) => (s.write ? s.run() : s.all()))) };
let allowed = true;
const asked = [];
const env = { DB, LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: allowed }; } }, CROWD: { limit: async () => ({ success: allowed }) }, ASSETS: { fetch: async () => new Response('the page') } };
const send = (url, body, more = {}) => worker.fetch(new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...more }), env);
const api = async (path, body) => (await send(`https://api.kirukals.in/v1/${path}`, body)).status;
const rows = () => sqlite.prepare('SELECT * FROM accounts ORDER BY joined_at, email').all();

console.log('registering, and signing in with it');
const { secret } = await import('../console/public/secret.js');
const key = await secret(' Asha@Example.com', 'correct horse'), other = 'b'.repeat(64);
eq([key === await secret('asha@example.com', 'correct horse'), key === await secret('ben@example.com', 'correct horse'), /^[0-9a-f]{64}$/.test(key)], [true, false, true], 'what is sent for a password depends on the email too');
const asha = { name: 'Asha', email: 'Asha@Example.com', key, agreedTo: 1 };
eq(await api('sign-in', asha), 401, 'nobody signs in before registering');
eq(await api('register', { ...asha, agreedTo: undefined }), 403, 'nobody is kept who was not shown the notice');
eq(await api('register', { ...asha, script: 'INT. HOUSE' }), 201, 'registering works');
eq([rows()[0].email, rows()[0].name, JSON.stringify(rows()).includes(key), JSON.stringify(rows()).includes('HOUSE')], ['asha@example.com', 'Asha', false, false], 'and keeps the name and email, not what stands for the password, nor anything else sent');
eq([await api('register', { ...asha, name: 'Mallory', key: other }), rows()[0].name], [409, 'Asha'], 'an email can be registered only once');
eq([await api('sign-in', asha), await api('sign-in', { ...asha, key: other }), await api('sign-in', { ...asha, email: 'ben@example.com' })], [200, 401, 401], 'only that email with its own password signs in');
const pc = crypto.randomUUID(), pcs = () => sqlite.prepare('SELECT email, id, version FROM computers').all().map((r) => Object.values(r));
eq(pcs(), [], 'the website is not counted as a computer');
await api('sign-in', { ...asha, key: other, computer: pc, version: '1.10.10' });
eq(pcs(), [], 'nor is a refused one');
await api('sign-in', { ...asha, computer: pc, version: '1.10.10' }); await api('sign-in', { ...asha, computer: pc, version: '1.10.11' });
eq(pcs(), [['asha@example.com', pc, '1.10.11']], 'the app’s computer is, once, with its latest version');
eq([await api('downloaded', { ...asha, key: other }), rows()[0].downloaded_at, await api('downloaded', asha), rows()[0].downloaded_at > 0], [401, null, 204, true], 'a download is noted for somebody signed in');
const next = await secret(asha.email, 'battery staple');
eq([await api('password', { ...asha, key: other, newKey: next }), await api('password', { ...asha, newKey: 'x' }), await api('sign-in', asha)], [401, 400, 200], 'a password is not changed without the old one');
eq([await api('password', { ...asha, newKey: next }), await api('sign-in', asha), await api('sign-in', { ...asha, key: next })], [204, 401, 200], 'and with it, the old one stops working');
const bad = ['{', '[]', 'null', { ...asha, key: 5 }, { ...asha, key: 'A'.repeat(64) }, { ...asha, email: 'nope' }, { ...asha, email: { x: 1 } }, { ...asha, name: '   ' }, { ...asha, name: 'x'.repeat(121) }, 'x'.repeat(5000)];
eq([...new Set(await Promise.all(bad.map((b) => api('register', b))))], [400], 'nonsense is refused');
allowed = false; eq(await api('sign-in', asha), 429, 'guessing is slowed down'); allowed = true;
ok(asked.includes('account asha@example.com'), 'for each email, wherever the guesses come from');
eq([await api('nothing', asha), (await worker.fetch(new Request('https://api.kirukals.in/v1/register'), env)).status], [404, 405], 'there is nothing else there');
eq((await worker.fetch(new Request('https://api.kirukals.in/api/people'), env)).status, 404, 'the app’s address does not give the list out');
const cors = async (origin, method = 'POST', e = env, at = 'https://api.kirukals.in') => { const r = await worker.fetch(new Request(`${at}/v1/sign-in`, { method, headers: { Origin: origin }, body: method === 'POST' ? JSON.stringify({ ...asha, key: next }) : undefined }), e); return [r.status, r.headers.get('access-control-allow-origin')]; };
eq([await cors('https://kirukals.in', 'OPTIONS'), await cors('https://kirukals.in'), await cors('https://evil.example'), await cors('http://localhost:5490')], [[204, 'https://kirukals.in'], [200, 'https://kirukals.in'], [403, null], [403, null]], 'a browser may ask from the website and from no other site');
eq(await cors('http://localhost:5490', 'POST', { ...env, LOCAL: '1' }, 'http://localhost:5495'), [200, 'http://localhost:5490'], 'on this computer the website here may too');

console.log('who may look');
const C = 'https://console.kirukals.in', ME = 'owner@example.com', PW = 'a long enough password';
const locked = { ...env, OWNER_EMAIL: ME, OWNER_PASSWORD: PW };
const enter = (body, e = locked, headers = {}) => worker.fetch(new Request(`${C}/api/sign-in`, { method: 'POST', body: JSON.stringify(body), headers: { Origin: C, 'Content-Type': 'application/json', ...headers } }), e);
const look = async (path, cookie, e = locked) => (await worker.fetch(new Request(C + path, { headers: cookie ? { Cookie: cookie } : {} }), e)).status;
const inside = ['/api/summary', '/api/people', '/api/people.csv', '/console.js', '/index.html', '/anything'];
const wrong = { 'a wrong password': { email: ME, password: 'a long enough passwore' }, 'a wrong email': { email: 'x@example.com', password: PW }, 'no password': { email: ME }, 'a password that is not text': { email: ME, password: { length: 22 } }, 'nothing': null };
for (const [what, body] of Object.entries(wrong)) { const r = await enter(body); eq([r.status, r.headers.get('set-cookie')], [401, null], `${what} is refused`); }
eq((await enter({ email: ME, password: '' }, { ...env, OWNER_EMAIL: ME, OWNER_PASSWORD: '' })).status, 503, 'nobody gets in before a password is set');
eq((await enter({ email: ME, password: 'short' }, { ...locked, OWNER_PASSWORD: 'short' })).status, 503, 'or with a short one');
eq((await enter({ email: ME, password: PW }, locked, { Origin: 'https://evil.example' })).status, 403, 'another site cannot sign the owner in');
allowed = false; eq((await enter({ email: ME, password: PW })).status, 429, 'guessing is slowed down'); allowed = true;
const entered = await enter({ email: ` ${ME.toUpperCase()}`, password: PW }), given = entered.headers.get('set-cookie'), cookie = given.split(';')[0];
eq([entered.status, ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/'].every((x) => given.includes(x)), /Domain/i.test(given)], [204, true, false], 'the right email and password open it, with a cookie kept to this site');
ok(!JSON.stringify(sqlite.prepare('SELECT * FROM sessions').all()).includes(cookie.split('=')[1]), 'the cookie itself is not kept');
eq(await Promise.all(inside.map((p) => look(p, cookie))), Array(inside.length).fill(200), 'signed in, everything opens');
eq(await Promise.all(inside.map((p) => look(p))), Array(inside.length).fill(401), 'and without it nothing does');
eq([await look('/api/people', `__Host-console=${'0'.repeat(64)}`), await look('/api/people', '__Host-console=x')], [401, 401], 'a made-up cookie is refused');
eq(await look('/api/people', cookie, { ...locked, OWNER_PASSWORD: 'another long password' }), 401, 'changing the password signs everybody out');
sqlite.exec('UPDATE sessions SET until = until - 13 * 3600');
eq(await look('/api/people', cookie), 401, 'it ends after twelve hours');
sqlite.exec('UPDATE sessions SET until = until + 13 * 3600');
const again = (await enter({ email: ME, password: PW })).headers.get('set-cookie').split(';')[0];
const left = await worker.fetch(new Request(`${C}/api/sign-out`, { method: 'POST', body: '{}', headers: { Origin: C, 'Content-Type': 'application/json', Cookie: again } }), locked);
eq([left.status, await look('/api/people', again), await look('/api/people', cookie)], [204, 401, 200], 'signing out ends that one');
eq([await look('/api/people', cookie, { ...locked, LOCAL: '1' }), (await worker.fetch(new Request('https://evil.example/'), { ...locked, LOCAL: '1' })).status, (await worker.fetch(new Request('http://localhost/'), locked)).status], [200, 404, 404], 'it answers only at its own address');

console.log('the numbers');
const T = Math.floor(Date.now() / 1000), DAY = 86400;
sqlite.exec('DELETE FROM accounts; DELETE FROM computers;');
const put = (email, name, joined, ...on) => {
  sqlite.prepare("INSERT INTO accounts VALUES (?, ?, 's', 'h', 1, ?, NULL)").run(email, name, T - joined * DAY);
  on.forEach(([version, used], i) => sqlite.prepare('INSERT INTO computers VALUES (?, ?, ?, ?)').run(email, String(i), version, T - used * DAY));
};
put('a@example.com', 'New Name', 50, ['1.10.10', 40], ['1.10.11', 1]); put('b@example.com', '=cmd|"x"', 3, ['1.10.10', 3]);
put('c_d@example.com', 'Gone', 90, ['1.10.10', 60]); put('e@example.com', 'Only Registered', 2);
const list = await people(env, { sort: 'used' });
eq(list.rows.map((r) => [r.email, r.name, r.version, r.computers]), [['a@example.com', 'New Name', '1.10.11', 2], ['b@example.com', '=cmd|"x"', '1.10.10', 1], ['c_d@example.com', 'Gone', '1.10.10', 1], ['e@example.com', 'Only Registered', null, 0]], 'one row for each email, however many computers');
eq([(await people(env, { q: 'NEW' })).total, (await people(env, { q: '_' })).total, (await people(env, { q: "'; DROP TABLE accounts" })).total], [1, 1, 0], 'searching takes what is typed literally');
eq((await people(env, { sort: 'name; DROP' })).total, 4, 'and so does sorting');
ok((await csv(env)).includes(`"'=cmd|""x"""`), 'a name cannot become a formula in the spreadsheet');
const github = (n) => async () => Response.json([{ tag_name: 'v1.10.9', assets: [{ name: 'K.exe', download_count: n }, { name: 'K.exe.blockmap', download_count: 99 }] }]);
await countDownloads(env, github(10), T - 2 * DAY); await countDownloads(env, github(14), T - DAY); await countDownloads(env, github(12), T - DAY); await countDownloads(env, github(20), T);
const s = await summary(env, fetch, T);
eq([s.people, s.fresh, s.active, s.computers, s.downloads, s.visits], [4, 2, 2, 4, 20, null], 'people, new, active, computers, downloads, and no visits until connected');
eq(s.days.slice(-3).map((d) => d.downloads), [null, 4, 6], 'downloads by day, with the first left out');
eq([s.days.length, s.days.at(-1).day, s.days.reduce((n, d) => n + d.people, 0)], [30, dayOf(T), 2], 'thirty days, each person on the day they registered');
eq(newEachDay([{ day: '1', version: 'a', count: 5 }, { day: '2', version: 'a', count: 6 }, { day: '3', version: 'b', count: 2 }]).days, { 1: null, 2: 1, 3: 2 }, 'a deleted release keeps its count');
const broken = await summary({ ...env, STATS_TOKEN: 'x', STATS_ACCOUNT: 'x' }, async () => Response.json({ errors: [{ message: 'no' }] }, { status: 403 }), T);
eq([broken.people, broken.visits, !!broken.trouble], [4, null, true], 'if visits cannot be read, the rest still shows and says so');

let question;
const seen = await summary({ ...env, STATS_TOKEN: 'the-token', STATS_ACCOUNT: 'acc' }, async (url, o) => { question = { url, by: o.headers.Authorization, ...JSON.parse(o.body).variables }; return Response.json({ data: { viewer: { accounts: [{ rumPageloadEventsAdaptiveGroups: [{ sum: { visits: 7 }, dimensions: { date: dayOf(T) } }, { sum: { visits: 5 }, dimensions: { date: dayOf(T - DAY) } }] }] } } }); }, T);
eq([seen.visits, seen.trouble, seen.days.slice(-3).map((d) => d.visits)], [12, null, [0, 5, 7]], 'visits are added up and shown by day');
eq(question, { url: 'https://api.cloudflare.com/client/v4/graphql', by: 'Bearer the-token', account: 'acc', host: 'kirukals.in', from: dayOf(T - 29 * DAY) }, 'for the website only, over thirty days');

console.log('removing somebody');
const off = (origin, type = 'application/json', who = cookie) => worker.fetch(new Request(`${C}/api/remove`, { method: 'POST', body: '{"email":"a@example.com"}', headers: { Origin: origin, 'Content-Type': type, Cookie: who } }), locked);
eq([(await off('https://evil.example')).status, (await off(C, 'text/plain')).status, (await off(C, undefined, '')).status, rows().length], [403, 403, 401, 4], 'another site cannot do it, nor somebody not signed in');
eq([await (await off(C)).json(), rows().length], [{ removed: 1 }, 3], 'the console can');
eq(sqlite.prepare("SELECT COUNT(*) n FROM computers WHERE email = 'a@example.com'").get().n, 0, 'with all their computers');

console.log('a forgotten password');
const renew = (origin, body, who = cookie) => worker.fetch(new Request(`${C}/api/password`, { method: 'POST', body: JSON.stringify(body), headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: who } }), locked);
const given2 = { email: 'b@example.com', key: 'c'.repeat(64) };
eq([(await renew('https://evil.example', given2)).status, (await renew(C, given2, '')).status, (await renew(C, { ...given2, key: 'x' })).status, await api('sign-in', given2)], [403, 401, 400, 401], 'nobody else can replace one');
eq([await (await renew(C, given2)).json(), await api('sign-in', given2), await (await renew(C, { ...given2, email: 'z@example.com' })).json()], [{ changed: 1 }, 200, { changed: 0 }], 'the owner can');
const page = await worker.fetch(new Request(`${C}/`), locked);
ok(/default-src 'none'/.test(page.headers.get('content-security-policy')) && /no-store.*no-transform/.test(page.headers.get('cache-control')) && /noindex/.test(page.headers.get('x-robots-tag')), 'its pages are guarded, not stored and not searchable');
