/**
 * Active writing time, reported to the Kirukals console.
 *
 * A second counts when all three are true:
 *   - the Kirukals window is in front (focused and visible), and
 *   - the writer has typed, clicked, scrolled or moved the mouse in the last
 *     five minutes.
 * Walking away, minimising the window or switching to another program stops
 * the clock. Only time is sent — never what is written.
 *
 * About once a minute the seconds go to kirukals_heartbeat(), which also says
 * whether the account has been blocked. With no connection the seconds wait
 * on this computer and are sent when it comes back.
 */
import { supabase, isConfigured } from './supabase';

const IDLE_MS = 5 * 60_000;
const BEAT_MS = 60_000;
const MAX_PER_CALL = 900;          // the database accepts at most 15 min per call
const MAX_PENDING = 12 * 3600;     // never hold more than 12 h of unsent time

const pendingKey = (uid) => `kirukals.usage.pending.${uid}`;
const readPending = (uid) => {
  try { return Math.max(0, Number(localStorage.getItem(pendingKey(uid))) || 0); } catch { return 0; }
};
const writePending = (uid, s) => {
  try { localStorage.setItem(pendingKey(uid), String(Math.min(MAX_PENDING, Math.max(0, Math.round(s))))); } catch { /* best effort */ }
};

function deviceId() {
  try {
    let id = localStorage.getItem('kirukals.device');
    if (!id) {
      id = (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
      localStorage.setItem('kirukals.device', id);
    }
    return id;
  } catch {
    return 'unknown';
  }
}

function deviceName(id) {
  const ua = navigator.userAgent || '';
  const os = /Windows NT 10/.test(ua) ? 'Windows' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Computer';
  const where = /Electron/.test(ua) ? 'desktop app' : 'browser';
  return `${os} ${where} · ${id.slice(0, 4)}`;
}

async function appVersion() {
  try {
    if (window.kirukals?.version) return String(await window.kirukals.version());
  } catch { /* not the desktop app */ }
  return 'web';
}

/**
 * Start counting for this session. Returns a stop function.
 * `onBlocked(reason)` is called once if the console has blocked the account.
 */
export function startUsage(session, { onBlocked } = {}) {
  if (!isConfigured() || !session || session.guest || !session.remote) return () => {};

  const uid = session.uid;
  const sessionId = crypto.randomUUID?.() || null;
  if (!sessionId) return () => {};
  const device = deviceId();
  const name = deviceName(device);
  let version = 'unknown';
  appVersion().then((v) => { version = v; });

  let lastInput = Date.now();
  let stopped = false;
  let sending = false;

  const mark = () => { lastInput = Date.now(); };
  const events = ['keydown', 'mousedown', 'mousemove', 'wheel', 'touchstart', 'pointerdown'];
  events.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));

  // Count once a second; persist so a crash or a closed laptop loses nothing.
  let unsaved = 0;
  const tick = setInterval(() => {
    const active = document.visibilityState === 'visible'
      && document.hasFocus()
      && Date.now() - lastInput < IDLE_MS;
    if (!active) return;
    unsaved += 1;
    if (unsaved >= 10) { writePending(uid, readPending(uid) + unsaved); unsaved = 0; }
  }, 1000);

  const flushLocal = () => {
    if (unsaved) { writePending(uid, readPending(uid) + unsaved); unsaved = 0; }
  };

  const beat = async () => {
    if (stopped || sending) return;
    flushLocal();
    sending = true;
    try {
      // Send the backlog in pieces the database will accept; the first call
      // also opens the session row even when there is nothing to add.
      let first = true;
      while (!stopped) {
        const pending = readPending(uid);
        const chunk = Math.min(pending, MAX_PER_CALL);
        if (!chunk && !first) break;
        const { data, error } = await supabase.rpc('kirukals_heartbeat', {
          p_session: sessionId,
          p_active: chunk,
          p_device_id: device,
          p_device_name: name,
          p_version: version,
        });
        if (error) break; // offline or not set up yet: keep the seconds for later
        if (data?.blocked) {
          stopped = true;
          onBlocked?.(data.reason || '');
          return;
        }
        writePending(uid, readPending(uid) - chunk);
        first = false;
        if (pending - chunk <= 0) break;
      }
    } catch {
      /* network: try again next beat */
    } finally {
      sending = false;
    }
  };

  beat();
  const timer = setInterval(beat, BEAT_MS);
  const onHide = () => { if (document.visibilityState === 'hidden') { flushLocal(); beat(); } };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('online', beat);
  window.addEventListener('beforeunload', flushLocal);

  return () => {
    flushLocal();
    beat();
    stopped = true;
    clearInterval(tick);
    clearInterval(timer);
    events.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('online', beat);
    window.removeEventListener('beforeunload', flushLocal);
  };
}
