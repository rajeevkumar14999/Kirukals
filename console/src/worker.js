/**
 * Two doors into one small service:
 *
 *   api.kirukals.in      registering on the website, signing in to the app (accounts.js)
 *   console.kirukals.in  the dashboard, for its owner alone (door.js)
 *
 * On this computer both are on localhost, which only the local settings (LOCAL)
 * allow, and try.mjs has the email and password.
 */
import { owner, ready, signIn, signOut } from './door.js';
import { countDownloads, csv, people, remove, summary } from './figures.js';
import { accounts, isKey, read, setKey } from './accounts.js';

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
  'Cache-Control': 'private, no-store, no-transform', // no-transform keeps the website's visitor counter out
};
const guarded = (answer) => {
  const out = new Response(answer.body, answer);
  for (const [name, value] of Object.entries(SAFE)) out.headers.set(name, value);
  return out;
};

// Only a page of the console itself: another site cannot send this for the owner.
const ours = (request, url) => request.method === 'POST' && request.headers.get('Origin') === url.origin && !!request.headers.get('Content-Type')?.startsWith('application/json');
const no = (status, text) => new Response(text, { status });

/** What somebody who has not signed in may have: the page to do it on. */
const OPEN = ['/console.css', '/sign-in.js', '/icon.png', '/fonts/Figtree.woff2'];
async function doorstep(request, env, url) {
  if (url.pathname === '/api/sign-in') {
    if (!ours(request, url)) return no(403, 'Not allowed');
    if (!ready(env)) return no(503, 'Not set up');
    if (!(await env.LIMIT.limit({ key: `sign-in ${request.headers.get('CF-Connecting-IP')}` })).success) return no(429, 'Too many tries');
    const cookie = await signIn(await read(request), env);
    return cookie ? new Response(null, { status: 204, headers: { 'Set-Cookie': cookie } }) : no(401, 'Wrong');
  }
  if (request.method === 'GET' && url.pathname === '/') return env.ASSETS.fetch(new Request(new URL('/sign-in', url)));
  if (request.method === 'GET' && OPEN.includes(url.pathname)) return env.ASSETS.fetch(request);
  return no(401, 'Sign in first');
}

async function dashboard(request, env, url, who) {
  if (url.pathname === '/api/summary') return Response.json({ who, local: !!env.LOCAL, ...(await summary(env)) });
  if (url.pathname === '/api/people') {
    return Response.json(await people(env, { q: (url.searchParams.get('q') || '').slice(0, 100), sort: url.searchParams.get('sort'), page: Number.parseInt(url.searchParams.get('page'), 10) || 0 }));
  }
  if (url.pathname === '/api/people.csv') return new Response(await csv(env), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kirukals-people.csv"' } });
  if (url.pathname === '/api/remove') {
    if (!ours(request, url)) return no(403, 'Not allowed');
    const said = await read(request);
    if (typeof said?.email !== 'string') return no(400, 'No email');
    return Response.json({ removed: await remove(env, said.email) });
  }
  if (url.pathname === '/api/password') {
    if (!ours(request, url)) return no(403, 'Not allowed');
    const said = await read(request);
    if (typeof said?.email !== 'string' || !isKey(said.key)) return no(400, 'No email or password');
    return Response.json({ changed: await setKey(env, said.email, said.key) });
  }
  if (url.pathname === '/api/sign-out') {
    if (!ours(request, url)) return no(403, 'Not allowed');
    return new Response(null, { status: 204, headers: { 'Set-Cookie': await signOut(request, env) } });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const local = env.LOCAL === '1' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (!['api.kirukals.in', 'console.kirukals.in'].includes(url.hostname) && !local) return guarded(new Response('Not found', { status: 404 }));
    try {
      if (url.hostname === 'api.kirukals.in' || (local && url.pathname.startsWith('/v1/'))) return guarded(await accounts(request, env, local));
      const who = url.pathname === '/api/sign-in' ? null : await owner(request, env);
      return guarded(who ? await dashboard(request, env, url, who) : await doorstep(request, env, url));
    } catch (e) {
      console.error(e);
      return guarded(new Response('Something went wrong.', { status: 500 }));
    }
  },
  async scheduled(_event, env) {
    await countDownloads(env);
  },
};
