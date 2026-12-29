/** The numbers on the console. Days are Indian days. */
const IST = 330 * 60;
export const dayOf = (seconds) => new Date((seconds + IST) * 1000).toISOString().slice(0, 10);
const RELEASES = 'https://api.github.com/repos/rajeevkumar14999/Kirukals/releases?per_page=100';

/** Ask GitHub for the download counts and keep today's. Runs every hour. */
export async function countDownloads(env, get = fetch, now = Date.now() / 1000) {
  const answer = await get(RELEASES, { headers: { 'User-Agent': 'downloads-counter', Accept: 'application/vnd.github+json' } });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const keep = env.DB.prepare('INSERT INTO downloads (day, version, count) VALUES (?, ?, ?) ON CONFLICT (day, version) DO UPDATE SET count = MAX(count, excluded.count)');
  const rows = [];
  for (const r of await answer.json()) for (const a of r.assets) {
    if (a.name.endsWith('.exe')) rows.push(keep.bind(dayOf(now), r.tag_name.replace(/^v/, ''), a.download_count));
  }
  if (rows.length) await env.DB.batch(rows);
}

/**
 * New downloads on each day, from running totals. The first day counted has no
 * day before it to compare with, so it is null rather than a false peak.
 */
export function newEachDay(rows) {
  const first = rows.reduce((d, r) => (d && d < r.day ? d : r.day), '');
  const last = {}, days = {};
  for (const { day, version, count } of [...rows].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    if (day !== first) days[day] = (days[day] || 0) + Math.max(0, count - (last[version] || 0));
    else days[day] = null;
    last[version] = Math.max(last[version] || 0, count);
  }
  return { days, versions: last };
}

/** Visits from Cloudflare Web Analytics. Null when it is not connected. */
async function visits(env, from, get) {
  if (!env.STATS_TOKEN || !env.STATS_ACCOUNT) return null;
  const query = `query ($account: string!, $host: string!, $from: Date!) { viewer { accounts(filter: { accountTag: $account }) {
    rumPageloadEventsAdaptiveGroups(limit: 100, filter: { requestHost: $host, date_geq: $from }) { sum { visits } dimensions { date } } } } }`;
  const answer = await get('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', headers: { Authorization: `Bearer ${env.STATS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { account: env.STATS_ACCOUNT, host: 'kirukals.in', from } }),
  });
  const said = await answer.json();
  if (!answer.ok || said.errors?.length) throw new Error(`Cloudflare statistics: ${said.errors?.[0]?.message || answer.status}`);
  return Object.fromEntries((said.data.viewer.accounts[0]?.rumPageloadEventsAdaptiveGroups || []).map((g) => [g.dimensions.date, g.sum.visits]));
}

export async function summary(env, get = fetch, now = Math.floor(Date.now() / 1000)) {
  const DAYS = 30, DAY = 86400;
  const days = Array.from({ length: DAYS }, (_, i) => dayOf(now - (DAYS - 1 - i) * DAY));
  const [totals, joined, loads] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) people, COALESCE(SUM(joined >= ?1), 0) fresh, COALESCE(SUM(used >= ?2), 0) active, COALESCE(SUM(computers), 0) computers
      FROM (SELECT a.joined_at joined, MAX(c.used_at) used, COUNT(c.id) computers FROM accounts a LEFT JOIN computers c ON c.email = a.email GROUP BY a.email)`).bind(now - 7 * DAY, now - DAYS * DAY),
    env.DB.prepare(`SELECT date(joined_at, 'unixepoch', '+330 minutes') day, COUNT(*) n FROM accounts GROUP BY day HAVING day >= ?`).bind(days[0]),
    env.DB.prepare('SELECT day, version, count FROM downloads'),
  ]);
  const people = Object.fromEntries(joined.results.map((r) => [r.day, r.n]));
  const got = newEachDay(loads.results);
  let seen = null, trouble = null;
  try { seen = env.LOCAL && env.DEMO_VISITS ? JSON.parse(env.DEMO_VISITS) : await visits(env, days[0], get); } catch (e) { trouble = e.message; }
  return {
    ...totals.results[0],
    downloads: Object.values(got.versions).reduce((a, b) => a + b, 0),
    versions: Object.entries(got.versions).map(([version, count]) => ({ version, count })).sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true })),
    visits: seen && days.reduce((n, d) => n + (seen[d] || 0), 0),
    trouble,
    days: days.map((day) => ({ day, people: people[day] || 0, downloads: got.days[day] ?? null, visits: seen && (seen[day] || 0) })),
  };
}

const SORTS = { used: 'used DESC', joined: 'joined DESC', name: 'name COLLATE NOCASE', email: 'email' };
const PAGE = 50;

/** People, one row for each account, with the version they used last (the row MAX picks). */
export async function people(env, { q = '', sort = 'used', page = 0, all = false } = {}) {
  const like = `%${q.trim().toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
  const inner = `SELECT a.email, a.name, a.joined_at joined, a.downloaded_at downloaded, MAX(c.used_at) used, c.version, COUNT(c.id) computers
    FROM accounts a LEFT JOIN computers c ON c.email = a.email GROUP BY a.email`;
  const where = "WHERE email LIKE ?1 ESCAPE '\\' OR LOWER(name) LIKE ?1 ESCAPE '\\'";
  const [rows, count] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM (${inner}) ${where} ORDER BY ${SORTS[sort] || SORTS.used}, email LIMIT ?2 OFFSET ?3`).bind(like, all ? 1e6 : PAGE, all ? 0 : Math.max(0, page) * PAGE),
    env.DB.prepare(`SELECT COUNT(*) n FROM (${inner}) ${where}`).bind(like),
  ]);
  return { rows: rows.results, total: count.results[0].n, page, size: PAGE };
}

export async function csv(env) {
  // A name that starts like a formula would run in Excel, so it is made plain text.
  const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const { rows } = await people(env, { sort: 'joined', all: true });
  return '\ufeff' + [['Name', 'Email', 'Registered', 'Downloaded', 'Last used', 'Version', 'Computers'], ...rows.map((r) => [r.name, r.email, dayOf(r.joined), r.downloaded ? dayOf(r.downloaded) : '', r.used ? dayOf(r.used) : '', r.version ?? '', r.computers])].map((r) => r.map(cell).join(',')).join('\r\n');
}

export async function remove(env, email) {
  const [gone] = await env.DB.batch(['accounts', 'computers'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE email = ?`).bind(email)));
  return gone.meta.changes;
}
