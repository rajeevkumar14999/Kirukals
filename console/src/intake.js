/**
 * What the app may tell us, and nothing more: a name, an email, the version,
 * and that it was opened. No scripts, notes or passwords, and the address a
 * request came from is used to slow down floods but never kept.
 */
const none = (status) => new Response(null, { status });
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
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
const isKey = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const isVersion = (s) => typeof s === 'string' && /^\d{1,4}(\.\d{1,4}){2}$/.test(s);

export async function intake(request, env) {
  const what = new URL(request.url).pathname;
  if (!['/v1/register', '/v1/opened', '/v1/forget'].includes(what)) return none(404);
  if (request.method !== 'POST') return none(405);
  if (!(await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success) return none(429);

  const said = await read(request);
  if (!said || !isId(said.id) || !isKey(said.key)) return none(400);
  const key = await hash(said.key);

  if (what === '/v1/forget') {
    await env.DB.prepare('DELETE FROM people WHERE id = ? AND key_hash = ?').bind(said.id, key).run();
    return none(204);
  }
  if (!isVersion(said.version)) return none(400);

  if (what === '/v1/opened') {
    const { meta } = await env.DB.prepare('UPDATE people SET used_at = ?, version = ? WHERE id = ? AND key_hash = ?').bind(seconds(), said.version, said.id, key).run();
    return none(meta.changes ? 204 : 410); // 410: they were removed, so the app stops telling us
  }

  // eslint-disable-next-line no-control-regex
  const name = typeof said.name === 'string' ? said.name.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
  const email = typeof said.email === 'string' ? said.email.trim().toLowerCase() : '';
  if (!name || name.length > 120 || email.length > 254 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email)) return none(400);
  if (!Number.isInteger(said.agreedTo) || said.agreedTo < 1) return none(403); // nobody is listed who did not agree
  const at = seconds();
  const { meta } = await env.DB.prepare(`INSERT INTO people (id, key_hash, name, email, version, agreed_to, joined_at, used_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
    ON CONFLICT (id) DO UPDATE SET name = ?3, email = ?4, version = ?5, agreed_to = ?6, used_at = ?7 WHERE key_hash = ?2`)
    .bind(said.id, key, name, email, said.version, said.agreedTo, at).run();
  return none(meta.changes ? 204 : 409);
}
