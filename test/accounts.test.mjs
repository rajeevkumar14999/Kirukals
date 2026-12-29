// Signing in: only an email registered on kirukals.in, and offline after the first time.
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

const { secret } = await import('../console/public/secret.js');
// A stand-in for kirukals.in.
const site = new Map();
let online = true, status = null, heard = [];
const join = async (name, email, password) => site.set(email, { name, key: await secret(email, password) });
globalThis.window = { kirukals: { account: { ask: async (what, said) => {
  heard.push([what, said]);
  if (!online) throw new Error('offline');
  if (status) return { status };
  const mine = site.get(said.email);
  if (mine?.key !== said.key) return { status: 401 };
  if (what === 'password') { mine.key = said.newKey; return { status: 204 }; }
  return { status: 200, name: mine.name, email: said.email };
} } } };

const S = await import('../src/auth/session.js');
const ok = (c, l) => { console.log((c ? '  ok   ' : '  FAIL ') + l); if (!c) process.exitCode = 1; };
const refusal = (p) => p.then(() => null, (e) => e.message);
const users = () => JSON.parse(localStorage.getItem('kirukals.users')) || [];
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const PW = 'correct horse';
const signIn = (email, password = PW, more = {}) => S.signIn({ email, password, ...more });

console.log('only registered emails');
ok((await refusal(signIn('asha@example.com')))?.includes('registered on kirukals.in') && !users().length, 'an email that is not registered is refused, and leaves nothing behind');
await join('Asha', 'asha@example.com', PW); await join('Ben', 'ben@example.com', PW);
const made = await signIn(' Asha@Example.com ');
ok(made.role === 'admin' && made.email === 'asha@example.com' && made.name === 'Asha', 'a registered one is let in, and the first administers the device');
ok(JSON.stringify(Object.keys(heard.at(-1)[1]).sort()) === '["computer","email","key"]' && heard.every((h) => h[1].computer === heard[0][1].computer), 'saying only the email, the key and the same number for this computer');
ok(!JSON.stringify(heard).includes(PW) && !localStorage.getItem('kirukals.users').includes(PW), 'the password itself is not sent or stored');
S.signOut();
ok(S.currentSession() === null, 'signing out ends the session');
ok((await signIn('asha@example.com')).uid === made.uid, 'signing in again returns the same account');
ok(await refusal(signIn('asha@example.com', 'wrong')), 'a wrong password is refused');
ok((await signIn('ben@example.com')).role === 'member', 'the second account is a member');

console.log('without the internet');
await join('Cara', 'cara@example.com', PW);
online = false;
ok((await signIn('asha@example.com')).uid === made.uid, 'somebody let in before can go on writing');
ok((await refusal(signIn('asha@example.com', 'wrong')))?.includes('did not match'), 'with the right password only');
ok((await refusal(signIn('cara@example.com')))?.includes('Connect to the internet'), 'the first time needs the internet');
ok((await refusal(S.changePassword({ uid: made.uid, currentPassword: PW, newPassword: 'a new one entirely' })))?.includes('internet'), 'and so does changing a password');
online = true;
status = 429; ok((await refusal(signIn('cara@example.com')))?.includes('Wait a minute') && (await signIn('asha@example.com')).uid === made.uid, 'too many tries stop only somebody new here');
status = 500; ok((await signIn('asha@example.com')).uid === made.uid, 'a fault on the site stops nobody who was let in before'); status = null;

console.log('changing a password');
ok((await refusal(S.changePassword({ uid: made.uid, currentPassword: 'nope', newPassword: 'a new one entirely' })))?.includes('not the current'), 'it needs the old one');
await S.changePassword({ uid: made.uid, currentPassword: PW, newPassword: 'a new one entirely' });
ok(await refusal(signIn('asha@example.com')), 'the old password stops working');
online = false; ok((await signIn('asha@example.com', 'a new one entirely')).uid === made.uid, 'the new one works, also offline'); online = true;
await join('Asha', 'asha@example.com', 'given by the owner');
ok((await signIn('asha@example.com', 'given by the owner')).uid === made.uid, 'one replaced from the console opens the same scripts');
online = false; ok(await refusal(signIn('asha@example.com', 'a new one entirely')), 'and replaces the one remembered here'); online = true;
site.delete('asha@example.com');
ok(await refusal(signIn('asha@example.com', 'given by the owner')), 'somebody taken off the list is refused');

console.log('scripts from before accounts were on the website');
localStorage.clear(); sessionStorage.clear();
const old = async (id, email, password) => {
  const salt = 'ab', enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return { id, name: 'Old', email, role: 'member', salt, hash: Buffer.from(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 200000, hash: 'SHA-256' }, k, 256)).toString('hex') };
};
put('kirukals.users', [await old('u_1', 'mira@example.com', PW), await old('u_2', 'dev@example.com', 'his old one'), { id: 'g-1', name: 'Gita', email: 'gita@example.com', role: 'admin', provider: 'google' }]);
ok((await refusal(signIn('mira@example.com')))?.includes('did not match'), 'they have to register too');
online = false; ok((await refusal(signIn('mira@example.com')))?.includes('Connect to the internet'), 'also when offline'); online = true;
await join('Mira', 'mira@example.com', PW);
ok((await signIn('mira@example.com')).uid === 'u_1', 'then the same email and password open the same scripts');
await join('Dev', 'dev@example.com', PW);
const stop = await signIn('dev@example.com').catch((e) => e);
ok(stop.code === 'old-password', 'with a different password, the one used here before is asked for');
ok((await signIn('dev@example.com', PW, { oldPassword: 'a guess' }).catch((e) => e)).code === 'old-password' && !users()[1].registered, 'and a guess does not open them');
ok((await signIn('dev@example.com', PW, { oldPassword: 'his old one' })).uid === 'u_2', 'and the right one does');
ok((await signIn('dev@example.com')).uid === 'u_2', 'once');
await join('Gita', 'gita@example.com', PW);
const gita = await signIn('gita@example.com');
ok(gita.uid === 'g-1' && gita.role === 'admin' && users().filter((u) => u.email === 'gita@example.com').length === 1, 'a Google account keeps its id and role');

put('kirukals.activity', [
  { uid: 'srv-old', email: 'ravi@example.com', startedAt: 1 },
  { uid: 'srv-2', email: 'Ravi@example.com', startedAt: 2 },
  { uid: 'srv-empty', email: 'ravi@example.com', startedAt: 3 },
  { uid: 'u_1', email: 'thief@example.com', startedAt: 4 },
]);
for (const uid of ['srv-old', 'srv-2', 'u_1']) put(`kirukals.index.${uid}`, [{ id: 'd1' }]);
await join('Ravi', 'ravi@example.com', PW); await join('T', 'thief@example.com', PW);
ok((await signIn('ravi@example.com')).uid === 'srv-2', 'the latest library with scripts in it is reopened');
ok((await signIn('thief@example.com')).uid.startsWith('u_') && users().filter((u) => u.id === 'u_1').length === 1, 'a library somebody owns is never handed over');

console.log('guest sessions, from when there were any');
S.signOut();
sessionStorage.setItem('kirukals.session', JSON.stringify({ uid: 'guest', guest: true }));
ok(S.startGuestSession === undefined && S.currentSession() === null, 'a guest has to sign in like anybody else');
put('kirukals.index.guest', [{ id: 'g1' }, { id: 'g2' }]);
localStorage.setItem('kirukals.doc.guest.g1', 'one'); localStorage.setItem('kirukals.doc.guest.g2', 'two');
const real = localStorage.setItem;
localStorage.setItem = (k, v) => { if (k.endsWith('.g2') && !k.includes('guest')) throw new Error('full'); real(k, v); };
await join('Full', 'full@example.com', PW); await signIn('full@example.com');
localStorage.setItem = real;
ok(localStorage.getItem('kirukals.doc.guest.g1') === 'one' && localStorage.getItem('kirukals.doc.guest.g2') === 'two' && localStorage.getItem('kirukals.index.guest'), 'with no room to move them, their scripts stay whole');
await join('New', 'new@example.com', PW);
const taker = await signIn('new@example.com');
ok(JSON.parse(localStorage.getItem(`kirukals.index.${taker.uid}`)).length === 2 && localStorage.getItem(`kirukals.doc.${taker.uid}.g2`) === 'two', 'the next account here takes their scripts');
ok(!localStorage.getItem('kirukals.index.guest') && !localStorage.getItem('kirukals.doc.guest.g1'), 'and nobody else can');

ok(calls === 0, 'the page itself never touches the network');
