/**
 * Two doors into one small service:
 *
 *   api.kirukals.in      where the app says somebody registered (intake.js)
 *   console.kirukals.in  the dashboard, for its owner alone (access.js)
 *
 * On this computer both are on localhost and nobody has to sign in. That needs
 * LOCAL, which only the local settings have, and a localhost address as well.
 */
import { owner } from './access.js';
import { countDownloads, csv, people, remove, summary } from './figures.js';
import { intake } from './intake.js';

const SAFE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=15552000',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
};
const guarded = (answer) => {
  const out = new Response(answer.body, answer);
  for (const [name, value] of Object.entries(SAFE)) out.headers.set(name, value);
  return out;
};

async function dashboard(request, env, url, who) {
  if (url.pathname === '/api/summary') return Response.json({ who, local: !!env.LOCAL, ...(await summary(env)) });
  if (url.pathname === '/api/people') {
    return Response.json(await people(env, { q: (url.searchParams.get('q') || '').slice(0, 100), sort: url.searchParams.get('sort'), page: Number.parseInt(url.searchParams.get('page'), 10) || 0 }));
  }
  if (url.pathname === '/api/people.csv') return new Response(await csv(env), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kirukals-people.csv"' } });
  if (url.pathname === '/api/remove') {
    // Only a click on the console itself: another site cannot send this for the owner.
    if (request.method !== 'POST') return new Response('Not allowed', { status: 405 });
    if (request.headers.get('Origin') !== url.origin || !request.headers.get('Content-Type')?.startsWith('application/json')) return new Response('Not allowed', { status: 403 });
    const { email } = await request.json();
    if (typeof email !== 'string') return new Response('No email', { status: 400 });
    return Response.json({ removed: (await remove(env, email)).meta.changes });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const local = env.LOCAL === '1' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.hostname === 'api.kirukals.in' || (local && url.pathname.startsWith('/v1/'))) return guarded(await intake(request, env));
    if (url.hostname !== 'console.kirukals.in' && !local) return guarded(new Response('Not found', { status: 404 }));
    const who = local ? 'you, on this computer' : await owner(request, env);
    if (!who) return guarded(new Response('This console is private.', { status: 403 }));
    try {
      return guarded(await dashboard(request, env, url, who));
    } catch (e) {
      console.error(e);
      return guarded(new Response('Something went wrong.', { status: 500 }));
    }
  },
  async scheduled(_event, env) {
    await countDownloads(env);
  },
};
