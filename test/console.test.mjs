// The console's service, run here against a real SQLite with the real tables.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { countDownloads, csv, dayOf, newEachDay, people, summary } from '../console/src/figures.js';
import worker from '../console/src/worker.js';

const ok = (c, l) => { console.log((c ? '  ok   ' : '  FAIL ') + l); if (!c) process.exitCode = 1; };
const eq = (a, b, l) => { const same = JSON.stringify(a) === JSON.stringify(b); ok(same, l); if (!same) console.log('       got', JSON.stringify(a), '\n      want', JSON.stringify(b)); };

const sqlite = new DatabaseSync(':memory:');
for (const f of ['0001_init', '0002_sign_in']) sqlite.exec(readFileSync(new URL(`../console/migrations/${f}.sql`, import.meta.url), 'utf8'));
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
const env = { DB, LIMIT: { limit: async () => ({ success: allowed }) }, ASSETS: { fetch: async () => new Response('the page') } };
const send = (url, body, more = {}) => worker.fetch(new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...more }), env);
const api = async (path, body) => (await send(`https://api.kirukals.in/v1/${path}`, body)).status;
const rows = () => sqlite.prepare('SELECT * FROM people ORDER BY joined_at, id').all();

console.log('what the app may say');
const id = crypto.randomUUID(), key = 'a'.repeat(64);
const asha = { id, key, name: 'Asha', email: 'Asha@Example.com', version: '1.10.10', agreedTo: 1 };
eq(await api('register', asha), 204, 'somebody who agreed is listed');
eq([rows()[0].email, rows()[0].name], ['asha@example.com', 'Asha'], 'with their name and email');
ok(!JSON.stringify(rows()).includes(key), 'their app’s key is kept only as a hash');
eq(await api('register', { ...asha, id: crypto.randomUUID(), agreedTo: undefined }), 403, 'nobody is listed who did not agree');
eq(await api('register', { ...asha, script: 'INT. HOUSE', password: 'x' }), 204, 'anything else it sends');
ok(!JSON.stringify(rows()).includes('HOUSE'), 'is dropped');
eq(await api('register', { ...asha, name: 'Mallory', key: 'b'.repeat(64) }), 409, 'another app cannot change the row');
eq(await api('opened', { id, key: 'b'.repeat(64), version: '1.10.11' }), 410, 'or say it was opened');
eq(await api('forget', { id, key: 'b'.repeat(64) }), 204, 'or remove it');
eq(rows().map((r) => [r.name, r.version]), [['Asha', '1.10.10']], 'and nothing changed');
eq([await api('opened', { id, key, version: '1.10.11' }), rows()[0].version], [204, '1.10.11'], 'their own app can say it was opened');
const bad = ['{', '[]', 'null', { ...asha, id: 'x' }, { ...asha, key: 5 }, { ...asha, email: 'nope' }, { ...asha, name: '   ' }, { ...asha, name: 'x'.repeat(121) }, { ...asha, version: '1' }, 'x'.repeat(5000)];
eq([...new Set(await Promise.all(bad.map((b) => api('register', b))))], [400], 'nonsense is refused');
allowed = false; eq(await api('register', asha), 429, 'a flood is slowed down'); allowed = true;
eq([await api('forget', { id, key }), rows().length], [204, 0], 'somebody can take themselves off the list');
eq([await api('nothing', asha), (await worker.fetch(new Request('https://api.kirukals.in/v1/register'), env)).status], [404, 405], 'there is nothing else there');
eq((await worker.fetch(new Request('https://api.kirukals.in/api/people'), env)).status, 404, 'the app’s address does not give the list out');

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
const put = (n, email, name, version, joined, used) => sqlite.prepare('INSERT INTO people VALUES (?, ?, ?, ?, ?, 1, ?, ?)').run(n, 'k', name, email, version, T - joined * DAY, T - used * DAY);
put('1', 'a@example.com', 'Old Name', '1.10.10', 50, 40); put('2', 'a@example.com', 'New Name', '1.10.11', 20, 1);
put('3', 'b@example.com', '=cmd|"x"', '1.10.10', 3, 3); put('4', 'c_d@example.com', 'Gone', '1.10.10', 90, 60);
const list = await people(env, { sort: 'used' });
eq(list.rows.map((r) => [r.email, r.name, r.version, r.computers]), [['a@example.com', 'New Name', '1.10.11', 2], ['b@example.com', '=cmd|"x"', '1.10.10', 1], ['c_d@example.com', 'Gone', '1.10.10', 1]], 'one row for each email, however many computers');
eq([(await people(env, { q: 'NEW' })).total, (await people(env, { q: '_' })).total, (await people(env, { q: "'; DROP TABLE people" })).total], [1, 1, 0], 'searching takes what is typed literally');
eq((await people(env, { sort: 'name; DROP' })).total, 3, 'and so does sorting');
ok((await csv(env)).includes(`"'=cmd|""x"""`), 'a name cannot become a formula in the spreadsheet');
const github = (n) => async () => Response.json([{ tag_name: 'v1.10.9', assets: [{ name: 'K.exe', download_count: n }, { name: 'K.exe.blockmap', download_count: 99 }] }]);
await countDownloads(env, github(10), T - 2 * DAY); await countDownloads(env, github(14), T - DAY); await countDownloads(env, github(12), T - DAY); await countDownloads(env, github(20), T);
const s = await summary(env, fetch, T);
eq([s.people, s.fresh, s.active, s.computers, s.downloads, s.visits], [3, 1, 2, 4, 20, null], 'people, new, active, computers, downloads, and no visits until connected');
eq(s.days.slice(-3).map((d) => d.downloads), [null, 4, 6], 'downloads by day, with the first left out');
eq([s.days.length, s.days.at(-1).day, s.days.reduce((n, d) => n + d.people, 0)], [30, dayOf(T), 1], 'thirty days, each person on the day they first came');
eq(newEachDay([{ day: '1', version: 'a', count: 5 }, { day: '2', version: 'a', count: 6 }, { day: '3', version: 'b', count: 2 }]).days, { 1: null, 2: 1, 3: 2 }, 'a deleted release keeps its count');
const broken = await summary({ ...env, STATS_TOKEN: 'x', STATS_ACCOUNT: 'x', STATS_SITE: 'x' }, async () => Response.json({ errors: [{ message: 'no' }] }, { status: 403 }), T);
eq([broken.people, broken.visits, !!broken.trouble], [3, null, true], 'if visits cannot be read, the rest still shows and says so');

console.log('removing somebody');
const off = (origin, type = 'application/json', who = cookie) => worker.fetch(new Request(`${C}/api/remove`, { method: 'POST', body: '{"email":"a@example.com"}', headers: { Origin: origin, 'Content-Type': type, Cookie: who } }), locked);
eq([(await off('https://evil.example')).status, (await off(C, 'text/plain')).status, (await off(C, undefined, '')).status, rows().length], [403, 403, 401, 4], 'another site cannot do it, nor somebody not signed in');
eq([await (await off(C)).json(), rows().length], [{ removed: 2 }, 2], 'the console can, on all their computers');
const page = await worker.fetch(new Request(`${C}/`), locked);
ok(/default-src 'none'/.test(page.headers.get('content-security-policy')) && /no-store.*no-transform/.test(page.headers.get('cache-control')) && /noindex/.test(page.headers.get('x-robots-tag')), 'its pages are guarded, not stored and not searchable');
