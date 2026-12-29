/**
 * The only way into the console: the owner's email and password, which are
 * the secrets OWNER_EMAIL and OWNER_PASSWORD. There is no other account and no
 * way to make one. Until both are set, nobody gets in.
 *
 * Signing in gives the browser a random pass for twelve hours. What is kept
 * here is that pass hashed together with the password, so changing the password
 * signs everybody out.
 */
export const HOURS = 12;
export const SHORTEST = 14;
const NAME = '__Host-console';
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function mac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

/** Equal, without the time it takes saying how nearly. */
async function same(a, b) {
  const once = hex(crypto.getRandomValues(new Uint8Array(32)));
  const [x, y] = await Promise.all([mac(once, a), mac(once, b)]);
  let off = 0;
  for (let i = 0; i < x.length; i += 1) off |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return off === 0;
}

export const ready = (env) => !!env.OWNER_EMAIL?.trim() && (env.OWNER_PASSWORD?.length ?? 0) >= SHORTEST;
const pass = (request) => request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-console=([0-9a-f]{64})(?:;|$)/)?.[1];
const cookie = (value, age) => `${NAME}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
const now = () => Math.floor(Date.now() / 1000);

/** The owner's email if this request comes from them, or null. */
export async function owner(request, env) {
  const mine = pass(request);
  if (!ready(env) || !mine) return null;
  const { results } = await env.DB.prepare('SELECT until FROM sessions WHERE id = ? AND until > ?').bind(await mac(env.OWNER_PASSWORD, mine), now()).all();
  return results.length ? env.OWNER_EMAIL.trim() : null;
}

/** A cookie for the right email and password, or null. */
export async function signIn(said, env) {
  const email = typeof said?.email === 'string' ? said.email.trim().toLowerCase() : '';
  const password = typeof said?.password === 'string' ? said.password : '';
  const right = await Promise.all([same(email, env.OWNER_EMAIL.trim().toLowerCase()), same(password, env.OWNER_PASSWORD)]);
  if (!right.every(Boolean)) return null;
  const fresh = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE until <= ?').bind(now()),
    env.DB.prepare('INSERT INTO sessions (id, until) VALUES (?, ?)').bind(await mac(env.OWNER_PASSWORD, fresh), now() + HOURS * 3600),
  ]);
  return cookie(fresh, HOURS * 3600);
}

export async function signOut(request, env) {
  const mine = pass(request);
  if (mine && ready(env)) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await mac(env.OWNER_PASSWORD, mine)).run();
  return cookie('', 0);
}
