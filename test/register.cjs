/**
 * Registers, the way somebody who has just installed Kirukals does. Code to
 * run in the page: there is no way past the first screen without it.
 */
module.exports = `
  if (!document.querySelector('#auth-name')) [...document.querySelectorAll('button')].find((b) => /Register here/.test(b.textContent)).click();
  await new Promise((r) => setTimeout(r, 200));
  for (const [id, text] of Object.entries({ name: 'Test Writer', email: 'writer' + Date.now() + '@example.com', password: 'a long password', confirm: 'a long password' })) {
    const box = document.getElementById('auth-' + id);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  document.querySelector('.sheet__submit').click();
  for (let i = 0; i < 50 && document.querySelector('.auth'); i += 1) await new Promise((r) => setTimeout(r, 100));
`;
