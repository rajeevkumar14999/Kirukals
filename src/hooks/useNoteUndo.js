import { useLayoutEffect, useRef } from 'react';

/*
  Undo for the notes, one history to each.

  A browser keeps a single undo list for a whole page. Left to that, Ctrl+Z in
  one note takes back whatever was typed last anywhere, which may be another
  note or the script. So each note remembers its own, for as long as the app is
  open, and it is the same one wherever that note is showing.
*/
const LIMIT = 100;
const PAUSE_MS = 800;
const histories = new Map();

export function useNoteUndo(id, value, onChange) {
  const area = useRef(null);
  const caret = useRef(0);
  const goTo = useRef(null);

  // After a change made by the app, the caret goes where the change was.
  useLayoutEffect(() => {
    if (goTo.current === null || !area.current) return;
    area.current.setSelectionRange(goTo.current, goTo.current);
    caret.current = goTo.current;
    goTo.current = null;
  });

  const history = () => {
    let h = histories.get(id);
    // Changed by something else since: those steps no longer lead anywhere.
    if (!h || h.text !== value) {
      h = { text: value, past: [], future: [], at: 0, typing: false };
      histories.set(id, h);
    }
    return h;
  };

  const change = (text, { place = null } = {}) => {
    const h = history();
    if (text === h.text) return;
    const now = Date.now();
    // Letters typed one after another are one step, up to the end of a word.
    const typing = text.length === h.text.length + 1;
    if (!(typing && h.typing && now - h.at < PAUSE_MS)) {
      h.past = [...h.past.slice(1 - LIMIT), { text: h.text, caret: caret.current }];
    }
    h.future = [];
    h.at = now;
    h.typing = typing && !/\s/.test(text[(area.current?.selectionEnd ?? 0) - 1] || '');
    h.text = text;
    goTo.current = place;
    onChange(text);
  };

  const step = (from, to) => {
    const h = history();
    const back = h[from].pop();
    if (!back) return;
    h[to].push({ text: h.text, caret: caret.current });
    h.text = back.text;
    h.typing = false;
    goTo.current = Math.min(back.caret, back.text.length);
    onChange(back.text);
  };

  return {
    area,
    change,
    /** Type something in over the selection. */
    insert: (text) => {
      const { selectionStart: from, selectionEnd: to } = area.current;
      area.current.focus();
      change(value.slice(0, from) + text + value.slice(to), { place: from + text.length });
    },
    noteCaret: (at) => { caret.current = at; },
    /** Ctrl+Z and its opposite. True if the key was one of them. */
    onUndoKey: (e) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== 'z' && k !== 'y')) return false;
      e.preventDefault();
      e.stopPropagation(); // the app's own undo is the script's
      if (k === 'y' || e.shiftKey) step('future', 'past');
      else step('past', 'future');
      return true;
    },
  };
}
