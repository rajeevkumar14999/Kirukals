/**
 * The account store.
 *
 * Accounts belong to the device they were made on. There is no server to ask
 * and nothing is sent anywhere, which is the point: a writer's work, and the
 * account that opens it, stay on their own machine.
 *
 * Passwords are never stored — what is kept is a PBKDF2-SHA256 hash (200k
 * iterations) with a per-user random salt, so a glance at localStorage does
 * not hand over anyone's password. Be honest about what that is worth:
 * anything in localStorage is readable by any script running on this origin,
 * so this is sensible hygiene for a local app rather than a defence against
 * somebody who already has the machine.
 */

import { scriptCountFor } from '../screenplay/storage.js';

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

const NEEDS_PASSWORD =
  'This account has no password yet, because it used to sign in online. Create an account here with the same email and your scripts will be waiting in it.';

export async function signUp({ name, email, password }) {
  const cleanEmail = normalizeEmail(email);
  const cleanName = String(name || '').trim();

  if (!cleanName) throw new Error('Tell us what to put on the title page.');
  if (!emailLooksValid(cleanEmail)) throw new Error('That email address does not look right.');
  if (String(password).length < 8) throw new Error('Use at least 8 characters for your password.');

  const users = readUsers();
  const existing = users.find((u) => u.email === cleanEmail);
  // One made through Google has no password, so this is where it gets one.
  if (existing?.hash) {
    throw new Error('An account already exists for that email. Try signing in.');
  }

  const salt = randomHex();
  if (existing) {
    const claimed = { ...existing, name: cleanName, provider: 'password', salt, hash: await derive(password, salt) };
    writeUsers(users.map((u) => (u.id === existing.id ? claimed : u)));
    return startSession(claimed, true);
  }

  const user = {
    id: strandedUid(cleanEmail, users) || `u_${randomHex(8)}`,
    name: cleanName,
    email: cleanEmail,
    // Whoever sets up the device administers it.
    role: users.length === 0 ? 'admin' : 'member',
    salt,
    hash: await derive(password, salt),
    createdAt: Date.now(),
  };
  writeUsers([...users, user]);
  return startSession(user, true);
}

export async function signIn({ email, password, remember = true }) {
  const cleanEmail = normalizeEmail(email);
  const user = ensureAdmin(readUsers()).find((u) => u.email === cleanEmail);

  // Derive regardless of whether the account exists, so the response time does
  // not reveal which emails are registered.
  const attempt = await derive(password, user?.salt || 'no-such-user');
  if (!user || !user.hash || !equal(attempt, user.hash)) {
    if (user ? !user.hash : strandedUid(cleanEmail, readUsers())) throw new Error(NEEDS_PASSWORD);
    throw new Error('That email and password combination did not match.');
  }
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
    guest: false,
    startedAt: Date.now(),
  };
  const store = remember ? localStorage : sessionStorage;
  store.setItem(SESSION_KEY, JSON.stringify(session));
  (remember ? sessionStorage : localStorage).removeItem(SESSION_KEY);
  return session;
}

/**
 * Change the password of the account signed in on this device.
 *
 * The old one is checked first. Without that, anyone who found an unlocked
 * machine could lock the owner out of their own drafts — and a local account
 * has no email to recover through.
 */
export async function changePassword({ uid, currentPassword, newPassword }) {
  const users = readUsers();
  const user = users.find((u) => u.id === uid);
  if (!user) throw new Error('That account is no longer on this device.');
  if (!user.salt) throw new Error(NEEDS_PASSWORD);
  if (String(newPassword).length < 8) throw new Error('Use at least 8 characters for your password.');

  const attempt = await derive(currentPassword, user.salt);
  if (!equal(attempt, user.hash)) throw new Error('That is not the current password.');

  const salt = randomHex();
  const hash = await derive(newPassword, salt);
  writeUsers(users.map((u) => (u.id === uid ? { ...u, salt, hash } : u)));
  return true;
}

export function startGuestSession() {
  const session = { uid: 'guest', name: 'Guest writer', email: '', role: 'guest', guest: true, startedAt: Date.now() };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.removeItem(SESSION_KEY);
  return session;
}

export function currentSession() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw);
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
