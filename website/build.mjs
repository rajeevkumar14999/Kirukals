/**
 * Builds the whole website into dist-site/, ready to upload.
 *
 *     npm run website
 *
 *   /            these pages
 *   /app/        the editor, online
 *   /downloads/  the current installer, and the file the installed app asks
 *                for updates
 *
 * The version, size, date and hash on the pages are read from the installer
 * being published, so they cannot disagree with it.
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from '../src/iconPaths.js';
import { FAQ, GROUPS, TOOLS } from './tools.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const OUT = path.join(ROOT, 'dist-site');
const DOWNLOADS = path.join(ROOT, 'public', 'downloads');
const SITE = 'https://kirukals.in';
const fail = (text) => { console.error(`\n  ${text}\n`); process.exit(1); };

/* ---------- the installer ---------- */

if (!fs.existsSync(path.join(DOWNLOADS, 'latest.yml'))) fail('No installer in public/downloads. Run: node scripts/release.cjs <version>');
const feed = fs.readFileSync(path.join(DOWNLOADS, 'latest.yml'), 'utf8');
const said = (key) => feed.match(new RegExp(`^${key}: '?([^'\\n\\r]+)`, 'm'))?.[1];
const file = said('path');
const version = said('version');
if (!file || !fs.existsSync(path.join(DOWNLOADS, file))) fail(`latest.yml names ${file}, which is not in public/downloads.`);
const installer = fs.readFileSync(path.join(DOWNLOADS, file));
const hash = (kind, as) => createHash(kind).update(installer).digest(as);
if (hash('sha512', 'base64') !== said('sha512')) fail(`${file} is not the build latest.yml describes. The app would refuse it as an update.`);

/* ---------- the pages ---------- */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon = (name) => {
  if (!PATHS[name]) fail(`No icon called ${name}.`);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
};

const values = {
  site: SITE,
  stamp: Date.now().toString(36),
  year: String(new Date().getFullYear()),
  version,
  file,
  size: `${Math.round(installer.length / 1048576)} MB`,
  released: new Date(said('releaseDate')).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  sha256: hash('sha256', 'hex').toUpperCase(),
  chips: GROUPS.map((g) => `      <button aria-pressed="false" data-show="${g.id}">${g.label}</button>`).join('\n'),
  cards: TOOLS.map((t) => `      <li data-group="${t.group}"><a class="card" href="/app/${t.open ? `?open=${t.open}` : ''}">${icon(t.icon)}<h3>${esc(t.name)}</h3><p>${esc(t.text)}</p></a></li>`).join('\n'),
  faq: FAQ.map(([q, a]) => `    <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n'),
};
const fill = (text, more) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => ({ ...values, ...more })[key] ?? fail(`Nothing to put in {{${key}}}.`));

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(HERE, 'static'), OUT, { recursive: true });
const layout = fs.readFileSync(path.join(HERE, 'pages', 'layout.html'), 'utf8').replace(/\r\n/g, '\n');
const page = (name, to) => {
  const [, head, body] = fs.readFileSync(path.join(HERE, 'pages', name), 'utf8').replace(/\r\n/g, '\n').match(/^<!--\n([\s\S]*?)-->\n([\s\S]*)$/);
  const about = Object.fromEntries(head.trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), esc(l.slice(l.indexOf(':') + 1).trim())]));
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.writeFileSync(path.join(OUT, to), fill(layout, { ...about, body: fill(body) }));
};
page('index.html', 'index.html');
page('download.html', 'download/index.html');
page('404.html', '404.html');
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/download/', '/app/'].map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>\n`);

/* ---------- the editor and the installer ---------- */

execSync('npx vite build --base /app/ --outDir dist-site/app --emptyOutDir', {
  cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, VITE_DOWNLOAD_URL: '/downloads/' },
});
fs.rmSync(path.join(OUT, 'app', 'downloads'), { recursive: true, force: true }); // served once, from /downloads/
fs.mkdirSync(path.join(OUT, 'downloads'));
for (const name of [file, `${file}.blockmap`, 'latest.yml']) fs.copyFileSync(path.join(DOWNLOADS, name), path.join(OUT, 'downloads', name));

console.log(`\n  dist-site/ is ready: Kirukals ${version}, ${values.size}.\n  Upload everything inside it, hidden .htaccess included, to the site's public folder.\n`);
