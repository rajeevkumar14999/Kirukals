/**
 * The account store.
 *
 * Somebody registers on kirukals.in before downloading, and only an email that
 * is registered there can sign in here. The answer is remembered, so that
 * after the first time they can write without the internet. What they write
 * stays on their own machine: only their email, something made from the
 * password (never the password), a random number for this computer and the
 * version are sent. See electron/account.cjs.
 *
 * Passwords are never stored — what is kept is a PBKDF2-SHA256 hash (200k
 * iterations) with a per-user random salt, so a glance at localStorage does
 * not hand over anyone's password. Be honest about what that is worth:
 * anything in localStorage is readable by any script running on this origin,
 * so this is sensible hygiene for a local app rather than a defence against
 * somebody who already has the machine.
 */

import { secret } from '../../console/public/secret.js';
import { adoptGuestLibrary, scriptCountFor } from '../screenplay/storage.js';

const USERS_KEY = 'kirukals.users';
const SESSION_KEY = 'kirukals.session';
const ITERATIONS = 200000;

const enc = new TextEncoder();
const toHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

function randomHex(bytes = 16) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function derive(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return toHex(bits);
}

// Constant-time-ish comparison so a wrong password does not leak its prefix.
function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || [];
  } catch {
    return [];
  }
}

const writeUsers = (users) => localStorage.setItem(USERS_KEY, JSON.stringify(users));

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

export const emailLooksValid = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));

export function passwordStrength(password) {
  const pw = String(password || '');
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^\w\s]/.test(pw)) score++;
  const label = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'][Math.min(score, 5)];
  return { score: Math.min(score, 5), label };
}

export const accountsExist = () => readUsers().length > 0;

/**
 * The first account created on a device owns it. Accounts made before roles
 * existed have none, so the earliest one is promoted on first read.
 */
function ensureAdmin(users) {
  if (!users.length || users.some((u) => u.role === 'admin')) return users;
  const earliest = users.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
  const patched = users.map((u) => (u.id === earliest.id ? { ...u, role: 'admin' } : { ...u, role: u.role || 'member' }));
  writeUsers(patched);
  return patched;
}

export const isAdmin = (session) => session?.role === 'admin';

/** Everyone with an account on this device, without the password material. */
export function listUsers() {
  return ensureAdmin(readUsers()).map(({ id, name, email, role, createdAt }) => ({
    id,
    name,
    email,
    role: role || 'member',
    createdAt,
  }));
}

/**
 * The library left behind by an account that used to live on the server.
 *
 * Those accounts filed their scripts here under the server's id. Somebody who
 * signed in with Google never had a password on this device, so without this
 * their scripts would still be on the disk with no way to open them. The
 * activity log remembers which id belonged to which email; an id counts only
 * if it has a library and no account already owns it.
 */
function strandedUid(email, users) {
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem('kirukals.activity')) || [];
  } catch {
    return null;
  }
  const owned = new Set(users.map((u) => u.id));
  const match = log
    .filter((r) => r?.uid && !r.guest && normalizeEmail(r.email) === email && !owned.has(r.uid))
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
    .find((r) => scriptCountFor(r.uid) > 0);
  return match ? match.uid : null;
}

/** Ask kirukals.in. Status 0 means that nobody could be reached. */
async function ask(what, said) {
  try {
    return (await window.kirukals.account.ask(what, said)) || { status: 0 };
  } catch {
    return { status: 0 };
  }
}

/** A random number that stands for this computer, and says nothing about it. */
function computer() {
  const KEY = 'kirukals.computer';
  if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, crypto.randomUUID());
  return localStorage.getItem(KEY);
}

const REFUSED = 'That email and password did not match. Only an email registered on kirukals.in can sign in.';
const matches = async (user, password) => Boolean(user?.hash) && equal(await derive(password, user.salt), user.hash);
const withPassword = async (user, password) => {
  const salt = randomHex();
  return { ...user, salt, hash: await derive(password, salt) };
};

export async function signIn({ email, password, oldPassword = '', remember = true }) {
  const cleanEmail = normalizeEmail(email);
  const said = await ask('sign-in', { email: cleanEmail, key: await secret(cleanEmail, password), computer: computer() });
  const users = ensureAdmin(readUsers());
  const mine = users.find((u) => u.email === cleanEmail);

  if (said.status === 401 || said.status === 400) throw new Error(REFUSED);
  if (said.status !== 200) {
    // No answer. Somebody who has been let in here before can go on writing.
    if (mine?.registered) {
      if (await matches(mine, password)) return startSession(mine, remember);
      throw new Error(REFUSED);
    }
    throw new Error(said.status === 429
      ? 'Too many tries. Wait a minute, then try again.'
      : 'Kirukals could not reach kirukals.in. Connect to the internet to sign in here for the first time. After that it works without it.');
  }

  const same = await matches(mine, password);
  // Scripts from before registering moved to the website. Emails there are not
  // checked, so whoever registered this one still has to show it is theirs.
  if (mine?.hash && !mine.registered && !same && !(await matches(mine, oldPassword))) {
    throw Object.assign(new Error(oldPassword
      ? 'That is not the password this computer had for this email.'
      : 'This computer already has scripts for this email. Enter the password you used here before, once, to open them.'), { code: 'old-password' });
  }

  let user = mine || {
    id: strandedUid(cleanEmail, users) || `u_${randomHex(8)}`,
    email: cleanEmail,
    // Whoever sets up the device administers it.
    role: users.length === 0 ? 'admin' : 'member',
    createdAt: Date.now(),
  };
  user = { ...user, name: said.name || user.name || cleanEmail, provider: 'password', registered: true };
  if (!same) user = await withPassword(user, password);
  writeUsers(mine ? users.map((u) => (u.id === user.id ? user : u)) : [...users, user]);
  if (!mine) adoptGuestLibrary(user.id);
  return startSession(user, remember);
}

function startSession(user, remember) {
  const session = {
    uid: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'member',
    provider: user.provider || 'password',
    picture: user.picture || '',
    startedAt: Date.now(),
  };
  const store = remember ? localStorage : sessionStorage;
  store.setItem(SESSION_KEY, JSON.stringify(session));
  (remember ? sessionStorage : localStorage).removeItem(SESSION_KEY);
  return session;
}

/**
 * Change the password, on kirukals.in and here.
 *
 * The old one is checked first. Without that, anyone who found an unlocked
 * machine could lock the owner out of their own drafts.
 */
export async function changePassword({ uid, currentPassword, newPassword }) {
  const user = readUsers().find((u) => u.id === uid);
  if (!user) throw new Error('That account is no longer on this device.');
  if (String(newPassword).length < 8) throw new Error('Use at least 8 characters for your password.');
  if (!(await matches(user, currentPassword))) throw new Error('That is not the current password.');

  const [key, newKey] = await Promise.all([secret(user.email, currentPassword), secret(user.email, newPassword)]);
  const { status } = await ask('password', { email: user.email, key, newKey });
  if (status === 401) throw new Error('Your password was changed somewhere else. Sign out, and sign in with the new one.');
  if (status === 429) throw new Error('Too many tries. Wait a minute, then try again.');
  if (status !== 204) throw new Error('Kirukals could not reach kirukals.in. Connect to the internet to change your password.');

  const changed = await withPassword(user, newPassword);
  writeUsers(readUsers().map((u) => (u.id === uid ? changed : u)));
  return true;
}

export function currentSession() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY);
      const session = raw && JSON.parse(raw);
      // A guest session from an older version: they register like anybody else.
      if (session && !session.guest) return session;
    } catch {
      /* ignore malformed session */
    }
  }
  return null;
}

export function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
