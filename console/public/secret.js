/**
 * What is sent instead of a password. The website, the app and the console all
 * use this one file. The password itself never leaves the computer it was
 * typed on, and each guess at it from what we keep costs this much work.
 */
export async function secret(email, password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: enc.encode(`kirukals:${email.trim().toLowerCase()}`) }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
