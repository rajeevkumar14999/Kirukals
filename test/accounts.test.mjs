import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// A fake browser, enough for the account store. Anything that tries the
// network fails the run: accounts are local, and this is what holds them to it.
const mk = () => { const m = new Map(); return {
  getItem: (k) => (m.has(k) ? m.get(k) : null),
  setItem: (k, v) => m.set(k, String(v)),
  removeItem: (k) => m.delete(k),
  clear: () => m.clear(),
}; };
globalThis.localStorage = mk();
globalThis.sessionStorage = mk();
let calls = 0;
globalThis.fetch = () => { calls += 1; throw new Error('no network'); };

const here = path.dirname(fileURLToPath(import.meta.url));
const S = await import(pathToFileURL(path.join(here, '..', 'src', 'auth', 'session.js')).href);
const ok = (c, l) => { console.log((c ? '  ok   ' : '  FAIL ') + l); if (!c) process.exitCode = 1; };
const refusal = (p) => p.then(() => null, (e) => e.message);
const users = () => JSON.parse(localStorage.getItem('kirukals.users')) || [];
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const PW = 'correct horse';

console.log('an ordinary account');
const made = await S.signUp({ name: 'Asha', email: ' Asha@Example.com ', password: PW });
ok(made.role === 'admin' && made.email === 'asha@example.com', 'the first account administers the device');
ok(!localStorage.getItem('kirukals.users').includes(PW), 'the password itself is not stored');
S.signOut();
ok(S.currentSession() === null, 'signing out ends the session');
ok((await S.signIn({ email: 'asha@example.com', password: PW })).uid === made.uid, 'signing in returns the same account');
ok(await refusal(S.signIn({ email: 'asha@example.com', password: 'wrong' })), 'a wrong password is refused');
ok(await refusal(S.signUp({ name: 'X', email: 'asha@example.com', password: 'another one' })), 'an account with a password cannot be claimed again');
ok((await S.signUp({ name: 'Ben', email: 'ben@example.com', password: PW })).role === 'member', 'the second account is a member');

await S.changePassword({ uid: made.uid, currentPassword: PW, newPassword: 'a new one entirely' });
ok(await refusal(S.signIn({ email: 'asha@example.com', password: PW })), 'the old password stops working');
ok((await S.signIn({ email: 'asha@example.com', password: 'a new one entirely' })).uid === made.uid, 'the new one works');

const guest = S.startGuestSession();
ok(guest.guest && S.currentSession().uid === 'guest', 'a guest session starts');

console.log('accounts from when there was a server');
localStorage.clear(); sessionStorage.clear();
put('kirukals.users', [{ ...{ id: 'srv-1', name: 'Mira', email: 'mira@example.com', role: 'member', mirrored: true }, salt: 'ab', hash: '00' }]);
ok((await refusal(S.signIn({ email: 'mira@example.com', password: 'nope nope' }))).includes('did not match'), 'a mirrored account still checks its password');

put('kirukals.activity', [
  { uid: 'srv-old', email: 'ravi@example.com', startedAt: 1 },
  { uid: 'srv-2', email: 'Ravi@example.com', startedAt: 2 },
  { uid: 'srv-empty', email: 'ravi@example.com', startedAt: 3 },
  { uid: 'srv-1', email: 'thief@example.com', startedAt: 4 },
]);
for (const uid of ['srv-old', 'srv-2', 'srv-1']) put(`kirukals.index.${uid}`, [{ id: 'd1' }]);
ok((await refusal(S.signIn({ email: 'ravi@example.com', password: PW }))).includes('same email'), 'signing in says how to get the scripts back');
ok((await S.signUp({ name: 'Ravi', email: 'ravi@example.com', password: PW })).uid === 'srv-2', 'the latest library with scripts in it is reopened');
ok((await S.signIn({ email: 'ravi@example.com', password: PW })).uid === 'srv-2', 'and stays open on the next sign-in');
ok((await S.signUp({ name: 'T', email: 'thief@example.com', password: PW })).uid.startsWith('u_'), 'a library somebody owns is never handed over');

put('kirukals.users', [...users(), { id: 'g-1', name: 'Gita', email: 'gita@example.com', role: 'admin', provider: 'google', googleSub: 'x' }]);
ok((await refusal(S.signIn({ email: 'gita@example.com', password: PW }))).includes('same email'), 'a Google account is told to set a password');
const gita = await S.signUp({ name: 'Gita', email: 'gita@example.com', password: PW });
ok(gita.uid === 'g-1' && gita.role === 'admin', 'and keeps its id and role when it does');
ok(users().filter((u) => u.email === 'gita@example.com').length === 1, 'without leaving two of it');

ok(calls === 0, 'nothing touched the network');
