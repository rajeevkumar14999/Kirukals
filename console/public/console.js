import { secret } from './secret.js';

// Names and emails were typed by strangers. They only ever go in as text.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const svg = (tag, attrs = {}, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
const number = (n) => n.toLocaleString('en-IN');
const when = (seconds) => new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const shortDay = (day) => new Date(`${day}T00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const complain = (text) => { $('trouble').textContent = text; $('trouble').hidden = !text; };
const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ask = async (path, more) => {
  const answer = await fetch(path, more);
  if (answer.status === 401) { location.reload(); await new Promise(() => {}); } // signed out: back to the door
  if (!answer.ok || !answer.headers.get('content-type')?.includes('json')) throw new Error('The console could not load its numbers. Try again in a minute.');
  return answer.json();
};

/** One measure, one column for each day. */
function chart(title, days, key, missing) {
  const box = el('div', { className: 'chart' }, el('h3', { textContent: title }));
  const known = days.filter((d) => d[key] !== null);
  if (!known.length) { box.append(el('p', { textContent: missing })); return box; }
  const W = 360, H = 150, left = 30, base = H - 20;
  const most = Math.max(...known.map((d) => d[key]));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => most / s <= 4) || 10 ** Math.ceil(Math.log10(most / 4));
  const top = Math.max(step, Math.ceil(most / step) * step);
  const y = (v) => base - (v / top) * (base - 12), slot = (W - left) / days.length;
  const plot = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `${title}, day by day` });
  for (const v of [0, top / 2, top]) if (Number.isInteger(v)) plot.append(svg('line', { class: 'grid', x1: left, x2: W, y1: y(v), y2: y(v) }), svg('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end' }, number(v)));
  const tip = el('div', { className: 'tip', hidden: true });
  days.forEach((d, i) => {
    const x = left + i * slot, v = d[key], says = `${shortDay(d.day)}: ${v === null ? 'not counted yet' : number(v)}`;
    const hit = svg('rect', { class: 'hit', x, y: 0, width: slot, height: base, tabindex: i === days.length - 1 ? 0 : -1, role: 'img', 'aria-label': says });
    const show = () => { tip.textContent = says; tip.hidden = false; const b = box.getBoundingClientRect(), h = hit.getBoundingClientRect(); tip.style.left = `${Math.max(0, Math.min(b.width - tip.offsetWidth, h.left - b.left + h.width / 2 - tip.offsetWidth / 2))}px`; tip.style.top = `${h.top - b.top - 14}px`; };
    const hide = () => { tip.hidden = true; };
    hit.addEventListener('pointerenter', show); hit.addEventListener('pointerleave', hide); hit.addEventListener('focus', show); hit.addEventListener('blur', hide);
    hit.addEventListener('keydown', (e) => { const to = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (to) plot.querySelectorAll('.hit')[i + to]?.focus(); });
    plot.append(hit);
    if (v) { const w = slot - 2, h = base - y(v), r = Math.min(4, h, w / 2); plot.append(svg('path', { class: 'mark', d: `M${x + 1} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`, 'pointer-events': 'none' })); }
  });
  for (const i of [0, Math.floor(days.length / 2), days.length - 1]) plot.append(svg('text', { x: left + (i + 0.5) * slot, y: H - 4, 'text-anchor': i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle' }, shortDay(days[i].day)));
  box.append(plot, tip);
  return box;
}

async function numbers() {
  const s = await ask('/api/summary');
  $('who').textContent = s.who;
  $('local').hidden = !s.local;
  if (s.trouble) complain(`Visits could not be read. ${s.trouble}`);
  const figures = [['People', s.people], ['New in 7 days', s.fresh], ['Used it in 30 days', s.active], ['Computers', s.computers], ['Downloads', s.downloads]];
  if (s.visits !== null) figures.push(['Visits in 30 days', s.visits]);
  $('figures').replaceChildren(...figures.map(([label, n]) => el('div', {}, el('dt', { textContent: label }), el('dd', { textContent: number(n) }))));
  $('charts').replaceChildren(chart('New people', s.days, 'people'), chart('Downloads', s.days, 'downloads', 'Shown from the second day of counting.'), chart('Website visits', s.days, 'visits', 'Not connected yet.'));
  $('versions').replaceChildren(...s.versions.map((v) => el('tr', {}, el('td', { textContent: v.version }), el('td', { className: 'num', textContent: number(v.count) }))));
}

const look = { q: '', sort: 'used', page: 0 };
let turn = 0;
async function list() {
  const mine = (turn += 1);
  const { rows, total, size } = await ask(`/api/people?${new URLSearchParams(look)}`);
  if (mine !== turn) return; // a newer search has been sent since
  $('count').textContent = number(total);
  for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', String(b.dataset.sort === look.sort));
  $('rows').replaceChildren(...rows.map((p) => {
    const off = el('button', { textContent: 'Remove' });
    off.setAttribute('aria-label', `Remove ${p.name}`);
    off.addEventListener('click', () => remove(p));
    const pass = el('button', { className: 'quiet', textContent: 'New password' });
    pass.setAttribute('aria-label', `New password for ${p.name}`);
    pass.addEventListener('click', () => reset(p));
    return el('tr', {}, el('td', { textContent: p.name }), el('td', { textContent: p.email }), el('td', { className: 'date', textContent: when(p.joined) }), el('td', { className: 'date', textContent: p.downloaded ? when(p.downloaded) : '–' }), el('td', { className: 'date', textContent: p.used ? when(p.used) : 'Never' }), el('td', { textContent: p.version ?? '–' }), el('td', { className: 'num', textContent: p.computers }), el('td', {}, pass, off));
  }));
  $('empty').hidden = !!rows.length;
  $('empty').textContent = look.q ? `Nobody matches “${look.q}”.` : 'Nobody has registered yet. People appear here once they register on kirukals.in.';
  const pages = Math.ceil(total / size);
  $('pages').hidden = pages < 2;
  $('where').textContent = `Page ${look.page + 1} of ${pages}`;
  $('back').disabled = look.page === 0; $('next').disabled = look.page + 1 >= pages;
}

function remove(p) {
  $('whom').textContent = `${p.name}, ${p.email}`;
  $('sure').returnValue = 'no';
  $('sure').onclose = async () => {
    if ($('sure').returnValue !== 'yes') return;
    await safely(async () => { await ask('/api/remove', post({ email: p.email })); await Promise.all([numbers(), list()]); });
  };
  $('sure').showModal();
}

/** For somebody who forgot theirs. It is shown once, to be sent to them. */
function reset(p) {
  $('for').textContent = `${p.name}, ${p.email}`;
  $('fresh-say').textContent = 'The password they have now stops working. Check that the request came from this email.';
  $('pass').hidden = true; $('fresh-yes').hidden = false; $('fresh-yes').disabled = false; $('fresh-no').textContent = 'Cancel';
  $('fresh-yes').onclick = async () => {
    $('fresh-yes').disabled = true;
    try {
      const letters = 'abcdefghjkmnpqrstuvwxyz23456789x', word = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => letters[n % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
      const { changed } = await ask('/api/password', post({ email: p.email, key: await secret(p.email, word) }));
      if (!changed) throw new Error('That person is not in the list any more.');
      $('fresh-say').textContent = 'Send this to them. It is not shown again. They can change it in Kirukals, under their picture.';
      $('pass').textContent = word; $('pass').hidden = false;
    } catch (e) { $('fresh-say').textContent = e.message; }
    $('fresh-yes').hidden = true; $('fresh-no').textContent = 'Done';
  };
  $('fresh').showModal();
}

const safely = async (go) => { try { complain(''); await go(); } catch (e) { complain(e.message); } };
$('leave').addEventListener('click', () => safely(async () => { if (!(await fetch('/api/sign-out', post({}))).ok) throw new Error('You could not be signed out. Try again.'); location.reload(); }));
let pause;
$('find').addEventListener('input', () => { clearTimeout(pause); pause = setTimeout(() => { Object.assign(look, { q: $('find').value, page: 0 }); safely(list); }, 200); });
document.querySelector('thead').addEventListener('click', (e) => { const sort = e.target.dataset.sort; if (sort) { Object.assign(look, { sort, page: 0 }); safely(list); } });
$('back').addEventListener('click', () => { look.page -= 1; safely(list); });
$('next').addEventListener('click', () => { look.page += 1; safely(list); });
safely(() => Promise.all([numbers(), list()]));
