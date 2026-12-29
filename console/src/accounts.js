/**
 * Accounts: made on kirukals.in before the download, and asked for by the app
 * when somebody signs in. A name, an email, and which version was opened on
 * how many computers. No scripts, notes or passwords: `key` is what
 * public/secret.js makes of a password. The address a request came from is
 * used to slow down floods but never kept.
 */
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const hash = async (salt, key) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + key)));
const fresh = async (key) => { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); return [salt, await hash(salt, key)]; };
const seconds = () => Math.floor(Date.now() / 1000);
const LIMIT = 2048;

export async function read(request) {
  let text = '';
  const decode = new TextDecoder();
  for await (const part of request.body ?? []) {
    text += decode.decode(part, { stream: true });
    if (text.length > LIMIT) return null;
  }
  try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; } catch { return null; }
}

const isId = (s) => typeof s === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
export const isKey = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const isVersion = (s) => typeof s === 'string' && /^\d{1,4}(\.\d{1,4}){2}$/.test(s);
const emailIn = (s) => {
  const email = typeof s === 'string' ? s.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email) ? email : null;
};

/** Give an account a new password. 0 if there is no such account. */
export async function setKey(env, email, key) {
  const [salt, kept] = await fresh(key);
  return (await env.DB.prepare('UPDATE accounts SET salt = ?, hash = ? WHERE email = ?').bind(salt, kept, email).run()).meta.changes;
}

async function answer(what, request, env) {
  const none = (status) => new Response(null, { status });
  if (!['register', 'sign-in', 'downloaded', 'password'].includes(what)) return none(404);
  if (request.method !== 'POST') return none(405);
  if (!(await env.CROWD.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success) return none(429);

  const said = await read(request);
  const email = emailIn(said?.email);
  if (!email || !isKey(said.key)) return none(400);
  // Guessing one person's password is slowed down wherever the guesses come from.
  if (!(await env.LIMIT.limit({ key: `account ${email}` })).success) return none(429);

  if (what === 'register') {
    // eslint-disable-next-line no-control-regex
    const name = typeof said.name === 'string' ? said.name.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
    if (!name || name.length > 120) return none(400);
    if (!Number.isInteger(said.agreedTo) || said.agreedTo < 1) return none(403); // which privacy notice they were shown
    const [salt, kept] = await fresh(said.key);
    const { meta } = await env.DB.prepare('INSERT INTO accounts (email, name, salt, hash, agreed_to, joined_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING')
      .bind(email, name, salt, kept, said.agreedTo, seconds()).run();
    return meta.changes ? Response.json({ name, email }, { status: 201 }) : none(409);
  }

  const { results: [mine] } = await env.DB.prepare('SELECT name, salt, hash FROM accounts WHERE email = ?').bind(email).all();
  if ((await hash(mine?.salt ?? '', said.key)) !== mine?.hash) return none(401);

  if (what === 'password') {
    if (!isKey(said.newKey)) return none(400);
    await setKey(env, email, said.newKey);
    return none(204);
  }
  if (what === 'downloaded') {
    await env.DB.prepare('UPDATE accounts SET downloaded_at = ? WHERE email = ?').bind(seconds(), email).run();
    return none(204);
  }
  // The app says which computer and version. The website has neither.
  if (isId(said.computer) && isVersion(said.version)) {
    await env.DB.prepare('INSERT INTO computers (email, id, version, used_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (email, id) DO UPDATE SET version = ?3, used_at = ?4')
      .bind(email, said.computer, said.version, seconds()).run();
  }
  return Response.json({ name: mine.name, email });
}

/** The website may ask from a browser, and no other site may. The app is not a browser and says no origin. */
export async function accounts(request, env, local) {
  const from = request.headers.get('Origin');
  if (from && from !== 'https://kirukals.in' && !(local && /^http:\/\/localhost:\d+$/.test(from))) return new Response(null, { status: 403 });
  const out = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await answer(new URL(request.url).pathname.replace(/^\/v1\//, ''), request, env);
  if (from) {
    out.headers.set('Access-Control-Allow-Origin', from);
    out.headers.set('Access-Control-Allow-Headers', 'Content-Type');
    out.headers.set('Vary', 'Origin');
  }
  return out;
}
