/**
 * Is this the owner? Cloudflare Access asks for the one-time code and then
 * signs every request it lets through. The signature is checked again here, so
 * a mistake in the Access settings shuts the console instead of opening it.
 */
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

export async function owner(request, env, get = fetch, now = Date.now() / 1000) {
  const { ACCESS_TEAM: team, ACCESS_AUD: aud, OWNER_EMAIL: email } = env;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!team || !aud || !email || !token) return null;
  try {
    const [head, body, sign, extra] = token.split('.');
    const { kid, alg } = json(head);
    if (extra !== undefined || alg !== 'RS256') return null;
    const { keys } = await (await get(`https://${team}/cdn-cgi/access/certs`)).json();
    const jwk = keys.find((k) => k.kid === kid);
    if (!jwk) return null;
    const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ['verify']);
    if (!(await crypto.subtle.verify(rsa, key, bytes(sign), new TextEncoder().encode(`${head}.${body}`)))) return null;
    const said = json(body);
    const right = said.iss === `https://${team}` && [said.aud].flat().includes(aud) && said.exp > now && !(said.nbf > now + 60)
      && String(said.email).toLowerCase() === email.trim().toLowerCase();
    return right ? said.email : null;
  } catch {
    return null;
  }
}
