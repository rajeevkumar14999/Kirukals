// Registering, or logging in, before the download. The password is turned into
// something else on this computer (secret.js) and never sent.
import { secret } from './secret.js';

const API = location.hostname === 'localhost' ? 'http://localhost:5495' : 'https://api.kirukals.in';
const NOTICE = 1; // the wording next to the button. Change what is kept, and this goes up.
const $ = (id) => document.getElementById(id);
const tell = (what, body) => fetch(`${API}/v1/${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', keepalive: true });
const complain = (text) => { $('wrong').textContent = text; $('wrong').hidden = !text; };

let joining = true;
function show(join) {
  joining = join;
  for (const e of document.querySelectorAll('[data-new]')) e.hidden = !join;
  $('name').disabled = !join;
  $('title').textContent = join ? 'Register to download' : 'Log in to download';
  $('why').textContent = join ? 'Free. You sign in to Kirukals with this email and password.' : 'Use the email and password you registered with.';
  $('go').textContent = join ? 'Register' : 'Log in';
  $('other').textContent = join ? 'Already registered?' : 'New here?';
  $('swap').textContent = join ? 'Log in' : 'Register';
  $('password').autocomplete = join ? 'new-password' : 'current-password';
  complain('');
}
$('swap').addEventListener('click', () => { show(!joining); $(joining ? 'name' : 'email').focus(); });
$('show').addEventListener('click', () => {
  const plain = $('password').type === 'password';
  $('password').type = plain ? 'text' : 'password';
  $('show').textContent = plain ? 'Hide' : 'Show';
  $('show').setAttribute('aria-pressed', String(plain));
});
const forgot = () => { if (location.hash === '#forgot') { show(false); $('forgot').open = true; } };
addEventListener('hashchange', forgot);
forgot();

const WRONG = {
  400: 'Check the name and email, then try again.',
  401: 'That email and password do not match.',
  409: 'That email is already registered. Log in instead.',
  429: 'Too many tries. Wait a minute, then try again.',
};
$('account').addEventListener('submit', async (e) => {
  e.preventDefault();
  complain('');
  $('go').disabled = true;
  try {
    const email = $('email').value.trim().toLowerCase();
    const key = await secret(email, $('password').value);
    const answer = joining ? await tell('register', { name: $('name').value, email, key, agreedTo: NOTICE }) : await tell('sign-in', { email, key });
    if (!answer.ok) { complain(WRONG[answer.status] || 'Something went wrong. Try again in a minute.'); return; }
    const { name } = await answer.json();
    $('hello').textContent = `Welcome, ${name}`;
    $('mine').textContent = email;
    $('password').value = '';
    $('ask').hidden = true;
    $('done').hidden = false;
    $('hello').focus();
    $('get').addEventListener('click', () => { tell('downloaded', { email, key }).catch(() => {}); }, { once: true });
  } catch {
    complain('Kirukals could not be reached. Check the internet and try again.');
  } finally {
    $('go').disabled = false;
  }
});
