/**
 * Signs in, the way somebody who has been here before does without the
 * internet. Code to run in the page: there is no way past the first screen
 * without it. Signing in for the first time is in account.cjs.
 */
module.exports = `
  {
    const email = 'writer' + Date.now() + '@example.com', password = 'a long password', salt = '00ff';
    const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 200000, hash: 'SHA-256' }, key, 256);
    const hash = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('kirukals.users', JSON.stringify([{ id: 'u_test', name: 'Test Writer', email, role: 'admin', registered: true, salt, hash, createdAt: 1 }]));
    for (const [id, text] of Object.entries({ email, password })) {
      const box = document.getElementById('auth-' + id);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  document.querySelector('.sheet__submit').click();
  for (let i = 0; i < 50 && document.querySelector('.auth'); i += 1) await new Promise((r) => setTimeout(r, 100));
`;
