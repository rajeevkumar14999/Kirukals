import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AdminPage from './components/AdminPage';
import ProfilePage from './components/ProfilePage';
import Dock from './components/Dock';
import Notepad from './components/Notepad';
import PadEditor from './components/PadEditor';
import { takeOpenWith } from './openWith';
import HelpDesk from './components/HelpDesk';
import PasswordDialog from './components/PasswordDialog';
import { buildMenus } from './menus';
import DownloadDialog from './components/DownloadDialog';
import { isDesktopApp } from './downloads';
import AnalysisReport from './components/AnalysisReport';
import Preproduction from './components/Preproduction';
import { emptyBoard } from './screenplay/preproduction';
import {
  BackupsDialog,
  ExportPickDialog,
  NewDocumentDialog,
  PortfolioDialog,
} from './components/ProjectDialogs';
import { backupDoc, onBackupState, state as backupState } from './screenplay/backup';
import MenuPanel from './components/MenuPanel';
import PrintPreview from './components/PrintPreview';
import {
  AlternatesDialog,
  FormattingDialog,
  ProgressiveDialog,
  ReadAloudDialog,
  RenameCharacterDialog,
  ScheduleDialog,
  ShortenDialog,
  TaggerDialog,
  WordCountDialog,
} from './components/ToolDialogs';
import { moveSceneBefore, renameCharacter } from './screenplay/tools';
import ChatToasts from './components/ChatToasts';
import SettingsDialog from './components/SettingsDialog';
import AuthPage from './components/AuthPage';
import Editor from './components/Editor';
import TranslateDialog from './components/TranslateDialog';
import RevisionsDialog from './components/RevisionsDialog';
import { applyTranslations } from './screenplay/translate';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import { currentSession, isAdmin, signOut } from './auth/session';
import { endSession, startTracking } from './auth/activity';
import {
  FREE_SCRIPT_LIMIT,
  hasProduction,
  subscriptionFor,
} from './billing/subscription';
import { ensureTrial, spendTrial, trialLeft } from './billing/trial';
import { FREE } from './billing/free';
import { unreadCount } from './community/store';
import { getInstallPrompt, install, isInstalled, onInstallable } from './install';
import { applyPendingUpdate, dismissUpdate, onUpdateReady, updatePending } from './update';

// Read once by the sign-in page to explain why a guest was thrown out.
export const GUEST_EXPIRED_FLAG = 'kirukals.guestExpired';
import { FindReplaceDialog, ShortcutsDialog, TitlePageDialog, WatermarkDialog } from './components/Dialogs';
import ProjectTabs from './components/ProjectTabs';
import { useSettled } from './hooks/useSettled';
import { useWindowMenu } from './hooks/useWindowMenu';
import { useScriptDoc } from './hooks/useScriptDoc';
import { TYPES } from './screenplay/elements';
import { collectVocabulary, computeStats, lockPages, paginate } from './screenplay/paginate';
import { clearMarks, markChanged, toggleMark } from './screenplay/revisions';
import { IMPORT_ACCEPT, importScriptFile } from './screenplay/import';
import {
  download,
  printHtml,
  printScript,
  toFdx,
  toFountain,
  toPlainText,
} from './screenplay/formats';
import {
  StorageFullError,
  blankDoc,
  clearScope,
  deleteDoc,
  loadDoc,
  loadIndex,
  loadPrefs,
  loadTabs,
  saveDoc,
  savePrefs,
  saveTabs,
  setScope,
} from './screenplay/storage';
import './styles/app.css';

const slug = (s) =>
  (s || 'screenplay').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'screenplay';

/** Too narrow for a panel beside the page: it opens over it. See app.css. */
const isNarrow = () => window.matchMedia('(max-width: 820px)').matches;

/**
 * Session gate. Themes are owned up here so the sign-in page and the editor
 * share one preference, and the script library is scoped to the account before
 * any document is read.
 */
export default function App() {
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [session, setSession] = useState(() => {
    const existing = currentSession();
    if (existing) setScope(existing.uid);
    return existing;
  });

  useEffect(() => savePrefs(prefs), [prefs]);

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);

  const [view, setView] = useState('editor');
  const [profileTab, setProfileTab] = useState('board');
  const [profileThreadId, setProfileThreadId] = useState(null);

  // One activity record per signed-in session, heartbeating while the tab is
  // visible. Started here so it covers the admin view as well as the editor.
  useEffect(() => {
    if (!session) return undefined;
    const stop = startTracking(session);
    return () => {
      stop();
      endSession();
    };
  }, [session]);

  const enter = (next) => {
    setScope(next.uid);
    setSession(next);
    setView('editor');
    // Ten free minutes, once per account — a later sign-in resumes the same
    // clock rather than starting a new one.
    ensureTrial(next.uid);
  };

  const leave = ({ guestExpired = false } = {}) => {
    endSession();
    // A guest has nowhere to sign back in to, so their drafts go with them.
    // The trial clock deliberately survives sign-out — that is what makes the
    // ten minutes per account rather than per login.
    if (session?.guest) clearScope(session.uid);
    if (guestExpired) sessionStorage.setItem(GUEST_EXPIRED_FLAG, '1');
    signOut();
    setSession(null);
    setView('editor');
  };

  if (!session) {
    const guestExpired = sessionStorage.getItem(GUEST_EXPIRED_FLAG) === '1';
    return (
      <AuthPage
        onAuthed={enter}
        guestExpired={guestExpired}
        theme={prefs.theme}
        onToggleTheme={() => setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))}
      />
    );
  }

  if (view === 'admin' && isAdmin(session)) {
    return <AdminPage session={session} onExit={() => setView('editor')} />;
  }

  if (view === 'profile') {
    return (
      <ProfilePage
        session={session}
        initialTab={profileTab}
        initialThreadId={profileThreadId}
        onExit={() => setView('editor')}
      />
    );
  }

  // Remount the whole editor per account so no state leaks between libraries.
  return (
    <ScriptApp
      key={session.uid}
      session={session}
      onSignOut={leave}
      onGuestExpired={() => leave({ guestExpired: true })}
      onOpenAdmin={() => setView('admin')}
      onOpenProfile={(tab = 'board', threadId = null) => {
        setProfileTab(tab);
        setProfileThreadId(threadId);
        setView('profile');
      }}
      prefs={prefs}
      setPrefs={setPrefs}
    />
  );
}

function ScriptApp({ session, onSignOut, onGuestExpired, onOpenAdmin, onOpenProfile, prefs, setPrefs }) {
  const [index, setIndex] = useState(() => loadIndex());
  const [savedAt, setSavedAt] = useState(null);
  const [dialog, setDialog] = useState(null); // 'title' | 'find' | 'shortcuts'

  // Printing shows the pages first. Every route to the printer goes through
  // here so there is one answer to "what will come out", not several.
  const showPrint = () => setDialog('print-preview');
  const [settingsPage, setSettingsPage] = useState(null); // which Customize page
  const [jump, setJump] = useState(null);
  // Bumped by the toolbar's Comment button; the editor knows which line is live.
  const [commentTick, setCommentTick] = useState(0);
  // Bumped by the menu's dual-dialogue command; the editor knows the line.
  const [dualTick, setDualTick] = useState(0);
  const [notice, setNotice] = useState(null);
  const [billingTick, setBillingTick] = useState(0);
  // Notifications live in storage, so poll rather than subscribe.
  const [unread, setUnread] = useState(() => unreadCount(session.uid));
  // The prompt is captured at startup (see install.js) — read whatever is
  // already waiting, then follow it.
  const [canInstall, setCanInstall] = useState(() => Boolean(getInstallPrompt()));
  const [trialMs, setTrialMs] = useState(() => trialLeft(session.uid));
  const [active, setActive] = useState({ element: null, i: 0 });
  const [section, setSection] = useState('project');
  const [menuOpen, setMenuOpen] = useState(false);
  // The panel beside the rail can be put away to give the page the screen.
  const [panelOpen, setPanelOpen] = useState(() => !isNarrow());
  // Which document of this project is on the canvas: the script, the private
  // pad, or one the writer added.
  const [docView, setDocView] = useState('screenplay');
  const [notepadOpen, setNotepadOpen] = useState(false);
  const toggleNotepad = () => setNotepadOpen((o) => !o);
  // Which preproduction sheet is on the canvas, when that section is showing.
  const [ppSheet, setPpSheet] = useState('locations');
  const [backup, setBackup] = useState(() => backupState());
  const [updateReady, setUpdateReady] = useState(false);
  // Set when a save is refused for want of room; cleared by the next save that works.
  const [storageFull, setStorageFull] = useState(null);
  // How the copy on the server is doing. Never blocks the writing.

  // Reopen the most recent script, or start a fresh one on first run.
  const initial = useRef(null);
  if (!initial.current) {
    const first = loadIndex()[0];
    initial.current = (first && loadDoc(first.id)) || saveDoc(blankDoc());
  }

  const {
    doc, update: writeDoc, reset, takeHistory, undo, redo, canUndo, canRedo, noteCaret,
  } = useScriptDoc(initial.current);

  // The script as of the last render, for anything that finishes later than
  // it started, such as a file being read in.
  const latest = useRef(doc);
  latest.current = doc;

  // Which scripts are open in tabs, in order. The one on screen always is.
  const [tabs, setTabs] = useState(() => {
    const open = loadTabs();
    return open.includes(doc.id) ? open : [...open, doc.id];
  });
  useEffect(() => saveTabs(tabs), [tabs]);

  /**
   * Every change to the script, with revision marks applied on the way past.
   *
   * Marking sits here rather than in the editor because it must catch every
   * change there is: typing, pasting, a translation applied, a
   * scene dragged somewhere else. Anything that edits the script goes
   * through this function, so anything that edits the script is marked.
   */
  const update = useCallback(
    (producer, opts) =>
      writeDoc((d) => {
        const next = typeof producer === 'function' ? producer(d) : producer;
        if (!d.revisions?.marking || !next || next === d || next.elements === d.elements) return next;
        const marked = markChanged(d.elements, next.elements, d.revisions.current || 'blue');
        return marked === next.elements ? next : { ...next, elements: marked };
      }, opts),
    [writeDoc],
  );

  // Read from the payment ledger on this device.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subscription = useMemo(() => subscriptionFor(session.uid), [session.uid, billingTick]);

  // While the app is free, everyone counts as paid: no clock, no lock, no limit.
  const paid = FREE || subscription.status === 'active';
  const isPro = paid;
  // Preproduction is sold on its own; billingTick refreshes it after a payment.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // One price now buys the whole program, preproduction included. The old
  // separate production plan is still honoured for anybody who bought it.
  const production = paid || hasProduction(session); // eslint-disable-line
  // Whoever administers this install is not charged to use their own app.
  const exempt = isPro || session.role === 'admin';

  /**
   * Burn trial time only while the tab is visible, and only for accounts that
   * have not paid. When it runs out the paywall opens and stays open.
   */
  useEffect(() => {
    if (exempt) return undefined;

    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const delta = now - last;
      last = now;
      if (document.visibilityState !== 'visible') return;
      setTrialMs(spendTrial(session.uid, delta));
    };

    const timer = setInterval(tick, 1000);
    const onVisible = () => { last = Date.now(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [exempt, session.uid]);

  /**
   * The pad is locked once the trial is spent and the account is not paid up.
   * A *pending* payment is not a paid account — the lock stays on until an
   * admin approves it, which is the whole point of verifying.
   */
  const locked = !exempt && trialMs <= 0 && !paid;

  // A guest cannot subscribe, so their time ending erases the session instead.
  useEffect(() => {
    if (locked && session.guest) onGuestExpired();
  }, [locked, session.guest, onGuestExpired]);

  // While locked, re-read the ledger so an approval on this device lifts the
  // lock without the writer having to reload.
  useEffect(() => {
    if (!locked || session.guest) return undefined;
    const timer = setInterval(() => setBillingTick((t) => t + 1), 4000);
    return () => clearInterval(timer);
  }, [locked, session.guest]);

  useEffect(() => {
    const timer = setInterval(() => setUnread(unreadCount(session.uid)), 5000);
    return () => clearInterval(timer);
  }, [session.uid]);

  useEffect(() => onInstallable((p) => setCanInstall(Boolean(p))), []);

  /*
    What the panels read.

    Deferring alone was not enough: a low-priority render is still the same
    thread, and at a hundred and twenty pages the scene list, the cast and
    the locations were being rebuilt from six and a half thousand elements
    behind every keystroke. Nobody reads a scene list while typing a word,
    so it catches up a third of a second after the typing stops.
  */
  const settled = useSettled(useDeferredValue(doc), 300);
  // Except for a different script, whose panels must not show the last one's.
  const quietDoc = settled.id === doc.id ? settled : doc;

  /*
    Two questions, asked at two speeds.

    Where the pages break has to be current: it decides which sheet a line
    is drawn on, and a stale answer makes a newly typed line jump. The
    scene list, the cast and the word count are read by panels nobody is
    looking at while they type, and walking every element to rebuild them
    on each keystroke was most of what a long script cost.

    So the layout is worked out live and the rest catches up when the
    typing stops.
  */
  const layout = useMemo(() => paginate(doc.elements, doc.lock), [doc.elements, doc.lock]);
  const settledStats = useMemo(
    () => computeStats(quietDoc.elements, quietDoc.lock),
    [quietDoc.elements, quietDoc.lock],
  );
  const stats = useMemo(
    () => ({ ...settledStats, pages: layout.pages, pageOf: layout.pageOf, pageCount: layout.pageCount }),
    [settledStats, layout],
  );

  /**
   * The panels read the script; nobody types into them.
   *
   * Every keystroke used to rebuild the scene list, the cast, the locations
   * and the shot breakdown before the letter appeared on the page. Deferring
   * lets the letter land first and the panels catch up a beat later — and if
   * the next key comes before they have finished, React abandons that work and
   * starts again, so a fast typist never pays for a list they are not looking
   * at.
   */
  const vocab = useMemo(() => collectVocabulary(quietDoc.elements), [quietDoc.elements]);
  const commentCount = useMemo(
    () => doc.elements.reduce((n, el) => n + (el.comments?.length || 0), 0),
    [doc.elements],
  );

  /* ---------------- project documents ---------------- */

  useEffect(() => onBackupState(setBackup), []);

  /**
   * There is no script sync, and that is the design.
   *
   * A screenplay is a file on the writer's own machine and stays there. The
   * account exists to know who somebody is and that they have paid; it has
   * never held a page of anybody's work and is not going to.
   *
   * The cost of that is real and is said plainly on the website rather than
   * discovered: a second computer starts empty, and a dead hard drive takes
   * the drafts with it. External backups answers both, which is why it is a
   * menu item and not a promise nobody checks.
   */
  useEffect(() => onUpdateReady(setUpdateReady), []);

  /** The Comments panel, whatever was on screen before it. */
  const showComments = () => {
    setSection('comments');
    setPanelOpen(true);
    if (String(docView).startsWith('pp:') || docView === 'analysis') setDocView('screenplay');
  };

  const openDocument = (doc.documents || []).find((d) => d.id === docView) || null;

  const makeDocument = (name, body = '') => {
    const id = `d_${Date.now().toString(36)}`;
    update((d) => ({ ...d, documents: [...(d.documents || []), { id, name, body }] }), { aside: true });
    return id;
  };

  const addDocument = (name) => setDocView(makeDocument(name));

  const renameDocument = (id, name) =>
    update(
      (d) => ({ ...d, documents: (d.documents || []).map((x) => (x.id === id ? { ...x, name } : x)) }),
      { aside: true },
    );

  const deleteDocument = (id) => {
    update((d) => ({ ...d, documents: (d.documents || []).filter((x) => x.id !== id) }), { aside: true });
    setDocView((v) => (v === id ? 'screenplay' : v));
  };

  const setDocumentBody = (id, body) =>
    update(
      (d) =>
        id === 'pad'
          ? { ...d, pad: body }
          : { ...d, documents: (d.documents || []).map((x) => (x.id === id ? { ...x, body } : x)) },
      { aside: true },
    );

  /** Write the open script into the backup folder, and say so either way. */
  const backupNow = async () => {
    try {
      const done = await backupDoc(doc);
      setNotice(
        done
          ? { kind: 'ok', text: 'A copy has been written to your backup folder.' }
          : { kind: 'warn', text: 'No backup folder chosen yet.' },
      );
    } catch (e) {
      setNotice({ kind: 'error', text: `Backup failed: ${e.message || e}` });
    }
  };

  /* ---------------- pins, graveyard, alternates, tags ---------------- */

  const patchElement = (id, patch) =>
    update((d) => ({
      ...d,
      elements: d.elements.map((el) => (el.id === id ? { ...el, ...patch(el) } : el)),
    }));

  /** Pin the line you are on, or let it go if it is already pinned. */
  const togglePin = (id = active.element?.id) => {
    if (!id) return;
    update((d) => {
      const pins = d.pins || [];
      return { ...d, pins: pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id] };
    });
  };

  /** Put a buried line back at the end of the script. */
  const exhume = (buriedId) =>
    update((d) => {
      const row = (d.graveyard || []).find((g) => g.buriedId === buriedId);
      if (!row) return d;
      const { buriedId: _drop, at: _when, ...el } = row;
      return {
        ...d,
        elements: [...d.elements, { ...el, id: `e_${Date.now().toString(36)}` }],
        graveyard: d.graveyard.filter((g) => g.buriedId !== buriedId),
      };
    });

  const forget = (buriedId) =>
    update((d) => ({ ...d, graveyard: (d.graveyard || []).filter((g) => g.buriedId !== buriedId) }));

  // Alternates: swapping trades the line on the page for the one in the list,
  // so the version you are leaving is never thrown away.
  const pickAlternate = (i) =>
    patchElement(active.element.id, (el) => ({
      text: el.alts[i],
      styles: [],
      alts: el.alts.map((t, n) => (n === i ? el.text : t)),
    }));

  const addAlternate = (text) =>
    patchElement(active.element.id, (el) => ({ alts: [...(el.alts || []), text] }));

  const dropAlternate = (i) =>
    patchElement(active.element.id, (el) => ({ alts: el.alts.filter((_, n) => n !== i) }));

  const addTag = (tag) =>
    patchElement(active.element.id, (el) => ({ tags: [...(el.tags || []), tag] }));

  const dropTag = (i) =>
    patchElement(active.element.id, (el) => ({ tags: el.tags.filter((_, n) => n !== i) }));

  /** Swap one phrase inside one line, for the prose checker's "fix". */
  const replacePhrase = (id, at, phrase, replacement) =>
    patchElement(id, (el) =>
      el.text.slice(at, at + phrase.length) === phrase
        ? { text: el.text.slice(0, at) + replacement + el.text.slice(at + phrase.length), styles: [] }
        : {},
    );

  /* ---------------- writing schedule ---------------- */

  // Count pages written today: the day's first reading is the baseline, and
  // anything above it is progress. Nothing is logged for a day not worked.
  useEffect(() => {
    const day = new Date().toISOString().slice(0, 10);
    setPrefs((p) => {
      const s = { goal: 3, history: {}, baseline: {}, ...(p.schedule || {}) };
      const base = s.baseline[day] ?? stats.pageCount;
      const done = Math.max(0, stats.pageCount - base, s.history[day] || 0);
      if (s.baseline[day] === base && s.history[day] === done) return p;
      return {
        ...p,
        schedule: {
          ...s,
          baseline: { ...s.baseline, [day]: base },
          history: { ...s.history, [day]: done },
        },
      };
    });
  }, [stats.pageCount, setPrefs]);

  /* ---------------- persistence ---------------- */

  /*
    What the window asks before it closes.

    The app autosaves, so most of the time there is nothing to lose and the
    window should simply close -- being asked "save?" when everything is
    already saved teaches people to dismiss the question without reading it,
    which is how the one that mattered gets dismissed too. So a flag is kept
    here: set the moment the script changes, cleared the moment it is written.
    The desktop reads it on close and only interrupts when there really is
    unwritten work.
  */
  const unsaved = useRef(false);


  // Autosave must never take the app down with it. A full browser store is a
  // condition to report, not an exception to throw during a keystroke.
  // The document changed; until it is written, the window must say so.
  useEffect(() => { unsaved.current = true; }, [doc]);

  /*
    The desktop shell asks these two questions on its way out: is there
    anything unwritten, and if so please write it. Kept on the window because
    the main process can only reach the page by evaluating script in it.
  */
  useEffect(() => {
    window.__kirukalsUnsaved = () => unsaved.current === true;
    window.__kirukalsSave = () => { flushSaveRef.current?.(); return true; };
  }, []);
  const flushSaveRef = useRef(null);


  const flushSave = useCallback(
    (d) => {
      try {
        const stamped = saveDoc(d);
        unsaved.current = false;
        setSavedAt(stamped.updatedAt);
        setIndex(loadIndex());
        setStorageFull(null);
        return true;
      } catch (e) {
        if (!(e instanceof StorageFullError)) throw e;
        setStorageFull(e.message);
        return false;
      }
    },
    [session],
  );

  useEffect(() => {
    setSavedAt(null);
    const t = setTimeout(() => flushSave(doc), 700);
    return () => clearTimeout(t);
  }, [doc, flushSave]);

  // Closing with a save still in flight.
  //
  // The save is written on the way out either way — that is free and it is the
  // work. The prompt on top of it is the setting's doing, and it is worth
  // having because the local write is only half the job: the copy in the cloud
  // needs the network, which a closing window does not wait for.
  useEffect(() => {
    const leaving = (e) => {
      if (savedAt !== null) return;
      flushSave(doc);
      if (prefs.confirmClose === false) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, [savedAt, doc, flushSave, prefs.confirmClose]);

  /* ---------------- script management ---------------- */

  // What each script in a tab was left like: its undo history, its caret, how
  // far down the page was, and which of its documents was showing.
  const left = useRef(new Map());
  const canvas = useRef(null);
  const scrollTo = useRef(null);

  /**
   * Put another script on screen. Every way of changing script comes through
   * here, because all of them have to save the one being left first: autosave
   * waits for a pause in the typing, and changing script would cancel it.
   *
   * Returns false, having changed nothing, if that save could not be made.
   */
  const show = (next) => {
    const from = latest.current;
    if (next.id === from.id) return true;
    if (unsaved.current && !flushSave(from)) return false;
    const stamp = (id) => loadIndex().find((d) => d.id === id)?.updatedAt;
    left.current.set(from.id, {
      history: takeHistory(), caret: caret.current, scroll: canvas.current?.scrollTop, view: docView, stamp: stamp(from.id),
    });

    // Saved since by another window, a script's old history no longer fits it.
    const was = left.current.get(next.id);
    const back = was?.stamp === stamp(next.id) ? was : null;
    reset(next, back?.history);
    setTabs((ids) => (ids.includes(next.id) ? ids : [...ids, next.id]));
    setActive({ element: null, i: 0 });
    caret.current = back?.caret || null;
    wasOpen.current = null;
    scrollTo.current = back?.scroll ?? 0;
    setJump(back?.caret ? { ...back.caret, at: Date.now(), scroll: 'none' } : null);
    // A report or a production sheet stays up, now about this script.
    const sheet = (v) => v === 'analysis' || String(v).startsWith('pp:');
    setDocView((v) => (sheet(v) ? v : back && !sheet(back.view) ? back.view : 'screenplay'));
    return true;
  };

  useLayoutEffect(() => {
    if (canvas.current && scrollTo.current !== null) canvas.current.scrollTop = scrollTo.current;
    scrollTo.current = null;
  }, [doc.id]);

  const openDoc = (id) => {
    const next = loadDoc(id);
    if (next) show(next);
  };

  /** Close a tab. The script stays in the portfolio; nothing is deleted. */
  const closeTab = (id) => {
    if (tabs.length < 2) return;
    if (id === doc.id) {
      const at = tabs.indexOf(id);
      const next = loadDoc(tabs[at + 1] || tabs[at - 1]);
      if (!next || !show(next)) return;
    }
    left.current.delete(id);
    setTabs((ids) => ids.filter((t) => t !== id));
  };

  const stepTab = (by) => {
    if (tabs.length > 1) openDoc(tabs[(tabs.indexOf(doc.id) + by + tabs.length) % tabs.length]);
  };

  const newDoc = () => {
    // The free tier keeps a few scripts.
    if (!paid && index.length >= FREE_SCRIPT_LIMIT) {
      setNotice({
        kind: 'warn',
        text: `A free account keeps ${FREE_SCRIPT_LIMIT} scripts. Back one up and delete it to make room.`,
      });
      return;
    }
    const d = saveDoc(blankDoc(`Untitled ${index.length + 1}`));
    setIndex(loadIndex());
    show(d);
  };

  const removeDoc = (id) => {
    if (!window.confirm('Delete this script? This cannot be undone.')) return;
    deleteDoc(id);
    setIndex(loadIndex());
    left.current.delete(id);
    setTabs((ids) => ids.filter((t) => t !== id));
  };

  // The menu and the Project panel both open this one picker. It lives in the
  // app itself, so it is there whichever panel is open, or none.
  const importInput = useRef(null);
  const pickImport = () => importInput.current?.click();

  const importFile = async (file) => {
    setNotice(null);
    try {
      const parsed = await importScriptFile(file);
      const base = blankDoc(file.name.replace(/\.[^.]+$/, ''));
      const title = parsed.titlePage?.title || base.name;
      const d = saveDoc({
        ...base,
        ...parsed.rest,
        name: title,
        titlePage: { ...base.titlePage, ...parsed.titlePage, title },
        elements: parsed.elements,
      });
      setIndex(loadIndex());
      show(d);
      if (isNarrow()) setPanelOpen(false); // it would be covering the script
      setNotice({
        kind: parsed.notes.length ? 'warn' : 'ok',
        text: [
          `Imported ${parsed.elements.length} elements from ${file.name}.`,
          ...parsed.notes,
        ].join(' '),
      });
    } catch (err) {
      setNotice({ kind: 'error', text: `Could not import ${file.name}: ${err.message}` });
    }
  };

  const exportAs = async (kind, filename) => {
    const name = filename || slug(doc.titlePage?.title || doc.name);
    if (kind === 'fountain') return download(`${name}.fountain`, toFountain(doc));
    if (kind === 'fdx') return download(`${name}.fdx`, toFdx(doc), 'application/xml');
    if (kind === 'txt') return download(`${name}.txt`, toPlainText(doc));
    if (kind === 'json') return download(`${name}.json`, JSON.stringify(doc, null, 2), 'application/json');
    if (kind === 'pdf') {
      /*
        On the desktop the pages are rendered to a PDF and saved like any
        other file. In a browser there is no such thing, so the print
        preview stands in -- the writer chooses "Save as PDF" there.
      */
      const files = typeof window !== 'undefined' && window.kirukals?.files;
      if (!files?.pdf) { showPrint(); return { canceled: false }; }
      const made = await files.pdf(printHtml(doc, prefs), prefs.paper);
      if (!made?.ok) return { canceled: false, error: made?.error };
      return files.save(`${name}.pdf`, { base64: made.base64 }, 'pdf');
    }
    return undefined;
  };

  // Kept current so the close handler saves the document as it stands now.
  flushSaveRef.current = () => flushSave(doc);

  /* ---------------- the menu ---------------- */

  const pinned = (doc.pins || []).includes(active.element?.id);

  const menuItems = [
    ...(updatePending() && !updateReady
      ? [{
          id: 'm-update',
          label: 'Reload into the new version',
          badge: 'ready',
          keywords: 'update reload version',
          run: applyPendingUpdate,
        }]
      : []),
    { group: true, label: 'Script' },
    { id: 'm-new', label: 'New script', run: newDoc },
    { id: 'm-title', label: 'Title page…', run: () => setDialog('title') },
    { id: 'm-portfolio', label: 'Open Portfolio', shortcut: 'Ctrl+O', keywords: 'scripts library', run: () => setDialog('portfolio') },
    { id: 'm-backups', label: 'Set External Backups', keywords: 'backup folder', run: () => setDialog('backups') },
    { id: 'm-watermark', label: 'Watermark…', run: () => setDialog('watermark') },
    {
      id: 'm-pins',
      label: pinned ? 'Unpin this line' : 'Pin this line',
      shortcut: 'Ctrl+Alt+K',
      badge: (doc.pins || []).length || undefined,
      keywords: 'pins',
      run: () => { togglePin(); setSection('project'); },
    },
    {
      id: 'm-alts', label: 'Line Alternates', shortcut: 'Ctrl+Alt+A', arrow: true,
      keywords: 'alternates versions', run: () => setDialog('alternates'),
    },
    {
      id: 'm-dual',
      label: active.element?.dual ? 'Separate this speech' : 'Speak at the same time',
      shortcut: 'Ctrl+Alt+D',
      keywords: 'dual dialogue simultaneous overlap together',
      run: () => setDualTick((n) => n + 1),
    },

    {
      id: 'm-grave', label: 'Graveyard', arrow: true,
      badge: (doc.graveyard || []).length || undefined,
      keywords: 'deleted restore', run: () => setSection('project'),
    },
    {
      id: 'm-comments', label: 'Comments', arrow: true,
      badge: commentCount || undefined,
      shortcut: 'Ctrl+Alt+M', run: () => showComments(),
    },
    {
      id: 'm-spell', label: 'Spelling & Grammar', arrow: true,
      keywords: 'spelling', run: () => setSection('tools'),
    },
    { group: true, label: 'Edit' },
    {
      id: 'm-find', label: 'Find & replace', shortcut: 'Ctrl+F',
      keywords: 'search replace', run: () => setDialog('find'),
    },
    {
      id: 'm-comment', label: 'Comment on this line', shortcut: 'Ctrl+Alt+M',
      keywords: 'note comment', run: () => setCommentTick((n) => n + 1),
    },
    {
      id: 'm-focus',
      label: prefs.focusMode ? 'Leave focus mode' : 'Focus mode',
      keywords: 'focus dim concentrate',
      run: () => setPrefs((p) => ({ ...p, focusMode: !p.focusMode })),
    },
    {
      id: 'm-theme',
      label: prefs.theme === 'dark' ? 'Light theme' : 'Dark theme',
      keywords: 'theme dark light',
      run: () => setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' })),
    },

    { group: true, label: 'Tools' },
    { id: 'm-tagger', label: 'Tagger', shortcut: 'Ctrl+Alt+T', run: () => setDialog('tagger') },
    { id: 'm-read', label: 'ReadAloud', keywords: 'speech voice', run: () => setDialog('readaloud') },
    {
      id: 'm-translate', label: 'AutoTranslate',
      keywords: 'translate tamil language dialogue action',
      run: () => setDialog('translate'),
    },
    { id: 'm-sched', label: 'Writing Schedule', keywords: 'goal pages', run: () => setDialog('schedule') },
    { id: 'm-rename', label: 'Rename Character…', run: () => setDialog('rename') },
    { id: 'm-prog', label: 'Present Progressive…', keywords: 'ing prose', run: () => setDialog('progressive') },
    { id: 'm-short', label: 'Shorten Document…', keywords: 'cut trim', run: () => setDialog('shorten') },
    { id: 'm-fmt', label: 'Check Formatting…', keywords: 'lint errors', run: () => setDialog('formatting') },
    { id: 'm-count', label: 'Word Count', keywords: 'words pages', run: () => setDialog('wordcount') },

    ...(isDesktopApp()
      ? []
      : [{
          id: 'm-download',
          label: 'Download for Windows',
          keywords: 'desktop exe install download offline app',
          run: () => setDialog('download'),
        }]),

    { group: true, label: 'Help' },
    {
      id: 'm-shortcuts', label: 'Keyboard shortcuts', shortcut: '?',
      keywords: 'keys shortcuts help', run: () => setDialog('shortcuts'),
    },
    {
      id: 'm-account', label: 'Profile & account',
      keywords: 'account profile sign out membership',
      run: () => onOpenProfile('board'),
    },

    { group: true, label: 'Share' },
    { id: 'm-print', label: 'Print / Save as PDF', shortcut: 'Ctrl+P', run: () => showPrint() },
    { id: 'm-fountain', label: 'Export Fountain (.fountain)', run: () => exportAs('fountain') },
    { id: 'm-fdx', label: 'Export Final Draft (.fdx)', run: () => exportAs('fdx') },
    { id: 'm-txt', label: 'Export plain text (.txt)', run: () => exportAs('txt') },
    { id: 'm-json', label: 'Backup (.json)', run: () => exportAs('json') },
  ];

  // The shortcuts that belong to the menu rather than to a line of text.
  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey && !e.ctrlKey && e.key === '/') {
        e.preventDefault();
        setMenuOpen((m) => !m);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyO' || e.key.toLowerCase() === 'o')) {
        e.preventDefault();
        setDialog('portfolio');
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || !e.altKey) return;
      const k = e.code === 'KeyT' ? 't'
        : e.code === 'KeyA' ? 'a'
          : e.code === 'KeyK' ? 'k'
            : e.code === 'KeyN' ? 'n'
              : e.key.toLowerCase();
      if (k === 'n') { e.preventDefault(); toggleNotepad(); }
      if (k === 't') { e.preventDefault(); setDialog('tagger'); }
      if (k === 'a') { e.preventDefault(); setDialog('alternates'); }
      if (k === 'k') { e.preventDefault(); togglePin(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // rebound each render so it always sees the current line

  // Ctrl+Tab goes round the open projects. Caught on the way down, because in
  // the editor Tab changes the kind of line.
  useEffect(() => {
    const onKey = (e) => {
      if (!e.ctrlKey || e.altKey || e.key !== 'Tab' || dialog) return;
      e.preventDefault();
      e.stopPropagation();
      stepTab(e.shiftKey ? -1 : 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }); // rebound each render so it always sees the current tabs

  /* ---------------- editing operations ---------------- */

  // Where the writing was left off — the line and the offset into it. Set by
  // the editor as the caret moves; read when a dialog hands the caret back.
  const caret = useRef(null);

  /* ---------------- revisions and locked pages ---------------- */

  const setRevisions = (next) => update((d) => ({ ...d, revisions: next }));

  /*
    Clearing marks must not itself be marked, or clearing would be
    impossible — so it goes straight to the document, around the marking.
  */
  const clearRevisions = (colour) =>
    writeDoc((d) => {
      const els = clearMarks(d.elements, colour);
      return els === d.elements ? d : { ...d, elements: els };
    });

  const markLine = (id) =>
    writeDoc((d) => ({
      ...d,
      elements: toggleMark(d.elements, id, d.revisions?.current || 'blue'),
    }));

  /**
   * Lock or unlock the page numbers.
   *
   * Locking records where the breaks fall right now; unlocking throws the
   * record away and lets the script repaginate, which is a real change to
   * every page number after the first edit, so it is offered plainly rather
   * than happening by itself.
   */
  const lockPaging = (on) =>
    writeDoc((d) => ({ ...d, lock: on ? lockPages(d.elements) : null }));

  // Move a whole scene: its heading plus everything up to the next heading.
  const moveScene = (sceneId, delta) => {
    update((d) => {
      const els = d.elements;
      const starts = els.map((e, i) => (e.type === 'scene_heading' ? i : -1)).filter((i) => i >= 0);
      const at = starts.indexOf(els.findIndex((e) => e.id === sceneId));
      const target = at + delta;
      if (at === -1 || target < 0 || target >= starts.length) return d;

      const blockOf = (n) =>
        els.slice(starts[n], n + 1 < starts.length ? starts[n + 1] : els.length);

      const a = Math.min(at, target);
      const b = Math.max(at, target);
      const head = els.slice(0, starts[a]);
      const tail = els.slice(b + 1 < starts.length ? starts[b + 1] : els.length);
      return { ...d, elements: [...head, ...blockOf(b), ...blockOf(a), ...tail] };
    });
  };

  // Dropping a scene somewhere else on the page, as opposed to nudging it
  // up or down in the sidebar.
  const dropScene = (sceneId, beforeId) =>
    update((d) => {
      const els = moveSceneBefore(d.elements, sceneId, beforeId);
      return els === d.elements ? d : { ...d, elements: els };
    });

  const replaceAll = (query, replacement, caseSensitive) => {
    const re = new RegExp(
      query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      caseSensitive ? 'g' : 'gi',
    );
    update((d) => ({
      ...d,
      elements: d.elements.map((el) => {
        const text = el.text.replace(re, replacement);
        if (text === el.text) return el;
        return { ...el, text: TYPES[el.type].uppercase ? text.toUpperCase() : text };
      }),
    }));
    setDialog(null);
  };

  const setActiveType = (type) => {
    const el = active.element;
    // Already that: nothing to change, and nothing for undo to take back.
    if (!el || el.type === type) return;
    update((d) => ({
      ...d,
      elements: d.elements.map((x) =>
        x.id === el.id
          ? { ...x, type, text: TYPES[type].uppercase ? x.text.toUpperCase() : x.text }
          : x,
      ),
    }));
    setJump({ id: el.id, pos: el.text.length, at: Date.now() });
  };

  /** Open one of the production sheets, from wherever it was asked for. */
  const openSheet = (sheet) => {
    setPpSheet(sheet);
    setSection('preproduction');
    setPanelOpen(true);
    setDocView(`pp:${sheet}`);
  };

  // Arrived by a link to one of the tools, from the website.
  useEffect(() => {
    const what = takeOpenWith();
    if (!what) return;
    if (['locations', 'cast', 'costumes', 'shots', 'plan', 'budget', 'deck'].includes(what)) openSheet(what);
    else if (['project', 'comments'].includes(what)) { setSection(what); setPanelOpen(true); }
    else if (['title', 'portfolio', 'backups', 'revisions', 'watermark'].includes(what)) setDialog(what);
    else if (what === 'export') setDialog('exportpick');
    else if (what === 'analysis') setDocView('analysis');
    else if (what === 'notepad') setNotepadOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arriving
  }, []);

  /** Customize, opened straight onto the page that was asked for. */
  const openSettings = (page) => setSettingsPage(page);

  /** Undo or redo, then go back to the line it happened on. */
  const stepBack = useCallback(() => {
    const where = undo();
    // 'nearest' so the page only moves if the line is actually off-screen.
    if (where?.id) setJump({ ...where, at: Date.now(), scroll: 'nearest' });
  }, [undo]);

  const stepForward = useCallback(() => {
    const where = redo();
    // 'nearest' so the page only moves if the line is actually off-screen.
    if (where?.id) setJump({ ...where, at: Date.now(), scroll: 'nearest' });
  }, [redo]);

  const menus = buildMenus({
    doc, session, prefs, setPrefs, active, pinned,
    canUndo, canRedo, undo: stepBack, redo: stepForward,
    section, panelOpen, setSection, setPanelOpen,
    setDialog, setDocView, openSheet, setActiveType, openSettings,
    newDoc, printScript, togglePin,
    setCommentTick, setDualTick,
    onOpenProfile, onSignOut,
    onImport: pickImport,
    onHelp: () => window.dispatchEvent(new CustomEvent('kirukals:help')),
    toggleLock: lockPaging, notepadOpen, toggleNotepad,
  });
  useWindowMenu(menus);

  /* ---------------- global shortcuts ---------------- */

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) stepForward();
        else stepBack();
      } else if (k === 'y') {
        e.preventDefault();
        stepForward();
      } else if (k === 'f') {
        e.preventDefault();
        setDialog('find');
      } else if (k === 'p') {
        e.preventDefault();
        showPrint();
      } else if (k === 's') {
        e.preventDefault();
        flushSave(doc);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doc, undo, redo, flushSave]);

  /**
   * Where the caret is, told to two places.
   *
   * The screen needs it to know which line is active. The history needs it
   * so that undoing can put the writer back where the change happened —
   * without that, the text returns and the caret does not, which is the
   * half of undo people actually notice.
   */
  const onActiveChange = useCallback((element, i, pos) => {
    setActive((prev) => (prev.element === element && prev.i === i ? prev : { element, i }));
    if (element?.id) {
      noteCaret({ id: element.id, pos: pos ?? null });
      // Kept in a ref rather than in state: a number that changes on every
      // arrow key would re-render the whole editor for a caret nobody has
      // asked about.
      caret.current = { id: element.id, pos };
    }
  }, [noteCaret]);

  /**
   * Closing a dialog gives the writing back the caret.
   *
   * Every shortcut that opens something — find, word count, the tagger —
   * takes focus away from the page. Handing it back is not a courtesy: a
   * writer who presses Escape and then types expects the letters to land
   * in the script, and without this they land nowhere.
   */
  const wasOpen = useRef(null);
  useEffect(() => {
    if (dialog) { wasOpen.current = active.element?.id || null; return; }
    if (!wasOpen.current) return;
    const id = wasOpen.current;
    wasOpen.current = null;
    // Back to the offset the caret was at, not the end of the line, which is
    // the same loss of place that undo used to have.
    const pos = caret.current?.id === id ? caret.current.pos ?? null : null;
    setJump({ id, pos, at: Date.now(), scroll: 'nearest' });
  }, [dialog]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`app${prefs.focusMode ? ' app--focus' : ''}`}>
      <TopBar
        doc={doc}
        stats={stats}
        activeType={active.element?.type}
        onSetType={setActiveType}
        undo={stepBack}
        redo={stepForward}
        canUndo={canUndo}
        canRedo={canRedo}
        prefs={prefs}
        setPrefs={setPrefs}
        onExport={exportAs}
        onPrint={() => showPrint()}
        onTitlePage={() => setDialog('title')}
        onFind={() => setDialog('find')}
        onWatermark={() => setDialog('watermark')}
        onNewScript={newDoc}
        onShortcuts={() => setDialog('shortcuts')}
        onChangePassword={() => setDialog('password')}
        menus={menus}
        savedAt={savedAt}
        session={session}
        onSignOut={onSignOut}
        onOpenAdmin={onOpenAdmin}
        onOpenProfile={onOpenProfile}
        unread={unread}
        notepadOpen={notepadOpen}
        onNotepad={toggleNotepad}
        subscription={FREE ? null : subscription}
        canInstall={canInstall && !isInstalled()}
        onInstall={install}
        trialMs={exempt ? null : trialMs}
      />

      <ProjectTabs
        tabs={tabs.map((id) => ({
          id,
          name: id === doc.id ? doc.titlePage?.title || doc.name : index.find((d) => d.id === id)?.name,
        }))}
        current={doc.id}
        onSelect={openDoc}
        onClose={closeTab}
        onAdd={() => setDialog('portfolio')}
      />

      {storageFull && (
        <div className="notice notice--error" role="alert">
          <span>{storageFull}</span>
          <button className="btn" onClick={() => setDialog('backups')}>Back up now</button>
        </div>
      )}

      {updateReady && prefs.notifyUpdates !== false && (
        <div className="notice notice--ok" role="status">
          <span>
            A newer version of Kirukals is ready. Reload to use it — your open script is already
            saved.
          </span>
          <button className="btn btn--primary" onClick={applyPendingUpdate}>Reload</button>
          <button
            className="notice__close"
            onClick={dismissUpdate}
            aria-label="Dismiss — the update stays available in Menu"
            title="Later. It stays in Menu."
          >
            ✕
          </button>
        </div>
      )}

      {notice && (
        <div className={`notice notice--${notice.kind}`} role="status">
          <span>{notice.text}</span>
          <button className="notice__close" onClick={() => setNotice(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {!session.guest && prefs.notifyChat !== false && (
        <ChatToasts session={session} onOpen={(threadId) => onOpenProfile('chat', threadId)} />
      )}

      <HelpDesk />

      <div className="workspace">
        <Dock
          active={panelOpen ? section : null}
          menuOpen={menuOpen}
          badges={{ comments: commentCount, account: unread }}
          onSelect={(id) => {
            setMenuOpen(false);
            // Clicking the section already showing puts the panel away; any
            // other icon switches to it and brings the panel back.
            if (id === section && panelOpen) {
              setPanelOpen(false);
              return;
            }
            setSection(id);
            setPanelOpen(true);
            // The two production sheets take the canvas; anything else hands
            // it back to the script.
            if (id === 'preproduction') setDocView(`pp:${ppSheet}`);
            else if (id === 'analysis') setDocView('analysis');
            else if (String(docView).startsWith('pp:') || docView === 'analysis') setDocView('screenplay');
          }}
          onMenu={() => setMenuOpen((m) => !m)}
          theme={prefs.theme}
          onToggleTheme={() => setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))}
        />

        <input
          ref={importInput}
          type="file"
          accept={IMPORT_ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) importFile(file);
            e.target.value = '';
          }}
        />

        {menuOpen && <MenuPanel items={menuItems} onClose={() => setMenuOpen(false)} />}

        {panelOpen && (
        <Sidebar
          doc={quietDoc}
          section={section}
          stats={stats}
          index={index}
          prefs={prefs}
          setPrefs={setPrefs}
          onJump={(id) => setJump({ id, pos: 0, at: Date.now() })}
          onMoveScene={moveScene}
          onNew={newDoc}
          onOpen={openDoc}
          onDelete={removeDoc}
          onImport={pickImport}
          docView={docView}
          ppSheet={ppSheet}
          onOpenSheet={(sheet) => { setPpSheet(sheet); setDocView(`pp:${sheet}`); }}
          owner={session.name}
          backup={backup}
          onCommand={(id) => {
            if (id === 'print') return showPrint();
            if (id === 'export') return setDialog('exportpick');
            if (id === 'analyse') return setDocView('analysis');
            return setDialog(id);
          }}
          onOpenDocument={setDocView}
          onAddDocument={() => setDialog('newdoc')}
          onDeleteDocument={deleteDocument}
          onUnpin={togglePin}
          onExhume={exhume}
          onBury={forget}
        />
        )}

        <main
          // Another script starts from a clean page, not the last one's.
          key={doc.id}
          ref={canvas}
          className={`canvas${
            docView === 'screenplay'
              ? ''
              : String(docView).startsWith('pp:') || docView === 'analysis'
                ? ' canvas--sheet'
                : ' canvas--pad'
          }`}
        >
          {docView === 'analysis' ? (
            <AnalysisReport
              doc={doc}
              stats={stats}
              onCommand={(id) => (id === 'print' ? showPrint() : setDialog(id))}
            />
          ) : String(docView).startsWith('pp:') ? (
            <Preproduction
              doc={doc}
              stats={stats}
              sheet={docView.slice(3)}
              locked={!production}
              onUnlock={() => setNotice({ kind: 'warn', text: 'Preproduction cannot be bought from inside the app.' })}
              board={doc.preproduction || emptyBoard()}
              onChange={(board) => update((d) => ({ ...d, preproduction: board }), { coalesceKey: 'preprod' })}
              onJump={(id) => { setDocView('screenplay'); setJump({ id, pos: 0, at: Date.now() }); }}
              onNotice={setNotice}
            />
          ) : docView !== 'screenplay' ? (
            <PadEditor
              key={docView}
              id={`${doc.id}:${docView}`}
              title={docView === 'pad' ? 'Private Pad' : openDocument?.name || 'Document'}
              note={
                docView === 'pad'
                  ? 'Only you see this. It is never printed, exported or counted in the page count.'
                  : 'A document beside the script — never printed or exported.'
              }
              value={docView === 'pad' ? doc.pad || '' : openDocument?.body || ''}
              onChange={(body) => setDocumentBody(docView, body)}
            />
          ) : (
          <Editor
            doc={doc}
            update={update}
            prefs={prefs}
            pages={stats.pages}
            pageLabels={stats.labels}
            vocab={vocab}
            jump={jump}
            author={session.name}
            commentTick={commentTick}
            dualTick={dualTick}
            onNotice={setNotice}
            watermark={doc.watermark}
            onActiveChange={onActiveChange}
            onMarkLine={markLine}
            onDropScene={dropScene}
          />
          )}
        </main>
      </div>

      {dialog === 'title' && (
        <TitlePageDialog
          titlePage={doc.titlePage || {}}
          onChange={(titlePage) =>
            update((d) => ({ ...d, titlePage, name: titlePage.title || d.name }), {
              coalesceKey: 'titlepage',
            })
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'watermark' && (
        <WatermarkDialog
          watermark={doc.watermark}
          onChange={(watermark) =>
            update((d) => ({ ...d, watermark }), { coalesceKey: 'watermark' })
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'find' && (
        <FindReplaceDialog
          elements={doc.elements}
          onJump={(id, pos) => setJump({ id, pos, at: Date.now() })}
          onReplaceAll={replaceAll}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {settingsPage && (
        <SettingsDialog
          prefs={prefs}
          setPrefs={setPrefs}
          page={settingsPage}
          onClose={() => setSettingsPage(null)}
        />
      )}
      {dialog === 'password' && (
        <PasswordDialog session={session} onClose={() => setDialog(null)} />
      )}

      {dialog === 'download' && (
        <DownloadDialog
          onClose={() => setDialog(null)}
          onBackup={() => setDialog('backups')}
        />
      )}
      {dialog === 'portfolio' && (
        <PortfolioDialog
          index={index}
          currentId={doc.id}
          onOpen={openDoc}
          onDelete={removeDoc}
          onNew={newDoc}
          onImportFile={importFile}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'backups' && (
        <BackupsDialog
          backup={backup}
          doc={doc}
          onBackupNow={backupNow}
          onDownload={(d) => download(`${slug(d.titlePage?.title || d.name)}.json`, JSON.stringify(d, null, 2), 'application/json')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'newdoc' && (
        <NewDocumentDialog onCreate={addDocument} onClose={() => setDialog(null)} />
      )}
      {dialog === 'print-preview' && (
        <PrintPreview doc={doc} prefs={prefs} onClose={() => setDialog(null)} />
      )}
      {dialog === 'exportpick' && (
        <ExportPickDialog doc={doc} onPick={exportAs} onClose={() => setDialog(null)} />
      )}
      {dialog === 'wordcount' && (
        <WordCountDialog doc={doc} stats={stats} onClose={() => setDialog(null)} />
      )}
      {dialog === 'rename' && (
        <RenameCharacterDialog
          doc={doc}
          onApply={(from, to, mentions) =>
            update((d) => ({
              ...d,
              elements: renameCharacter(d.elements, from, to, { includeMentions: mentions }).elements,
            }))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'formatting' && (
        <FormattingDialog
          doc={doc}
          onJump={(id) => setJump({ id, pos: 0, at: Date.now() })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'progressive' && (
        <ProgressiveDialog
          doc={doc}
          onJump={(id) => setJump({ id, pos: 0, at: Date.now() })}
          onFix={replacePhrase}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'shorten' && (
        <ShortenDialog
          doc={doc}
          stats={stats}
          onJump={(id) => setJump({ id, pos: 0, at: Date.now() })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'schedule' && (
        <ScheduleDialog
          schedule={prefs.schedule}
          stats={stats}
          onChange={(schedule) => setPrefs((p) => ({ ...p, schedule }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'readaloud' && <ReadAloudDialog doc={doc} onClose={() => setDialog(null)} />}
      {dialog === 'revisions' && (
        <RevisionsDialog
          doc={doc}
          onChange={setRevisions}
          onClear={clearRevisions}
          onLock={lockPaging}
          onClose={() => setDialog(null)}
        />
      )}
      {notepadOpen && (
        <Notepad
          // Another script's notes come with their own undo.
          key={`notes-${doc.id}`}
          name={doc.titlePage?.title || doc.name || 'Untitled'}
          scriptId={doc.id}
          notes={[{ id: 'pad', name: 'Private Pad', body: doc.pad || '' }, ...(doc.documents || [])]}
          onChange={setDocumentBody}
          onAdd={makeDocument}
          onRename={renameDocument}
          onDelete={deleteDocument}
          look={prefs.notepad}
          onLook={(patch) => setPrefs((p) => ({ ...p, notepad: { ...p.notepad, ...patch } }))}
          onClose={() => setNotepadOpen(false)}
          onNotice={setNotice}
        />
      )}
      {dialog === 'translate' && (
        <TranslateDialog
          doc={doc}
          active={active.element}
          onApply={(picked) =>
            update((d) => ({ ...d, elements: applyTranslations(d.elements, picked) }))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'alternates' && (
        <AlternatesDialog
          element={active.element}
          onPick={pickAlternate}
          onSave={addAlternate}
          onDelete={dropAlternate}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'tagger' && (
        <TaggerDialog
          element={active.element}
          onTag={addTag}
          onUntag={dropTag}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
