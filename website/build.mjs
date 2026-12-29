/**
 * Builds the whole website, ready to upload.
 *
 *     npm run website               into dist-site/, for an ordinary web host
 *     npm run website:cloudflare    into dist-cloudflare/, for Cloudflare
 *
 *   /            these pages
 *   /downloads/  the current installer, and the file the installed app asks
 *                for updates
 *
 * There was an online editor at /app/ for its first day; that address now leads
 * to the download.
 *
 * The version, size, date and hash on the pages are read from the installer
 * being published, so they cannot disagree with it.
 *
 * Cloudflare takes no file over 25 MB and the installer is four times that. So
 * there it lives on a GitHub release, and its address here forwards to it. The
 * app, and every link, keep asking for the same address either way.
 *
 * Cloudflare runs that second one itself on every push to main (wrangler.jsonc
 * says what to publish). The installer is not in git, so there it is fetched
 * from the release: publish the release before main names its version.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from '../src/iconPaths.js';
import { card } from './cards.mjs';
import { live } from './live.mjs';
import { doodle, drafts, hero, wobble } from './doodles.mjs';
import { LIVE } from './security.mjs';
import { FAQ, GROUPS, TOOLS } from './tools.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLOUDFLARE = process.argv.includes('--cloudflare');
const FOLDER = CLOUDFLARE ? 'dist-cloudflare' : 'dist-site';
const OUT = path.join(ROOT, FOLDER);
const DOWNLOADS = path.join(ROOT, 'public', 'downloads');
const SITE = 'https://kirukals.in';
const RELEASES = 'https://github.com/rajeevkumar14999/Kirukals/releases/download';
const fail = (text) => { console.error(`\n  ${text}\n`); process.exit(1); };

/* ---------- the installer ---------- */

if (!fs.existsSync(path.join(DOWNLOADS, 'latest.yml'))) fail('No installer in public/downloads. Run: node scripts/release.cjs <version>');
const feed = fs.readFileSync(path.join(DOWNLOADS, 'latest.yml'), 'utf8');
const said = (key) => feed.match(new RegExp(`^${key}: '?([^'\\n\\r]+)`, 'm'))?.[1];
const file = said('path');
const version = said('version');
const released = (name) => `${RELEASES}/v${version}/${name}`;
const fromRelease = async () => {
  console.log(`  ${file} is not here, so reading it from the v${version} release.`);
  const [exe, map] = await Promise.all([fetch(released(file)), fetch(released(`${file}.blockmap`), { method: 'HEAD' })]);
  if (!exe.ok || !map.ok) fail(`The v${version} release on GitHub does not have ${file} and its .blockmap. Publish it first.`);
  return Buffer.from(await exe.arrayBuffer());
};
const here = file && fs.existsSync(path.join(DOWNLOADS, file));
if (!file || (!here && !CLOUDFLARE)) fail(`latest.yml names ${file}, which is not in public/downloads.`);
const installer = here ? fs.readFileSync(path.join(DOWNLOADS, file)) : await fromRelease();
const hash = (kind, as) => createHash(kind).update(installer).digest(as);
if (hash('sha512', 'base64') !== said('sha512')) fail(`${file} is not the build latest.yml describes. The app would refuse it as an update.`);

/* ---------- the pages ---------- */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon = (name) => {
  if (!PATHS[name]) fail(`No icon called ${name}.`);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
};

const slug = (t) => t.name.toLowerCase().replace(/ /g, '-');

const windows = `<svg class="win" viewBox="0 0 30 30" aria-hidden="true"><rect width="30" height="30" rx="6" fill="#fff"/>${[[6, 6, '#f25022'], [15.5, 6, '#7fba00'], [6, 15.5, '#00a4ef'], [15.5, 15.5, '#ffb900']].map(([x, y, fill]) => `<path fill="${fill}" d="M${x} ${y}h8.5v8.5h-8.5z"/>`).join('')}</svg>`;

// Where somebody can ask about their details. The privacy page promises one.
const CONTACT = 'rajeevkumar14999@gmail.com';
if (CLOUDFLARE && !CONTACT) fail('The privacy page needs a contact address: set CONTACT in website/build.mjs.');

const values = {
  contact: CONTACT ? `<a href="mailto:${CONTACT}">${CONTACT}</a>` : '<b>[contact address to be added]</b>',
  windows,
  site: SITE,
  stamp: Date.now().toString(36),
  year: String(new Date().getFullYear()),
  version,
  file,
  size: `${Math.round(installer.length / 1048576)} MB`,
  released: new Date(said('releaseDate')).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  sha256: hash('sha256', 'hex').toUpperCase(),
  chips: GROUPS.map((g) => `      <button aria-pressed="false" data-show="${g.id}">${g.label}</button>`).join('\n'),
  cards: TOOLS.map((t, i) => `      <li class="card" id="${slug(t)}" data-group="${t.group}">${card(t.icon, (i % 4) * 0.15)}<h3>${esc(t.name)}</h3><p>${esc(t.text)}</p></li>`).join('\n'),
  hero,
  wobble,
  drafts,
  live,
  arrow: doodle('arrow'),
  arrowBack: doodle('arrow', { place: 'arrow-back' }),
  lock: doodle('lock'),
  menu: GROUPS.map((g) => `              <div data-group="${g.id}"><h2>${g.label}</h2><ul>${TOOLS.filter((t) => t.group === g.id).map((t) => `<li><a href="/#${slug(t)}">${icon(t.icon)}${esc(t.name)}</a></li>`).join('')}</ul></div>`).join('\n'),
  faq: FAQ.map(([q, a]) => `    <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n'),
};
const fill = (text, more) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => ({ ...values, ...more })[key] ?? fail(`Nothing to put in {{${key}}}.`));

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(HERE, 'static'), OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'console', 'public', 'secret.js'), path.join(OUT, 'secret.js'));
const layout = fs.readFileSync(path.join(HERE, 'pages', 'layout.html'), 'utf8').replace(/\r\n/g, '\n');
const page = (name, to) => {
  const [, head, body] = fs.readFileSync(path.join(HERE, 'pages', name), 'utf8').replace(/\r\n/g, '\n').match(/^<!--\n([\s\S]*?)-->\n([\s\S]*)$/);
  const about = Object.fromEntries(head.trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), esc(l.slice(l.indexOf(':') + 1).trim())]));
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.writeFileSync(path.join(OUT, to), fill(layout, { ...about, body: fill(body) }).replaceAll(`data-page href="${about.path}"`, `aria-current="page" href="${about.path}"`).replaceAll(' data-page ', ' '));
};
page('index.html', 'index.html');
page('download.html', 'download/index.html');
page('account.html', 'account/index.html');
page('privacy.html', 'privacy/index.html');
page('404.html', '404.html');
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/download/', '/account/', '/privacy/'].map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>\n`);

/* ---------- the installer, where the pages and the app look for it ---------- */

fs.mkdirSync(path.join(OUT, 'downloads'));
const keep = (name) => fs.copyFileSync(path.join(DOWNLOADS, name), path.join(OUT, 'downloads', name));
keep('latest.yml');
const big = [file, `${file}.blockmap`];
if (CLOUDFLARE) {
  fs.rmSync(path.join(OUT, '.htaccess'));
  fs.writeFileSync(path.join(OUT, '_redirects'), '/app/* /download/ 302\n' + big.map((name) => `/downloads/${name} ${released(name)} 302\n`).join(''));
  fs.writeFileSync(path.join(OUT, '_headers'), `/*
${Object.entries(LIVE).map((h) => `  ${h.join(': ')}`).join('\n')}
/downloads/latest.yml
  Cache-Control: no-cache
/fonts/*
  Cache-Control: public, max-age=604800
/img/*
  Cache-Control: public, max-age=604800
`);
  for (const name of fs.readdirSync(OUT, { recursive: true })) {
    if (fs.statSync(path.join(OUT, name)).size > 25 * 1048576) fail(`${name} is over Cloudflare's 25 MB.`);
  }
} else {
  big.forEach(keep);
  const at = path.join(OUT, '.htaccess');
  const rules = Object.entries(LIVE).map(([name, value]) => `  Header always set ${name} "${value}"`).join('\n');
  fs.writeFileSync(at, fs.readFileSync(at, 'utf8').replace(/^ *# \(security\.mjs\)$/m, () => rules));
  if (!fs.readFileSync(at, 'utf8').includes(rules)) fail('website/static/.htaccess has lost its # (security.mjs) line.');
}

console.log(`\n  ${FOLDER}/ is ready: Kirukals ${version}, ${values.size}.`);
console.log(CLOUDFLARE
  ? `  The release v${version} on GitHub must hold these same files, from public/downloads:\n    ${big.join('\n    ')}\n  Cloudflare publishes the folder on a push to main, or upload it by hand.\n`
  : "  Upload everything inside it, hidden .htaccess included, to the site's public folder.\n");
