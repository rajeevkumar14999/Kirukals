import { useEffect, useRef, useState } from 'react';
import { useNoteUndo } from '../hooks/useNoteUndo';
import { download } from '../screenplay/formats';
import '../styles/notepad.css';

const SIZES = [12, 13, 14, 16, 18, 21, 24];
const EDGE = 8;
const SMALLEST = { w: 300, h: 220 };

/** Kept on the screen, whatever size the window has become since. */
function fit({ x, y, w, h }) {
  const width = Math.min(Math.max(w, SMALLEST.w), window.innerWidth - EDGE * 2);
  const height = Math.min(Math.max(h, SMALLEST.h), window.innerHeight - EDGE * 2);
  return {
    w: width,
    h: height,
    x: Math.min(Math.max(x, EDGE), window.innerWidth - width - EDGE),
    y: Math.min(Math.max(y, EDGE), window.innerHeight - height - EDGE),
  };
}

const firstPlace = () => ({ w: 420, h: 380, x: window.innerWidth - 450, y: 120 });

/** Notepad has saved in more than one encoding over the years. */
async function readText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(kind).decode(bytes).replace(/\r\n?/g, '\n');
}

/**
 * A notepad over the script, so notes can be made while looking at it.
 *
 * Its tabs are the script's Private Pad and every document added beside it: the
 * same ones the Project panel opens as pages, and like those they are never
 * printed or exported with the script. Each has its own undo.
 */
export default function Notepad({
  name, scriptId, notes, onChange, onAdd, onRename, onDelete, look, onLook, onClose, onNotice,
}) {
  const [picked, setPicked] = useState('pad');
  // The one showing, or the first if it has been deleted from somewhere else.
  const note = notes.find((n) => n.id === picked) || notes[0];
  const value = note.body;
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [full, setFull] = useState(false);
  const shell = useRef(null);
  const {
    area, change, insert, noteCaret, onUndoKey,
  } = useNoteUndo(`${scriptId}:${note.id}`, value, (body) => onChange(note.id, body));
  const [box, setBox] = useState(() => fit(look?.box || firstPlace()));
  const [caret, setCaret] = useState(0);
  const [find, setFind] = useState(null); // null when shut, else what is sought
  const [missing, setMissing] = useState(false);
  const seek = useRef(null);
  const picker = useRef(null);
  const drag = useRef(null);

  const size = look?.size || 14;
  const wrap = look?.wrap !== false;

  // Opened, or another note picked: carry on from the end of it.
  useEffect(() => {
    const ta = area.current;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.scrollTop = ta.scrollHeight;
    setCaret(ta.value.length);
    noteCaret(ta.value.length);
    setMissing(false);
    setDeleting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the note changes
  }, [note.id]);

  // Escape leaves full screen without asking us, so listen rather than assume.
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  const toggleFull = async () => {
    try {
      if (full) await document.exitFullscreen();
      else await shell.current.requestFullscreen();
    } catch {
      onNotice({ kind: 'warn', text: 'This window would not go full screen.' });
    }
    area.current?.focus();
  };

  /* ---------- the tabs ---------- */

  const add = (title, body) => setPicked(onAdd(title, body));
  const addBlank = () => {
    let n = notes.length + 1;
    while (notes.some((x) => x.name === `Note ${n}`)) n += 1;
    add(`Note ${n}`);
  };
  const remove = () => {
    const at = notes.indexOf(note);
    onDelete(note.id);
    setPicked(notes[at - 1].id);
    setDeleting(false);
  };
  const rename = (title) => {
    if (title.trim()) onRename(renaming, title.trim());
    setRenaming(null);
  };

  useEffect(() => {
    const again = () => setBox((b) => fit(b));
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);

  /* ---------- moving and sizing ---------- */

  const grab = (how) => (e) => {
    if (full || e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { how, x: e.clientX, y: e.clientY, box };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    setBox(fit(d.how === 'move'
      ? { ...d.box, x: d.box.x + dx, y: d.box.y + dy }
      // Sized from the corner, the top left stays where it is.
      : {
          ...d.box,
          w: Math.min(d.box.w + dx, window.innerWidth - d.box.x - EDGE),
          h: Math.min(d.box.h + dy, window.innerHeight - d.box.y - EDGE),
        }));
  };
  const drop = () => {
    if (!drag.current) return;
    drag.current = null;
    onLook({ box });
  };

  /* ---------- the words ---------- */

  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) {
      onNotice({ kind: 'warn', text: `${file.name} is too large for the notepad, which takes text files up to 1 MB.` });
      return;
    }
    const text = await readText(file);
    if (text.includes('\0')) {
      onNotice({ kind: 'warn', text: `${file.name} is not a text file.` });
      return;
    }
    add(file.name.replace(/\.[^.]+$/, ''), text);
  };

  const stampTime = () => insert(new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));

  const openFind = () => {
    const ta = area.current;
    const picked = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    setFind((f) => (picked && !picked.includes('\n') ? picked : f || ''));
    setMissing(false);
    requestAnimationFrame(() => seek.current?.select());
  };
  const closeFind = () => {
    setFind(null);
    area.current.focus();
  };
  const findNext = (back) => {
    const ta = area.current;
    // The two are matched letter for letter so offsets cannot slide.
    const text = value.toLowerCase();
    const want = find.toLowerCase();
    if (!want) return;
    let at = back
      ? (ta.selectionStart > 0 ? text.lastIndexOf(want, ta.selectionStart - 1) : -1)
      : text.indexOf(want, ta.selectionEnd);
    if (at < 0) at = back ? text.lastIndexOf(want) : text.indexOf(want); // round again
    setMissing(at < 0);
    if (at < 0) return;
    // Focusing is what makes a browser scroll the selection into view.
    ta.setSelectionRange(at, at + want.length);
    ta.blur();
    ta.focus();
    seek.current.focus();
    setCaret(at);
  };

  const onKeyDown = (e) => {
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const k = e.key.toLowerCase();
    // A field for a name or a search has its own undo; this one is the note's.
    if (e.target !== area.current && ctrl && (k === 'z' || k === 'y')) e.stopPropagation();
    else if (onUndoKey(e)) return;
    else if (ctrl && k === 'f') { e.preventDefault(); e.stopPropagation(); openFind(); }
    else if (e.key === 'F5' && !ctrl) { e.preventDefault(); stampTime(); }
    else if (e.key === 'F3' && find) { e.preventDefault(); findNext(e.shiftKey); }
    else if (e.key === 'Escape' && find !== null) { e.preventDefault(); e.stopPropagation(); closeFind(); }
  };

  const before = value.slice(0, caret);
  const line = before.split('\n').length;
  const column = caret - before.lastIndexOf('\n');
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const step = SIZES.findIndex((s) => s >= size);

  return (
    <section
      ref={shell}
      className={`notepad${full ? ' notepad--full' : ''}`}
      role="dialog"
      aria-label="Notepad"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      onKeyDown={onKeyDown}
    >
      <header className="notepad__bar" onPointerDown={grab('move')} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}
        onDoubleClick={(e) => { if (!e.target.closest('button')) toggleFull(); }}
      >
        <b>Notepad</b>
        <span>{name}</span>
        <button onClick={toggleFull} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen (Esc)' : 'Full screen'}>
          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
            <path d={full ? 'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6' : 'M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6'} fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        <button onClick={onClose} aria-label="Close the notepad" title="Close. Your notes are kept.">✕</button>
      </header>

      <div className="notepad__tabs" role="tablist" aria-label="Notes">
        {notes.map((n) => {
          const on = n.id === note.id;
          return (
            <span key={n.id} className={`notepad__tab${on ? ' is-on' : ''}`} ref={on ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}>
              {renaming === n.id ? (
                <input
                  autoFocus
                  defaultValue={n.name}
                  aria-label="Name of this note"
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => rename(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); rename(e.target.value); area.current.focus(); }
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(null); }
                  }}
                />
              ) : (
                <button
                  role="tab"
                  aria-selected={on}
                  title={n.id === 'pad' ? n.name : `${n.name} — double-click to rename`}
                  onClick={() => setPicked(n.id)}
                  onDoubleClick={() => n.id !== 'pad' && setRenaming(n.id)}
                >
                  {n.name}
                </button>
              )}
              {on && n.id !== 'pad' && renaming !== n.id && (
                <button aria-label={`Delete ${n.name}`} title="Delete this note" onClick={() => (value.trim() ? setDeleting(true) : remove())}>✕</button>
              )}
            </span>
          );
        })}
        <button onClick={addBlank} aria-label="New note" title="New note">+</button>
      </div>

      {deleting && (
        <div className="notepad__ask" role="alertdialog" aria-label="Delete this note?">
          <span>Delete “{note.name}”? This cannot be undone.</span>
          <button onClick={remove}>Delete</button>
          <button onClick={() => { setDeleting(false); area.current.focus(); }}>Keep</button>
        </div>
      )}

      <div className="notepad__tools">
        <button onClick={() => picker.current.click()} title="Open a text file as a new note">Open…</button>
        <button onClick={() => download(`${name} - ${note.name}.txt`.replace(/[\\/:*?"<>|]/g, ''), value)} disabled={!value} title="Save a copy as a text file">Save as…</button>
        <button onClick={openFind} title="Ctrl+F">Find</button>
        <button onClick={stampTime} title="F5">Time/Date</button>
        <button aria-pressed={wrap} onClick={() => onLook({ wrap: !wrap })}>Word wrap</button>
        <span className="notepad__size">
          <button onClick={() => onLook({ size: SIZES[step - 1] })} disabled={step <= 0} aria-label="Smaller text">A−</button>
          <button onClick={() => onLook({ size: SIZES[step + 1] })} disabled={step >= SIZES.length - 1} aria-label="Larger text">A+</button>
        </span>
        <input ref={picker} type="file" accept=".txt,.md,.text,text/plain" hidden onChange={openFile} />
      </div>

      {find !== null && (
        <form className="notepad__find" onSubmit={(e) => { e.preventDefault(); findNext(false); }}>
          <input
            ref={seek}
            value={find}
            placeholder="Find in these notes"
            aria-label="Find in these notes"
            onChange={(e) => { setFind(e.target.value); setMissing(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey); } }}
          />
          {missing && <span role="status">Not found</span>}
          <button type="button" onClick={() => findNext(true)} aria-label="Previous">↑</button>
          <button type="submit" aria-label="Next">↓</button>
          <button type="button" onClick={closeFind} aria-label="Close find">✕</button>
        </form>
      )}

      <textarea
        key={note.id}
        ref={area}
        className="notepad__text"
        style={{ fontSize: size }}
        wrap={wrap ? 'soft' : 'off'}
        value={value}
        placeholder="Write anything. It is kept with this script and never printed."
        aria-label="Notes"
        spellCheck
        onChange={(e) => { change(e.target.value); setCaret(e.target.selectionEnd); noteCaret(e.target.selectionEnd); }}
        onSelect={(e) => { setCaret(e.target.selectionEnd); noteCaret(e.target.selectionEnd); }}
      />

      <footer className="notepad__foot">
        <span>Ln {line}, Col {column}</span>
        <span>{words} {words === 1 ? 'word' : 'words'}</span>
        <span>Saved with the script</span>
        <i className="notepad__corner" aria-hidden="true" onPointerDown={grab('size')} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} />
      </footer>
    </section>
  );
}
