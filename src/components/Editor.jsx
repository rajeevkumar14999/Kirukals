import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ElementRow from './ElementRow';
import { revisionBy } from '../screenplay/revisions';
import CommentThread from './CommentThread';
import {
  TYPES,
  TYPE_ORDER,
  autoDetectType,
  cycleType,
  makeElement,
  nextTypeAfterEnter,
} from '../screenplay/elements';
import { isHighlighted, remap, setHighlight, toggleStyle } from '../screenplay/markup';
import HighlightMenu from './HighlightMenu';
import { canPair, groupDual } from '../screenplay/dual';
import { suggestFor } from '../screenplay/suggest';
import {
  insertParts,
  moveRange,
  toWords,
  wordBoundary,
  isMulti as selMulti,
  ordered,
  partsFromText,
  rangeIn,
  recall,
  remember,
  removeRange,
  sliceOf,
  toText,
} from '../screenplay/selection';
import { caretColumn, isOnFirstRow, isOnLastRow, offsetAtPoint } from '../hooks/caret';

export default function Editor({
  doc, update, prefs, pages, pageLabels, vocab, jump, author, commentTick, dualTick, watermark,
  onNotice, onActiveChange, onMarkLine, onDropScene,
}) {
  const [active, setActive] = useState(0);
  const [sugIndex, setSugIndex] = useState(0);
  const [sugOpen, setSugOpen] = useState(true);
  const [sugBox, setSugBox] = useState(null);
  const [thread, setThread] = useState(null); // element id whose notes are open
  const [threadBox, setThreadBox] = useState(null);
  /*
    A selection that can cross lines.

    Two points, each a line id and an offset. Null means there is only a
    caret, which is the ordinary case and costs nothing to render.
  */
  const [sel, setSel] = useState(null);
  // Where a dragged passage would land, kept in state only so the page can
  // show it; the passage itself rides in a ref, which does not re-render.
  const [dropAt, setDropAt] = useState(null);
  const dragging = useRef(null);
  const grab = useRef(null);
  const refs = useRef(new Map());
  const pending = useRef(null);
  const pageRef = useRef(null);

  const elements = doc.elements;
  const activeEl = elements[active];

  // Pagination hands back element ids grouped per page; fall back to a single
  // sheet so the editor still renders if it has not run yet.
  const sheets = useMemo(
    () => (pages?.length ? pages : [elements.map((el) => el.id)]),
    [pages, elements],
  );
  const indexOf = useMemo(
    () => new Map(elements.map((el, i) => [el.id, i])),
    [elements],
  );

  const pageOf = useMemo(() => {
    const m = new Map();
    sheets.forEach((ids, i) => ids.forEach((id) => m.set(id, i)));
    return m;
  }, [sheets]);

  /**
   * Only the pages near the window are built.
   *
   * A screenplay is a stack of pages and a writer looks at one of them. Laying
   * out all ninety on every keystroke is work nobody sees: the sheets keep
   * their full height whether or not they have anything in them, so the scroll
   * bar, the page numbers and the geometry are unchanged — what goes is the
   * cost of the lines nobody is reading.
   */
  const [visible, setVisible] = useState(() => new Set([0, 1]));
  const sections = useRef(new Map());

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          const next = new Set(prev);
          let changed = false;
          for (const entry of entries) {
            const i = Number(entry.target.dataset.page);
            if (entry.isIntersecting) {
              if (!next.has(i)) { next.add(i); changed = true; }
            } else if (next.delete(i)) {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      // A screen's worth either side, so scrolling never arrives at a blank page.
      { rootMargin: '1400px 0px' },
    );
    sections.current.forEach((node) => node && io.observe(node));
    return () => io.disconnect();
  }, [sheets.length]);

  const activePage = pageOf.get(activeEl?.id) ?? 0;

  const registerSection = useCallback((i, node) => {
    if (node) sections.current.set(i, node);
    else sections.current.delete(i);
  }, []);

  const registerRef = useCallback((id, node) => {
    if (node) refs.current.set(id, node);
    else refs.current.delete(id);
  }, []);

  const focusAt = (id, pos = 'end', block = 'nearest') => {
    pending.current = { id, pos, block };
  };

  // Apply queued focus after the DOM catches up with the new element list.
  useLayoutEffect(() => {
    const req = pending.current;
    if (!req) return;
    pending.current = null;
    const node = refs.current.get(req.id);
    if (!node) return;
    node.focus({ preventScroll: true });
    const len = node.value.length;
    const pos = req.pos === 'end' ? len : req.pos === 'start' ? 0 : Math.min(req.pos, len);
    node.setSelectionRange(pos, pos);
    if (req.block !== 'none') node.scrollIntoView({ block: req.block || 'nearest' });
  });

  // Jump requests from the scene navigator / search results.
  useEffect(() => {
    if (!jump) return;
    const i = elements.findIndex((e) => e.id === jump.id);
    if (i === -1) return;
    setActive(i);

    /*
      How far the page should move to show it.

      A jump from the scene list is a journey: centre it, and glide, so the
      writer can see they have gone somewhere. Undo is not a journey — the
      line is usually the one already in front of them, and scrolling it to
      the middle of the screen on every Ctrl+Z makes the page lurch under
      somebody who was only fixing a word.

      'none' is for coming back to a script in another tab: the page has
      already been put where it was, which need not be where the caret is.
    */
    const block = jump.scroll || 'center';
    const smooth = block === 'center';

    const node = refs.current.get(jump.id);
    if (node) {
      node.focus({ preventScroll: true });
      // No offset means "put it back where it was", not "put it at the start".
      const where = jump.pos ?? node.value.length;
      node.setSelectionRange(where, where);
      if (block !== 'none') node.scrollIntoView(smooth ? { block, behavior: 'smooth' } : { block });
      return;
    }
    // That page is not built yet. Marking it active builds it on the next
    // render, and the queued focus lands the moment it exists.
    focusAt(jump.id, jump.pos ?? 'end', block);
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Tell whoever is listening which line the caret is on, and where in it.
   *
   * The offset matters as much as the line. Undo that returns to the right
   * line but the start of it still loses the writer's place in a sentence,
   * which is the thing worth fixing.
   */
  const reportCaret = useCallback(() => {
    const node = activeEl && refs.current.get(activeEl.id);
    onActiveChange?.(activeEl, active, node ? node.selectionStart : null);
  }, [activeEl, active, onActiveChange]);

  useEffect(() => { reportCaret(); }, [reportCaret]);

  /* ---------------- document mutations ---------------- */

  const setElements = (producer, opts) =>
    update((d) => ({ ...d, elements: typeof producer === 'function' ? producer(d.elements) : producer }), opts);

  const replaceAt = (i, patch, opts) =>
    setElements((els) => els.map((el, idx) => (idx === i ? { ...el, ...patch } : el)), opts);

  const handleChange = (i, raw) => {
    const el = elements[i];
    const text = TYPES[el.type].uppercase ? raw.toUpperCase() : raw;
    const type = autoDetectType(el.type, text);
    setSugOpen(true);
    setSugIndex(0);
    // Styles are ranges into the text, so every edit has to move them.
    const styles = remap(el.styles, el.text, text);

    /*
      Where one undo step should end.

      Finishing a word ends it, so Ctrl+Z takes back a word rather than a
      paragraph. So does deleting: somebody who types a sentence and then
      backspaces over it has done two things, and one undo should not put
      both back at once.
    */
    const grew = text.length > el.text.length;
    const justTyped = grew ? text.slice(-1) : "";
    const endsRun = !grew || /[\s.,;:!?'"()—–-]/.test(justTyped);

    replaceAt(i, { text, type, styles }, { coalesceKey: `text:${el.id}`, endsRun });
  };

  const setType = (i, type) => {
    const el = elements[i];
    const text = TYPES[type].uppercase ? el.text.toUpperCase() : el.text;
    replaceAt(i, { type, text });
    focusAt(el.id, 'end');
  };

  /** Style ranges clipped to [from, to) and shifted — used by split and merge. */
  const sliceStyles = (styles = [], from, to, shift) =>
    styles
      .map((s) => ({
        ...s,
        from: Math.max(s.from, from) + shift,
        to: Math.min(s.to, to) + shift,
      }))
      .filter((s) => s.to > s.from);

  const splitAt = (i, caret) => {
    const el = elements[i];
    const before = el.text.slice(0, caret);
    const after = el.text.slice(caret);
    // At the end of a line, Enter advances the type (Character -> Dialogue).
    // Splitting mid-line keeps the remainder in the same element type.
    const created = makeElement(after ? el.type : nextTypeAfterEnter(el.type), after);
    // Split the style ranges at the caret: the head keeps what is left of it,
    // the tail keeps the rest, rebased to its own start.
    created.styles = sliceStyles(el.styles, caret, el.text.length, -caret);

    setElements((els) => [
      ...els.slice(0, i),
      { ...el, text: before, styles: sliceStyles(el.styles, 0, caret, 0) },
      created,
      ...els.slice(i + 1),
    ]);
    setActive(i + 1);
    focusAt(created.id, 'start');
  };

  const insertBelow = (i, type) => {
    const created = makeElement(type, '');
    setElements((els) => [...els.slice(0, i + 1), created, ...els.slice(i + 1)]);
    setActive(i + 1);
    focusAt(created.id, 'start');
  };

  const mergeIntoPrev = (i) => {
    if (i === 0) return;
    const prev = elements[i - 1];
    const cur = elements[i];
    const caret = prev.text.length;
    const text = TYPES[prev.type].uppercase ? (prev.text + cur.text).toUpperCase() : prev.text + cur.text;
    // Joining two lines joins their styling: the second one's ranges shift
    // along by the length of the first.
    const styles = [
      ...sliceStyles(prev.styles, 0, prev.text.length, 0),
      ...sliceStyles(cur.styles, 0, cur.text.length, caret),
    ];
    setElements((els) => [
      ...els.slice(0, i - 1),
      { ...prev, text, styles },
      ...els.slice(i + 1),
    ]);
    setActive(i - 1);
    focusAt(prev.id, caret);
  };

  const removeAt = (i) => {
    if (elements.length === 1) return;
    const target = elements[Math.max(0, i - 1)];
    const gone = elements[i];
    // A deleted line goes to the graveyard rather than nowhere — writers cut
    // things they turn out to want back. Empty lines are not worth keeping,
    // and neither is anything if the graveyard has been turned off.
    update((d) => ({
      ...d,
      elements: d.elements.filter((_, idx) => idx !== i),
      graveyard: gone.text.trim() && prefs.graveyard !== false
        ? [
            { ...gone, buriedId: `g_${Date.now().toString(36)}`, at: Date.now() },
            ...(d.graveyard || []),
          ].slice(0, 60)
        : d.graveyard || [],
    }));
    setActive(Math.max(0, i - 1));
    focusAt(target.id, 'end');
  };

  const moveBy = (i, delta) => {
    const j = i + delta;
    if (j < 0 || j >= elements.length) return;
    setElements((els) => {
      const copy = [...els];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    setActive(j);
    focusAt(elements[i].id, 'end');
  };

  /**
   * Make a cue simultaneous with the speech above it, or separate again. Only
   * a character cue with another speech before it can pair, so the shortcut
   * says so rather than doing nothing quietly.
   */
  const toggleDual = (i) => {
    const el = elements[i];
    if (!el || el.type !== 'character') return;
    if (!el.dual && !canPair(elements, i)) {
      onNotice?.({
        kind: 'warn',
        text: 'Dual dialogue needs a speech above it — put the cue directly after another character’s lines.',
      });
      return;
    }
    replaceAt(i, { dual: !el.dual });
  };

  /* ---------------- selection across lines ---------------- */

  /*
    While a selection crosses lines, the editor owns it completely: the
    browser's own highlight is cleared and every line in the range paints its
    own. Mixing the two looked like two different selections, because it was.
  */
  const multi = useMemo(() => selMulti(elements, sel), [elements, sel]);

  const node = (id) => refs.current.get(id);

  /**
   * The other end of whatever the browser has selected.
   *
   * Extending a selection out of a field has to keep the end the writer
   * started from, and that is whichever end the browser is not moving.
   */
  const anchorOf = (ta, id) => ({
    id,
    pos: ta.selectionDirection === 'backward' ? ta.selectionEnd : ta.selectionStart,
  });

  /** Put the caret in a line at an offset, without disturbing the page. */
  const place = (id, pos) => {
    const target = node(id);
    if (!target) return;
    target.focus({ preventScroll: true });
    target.setSelectionRange(pos, pos);
    target.scrollIntoView({ block: 'nearest' });
  };

  /**
   * Move the far end of the selection, and keep the screen honest.
   *
   * When the two ends fall back into one line the editor hands the selection
   * back to the browser, which draws it better than we can and knows what
   * double-click and word-wise movement mean inside a field.
   */
  const extendTo = (anchor, head) => {
    if (anchor.id === head.id) {
      setSel(null);
      const target = node(head.id);
      if (target) {
        target.focus({ preventScroll: true });
        target.setSelectionRange(
          Math.min(anchor.pos, head.pos),
          Math.max(anchor.pos, head.pos),
          anchor.pos <= head.pos ? 'forward' : 'backward',
        );
      }
      return;
    }
    setSel({ anchor, head });
    place(head.id, head.pos);
  };

  /** Select everything, the way Ctrl+A does in every other editor. */
  const selectAll = () => {
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (!first) return;
    if (first.id === last.id) {
      const target = node(first.id);
      target?.focus({ preventScroll: true });
      target?.setSelectionRange(0, last.text.length);
      return;
    }
    setSel({ anchor: { id: first.id, pos: 0 }, head: { id: last.id, pos: last.text.length } });
    place(last.id, last.text.length);
  };

  /** Take the selection out of the script and leave the caret where it was. */
  const deleteSelection = () => {
    const at = ordered(elements, sel);
    const done = removeRange(elements, sel);
    if (!done || !at) return false;
    setElements(done.elements);
    setSel(null);
    setActive(Math.max(0, at.a.i));
    focusAt(done.caret.id, done.caret.pos);
    return true;
  };

  /** Put elements in at the caret, replacing whatever is selected first. */
  const pasteParts = (parts) => {
    const base = multi ? removeRange(elements, sel) : null;
    const list = base ? base.elements : elements;
    const caret = base
      ? base.caret
      : (() => {
          const ta = node(activeEl?.id);
          return activeEl ? { id: activeEl.id, pos: ta ? ta.selectionStart : activeEl.text.length } : null;
        })();
    if (!caret) return;
    // A selection replaced by a paste is one undo step, not two.
    const done = insertParts(list, caret, parts);
    if (!done) return;
    setElements(done.elements);
    setSel(null);
    focusAt(done.caret.id, done.caret.pos);
  };

  /**
   * Copying out, and copying back in.
   *
   * Two copies go on the clipboard: the text, indented the way the page is,
   * for everywhere else; and the elements themselves, kept in this app, so
   * that pasting back puts speeches back as speeches. Anything arriving from
   * another program is treated as the plain text it is.
   */
  useEffect(() => {
    if (!multi) return undefined;

    const onCopy = (e) => {
      const parts = sliceOf(elements, sel);
      if (!parts.length) return;
      const text = toText(parts);
      e.clipboardData.setData('text/plain', text);
      remember(text, parts);
      e.preventDefault();
    };

    const onCut = (e) => {
      onCopy(e);
      deleteSelection();
    };

    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
    };
  }); // rebound each render: these close over the document as it is now

  useEffect(() => {
    const onPaste = (e) => {
      // Only when the writing has focus — a paste into a dialog is not ours.
      if (!refs.current.has(activeEl?.id) || document.activeElement !== node(activeEl?.id)) return;
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;
      const parts = recall(text) || partsFromText(text, activeEl?.type || 'action');
      // One line of ordinary text is what a textarea already does well.
      if (parts.length === 1 && !multi && !recall(text)) return;
      e.preventDefault();
      pasteParts(parts);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  /* ------------- selecting with the mouse ------------- */

  /** The line and offset under a point on the screen. */
  const pointAt = (x, y) => {
    const row = document.elementFromPoint(x, y)?.closest?.('.row');
    const ta = row?.querySelector('.row__input');
    if (!ta) return null;
    let id = null;
    refs.current.forEach((n, key) => { if (n === ta) id = key; });
    if (!id) return null;
    const len = elements[indexOf.get(id)]?.text.length ?? 0;
    // Measured against the mirror, not the field: see offsetAtPoint. Below
    // the last line of a short row there is no character to find, and the
    // end of the line is the right answer.
    const pos = offsetAtPoint(row.querySelector('.row__mirror'), x, y);
    return { id, pos: pos === null ? len : Math.min(pos, len) };
  };

  /** Is a point inside what is currently selected? */
  const insideSelection = (at) => {
    if (!multi || !at) return false;
    const r = ordered(elements, sel);
    const i = indexOf.get(at.id);
    if (!r || i === undefined || i < r.a.i || i > r.b.i) return false;
    if (i > r.a.i && i < r.b.i) return true;
    if (i === r.a.i && at.pos < r.a.pos) return false;
    if (i === r.b.i && at.pos > r.b.pos) return false;
    return true;
  };

  const onPageMouseDown = (e) => {
    setSugOpen(true);
    const start = pointAt(e.clientX, e.clientY);
    if (!start) return;

    // Only the first button selects and drags. A right click on what is
    // selected has to leave it alone, because the menu is about it.
    if (e.button !== 0) {
      if (insideSelection(start)) e.preventDefault();
      else if (e.button === 2) setSel(null);
      return;
    }

    if (e.shiftKey) {
      // Shift+click extends from where the caret already is, as it does
      // everywhere else.
      e.preventDefault();
      // Where the caret actually is, which is the field with focus — not the
      // line React last heard about, since a click and the state that follows
      // it do not land in the same instant.
      let from = null;
      refs.current.forEach((n, key) => {
        if (n === document.activeElement) from = anchorOf(n, key);
      });
      const anchor = sel?.anchor || from;
      if (anchor) extendTo(anchor, start);
      return;
    }

    /*
      Pressing on the selection itself picks it up rather than throwing it
      away. Nothing happens until the pointer actually moves, so a plain
      click inside a selection still just puts the caret there — which is
      what it does everywhere else, and what makes the gesture safe.
    */
    if (insideSelection(start)) {
      e.preventDefault();
      grab.current = { sel, from: start, moved: false };
      return;
    }

    // Two clicks mean words, three mean the whole line — the counts the
    // browser is already keeping for us.
    const words = e.detail === 2;
    if (e.detail >= 3) {
      e.preventDefault();
      const el = elements[indexOf.get(start.id)];
      extendTo({ id: start.id, pos: 0 }, { id: start.id, pos: el.text.length });
      return;
    }

    dragging.current = { ...start, words };
    setSel(null);
  };

  const onPageMouseMove = (e) => {
    if (e.buttons !== 1) return;

    // Carrying a passage: the caret follows the pointer and shows where it
    // would land.
    if (grab.current) {
      const here = pointAt(e.clientX, e.clientY);
      if (!here) return;
      grab.current.moved = true;
      setDropAt(here);
      place(here.id, here.pos);
      return;
    }

    if (!dragging.current) return;
    const here = pointAt(e.clientX, e.clientY);
    if (!here) return;
    if (here.id === dragging.current.id && !dragging.current.words) return;
    const next = { anchor: { id: dragging.current.id, pos: dragging.current.pos }, head: here };
    const grown = dragging.current.words ? toWords(elements, next) : next;
    extendTo(grown.anchor, grown.head);
  };

  /** Let go: either the passage lands somewhere new, or nothing happened. */
  const endDrag = (e) => {
    const carried = grab.current;
    grab.current = null;
    dragging.current = null;
    setDropAt(null);
    if (!carried) return;

    const target = pointAt(e.clientX, e.clientY);
    if (!carried.moved || !target) {
      // A press and release with no travel is a click: put the caret down.
      if (target) {
        setSel(null);
        place(target.id, target.pos);
      }
      return;
    }
    // Holding Ctrl while dropping leaves the original behind, as it does in
    // a file manager and in every editor that allows this at all.
    const done = moveRange(elements, carried.sel, target, { copy: e.ctrlKey || e.metaKey });
    if (!done) return;
    setElements(done.elements);
    setSel(null);
    focusAt(done.caret.id, done.caret.pos);
  };

  /* ------------- the right-click menu ------------- */

  // Open over { x, y }, about these ranges: [{ id, from, to }].
  const [marking, setMarking] = useState(null);
  const closeMarking = useCallback(() => setMarking(null), []);

  /**
   * A right click is about what is selected. With nothing selected there is
   * nothing to highlight, so it is left alone.
   */
  const onPageContextMenu = (e) => {
    const ta = e.target.closest?.('.row__input');
    if (!ta) return;
    const id = [...refs.current].find(([, n]) => n === ta)?.[0];
    const el = elements[indexOf.get(id)];
    if (!el) return;

    const across = multi && insideSelection(pointAt(e.clientX, e.clientY));
    const { selectionStart: from, selectionEnd: to } = ta;
    let ranges;
    if (across) {
      ranges = elements.flatMap((x, i) => {
        const r = rangeIn(elements, sel, i);
        return r && r[1] > r[0] ? [{ id: x.id, from: r[0], to: r[1] }] : [];
      });
    } else if (to > from) ranges = [{ id, from, to }];
    if (!ranges?.length) return;
    e.preventDefault();
    setMarking({ x: e.clientX, y: e.clientY, ranges });
  };

  const highlight = (kind) => {
    const by = new Map(marking.ranges.map((r) => [r.id, r]));
    setElements((els) => els.map((el) => {
      const r = by.get(el.id);
      return r ? { ...el, styles: setHighlight(el.styles, r.from, r.to, kind) } : el;
    }));
    // Let go of the selection, whose own colour would be covering the new one.
    const last = marking.ranges[marking.ranges.length - 1];
    setSel(null);
    focusAt(last.id, last.to);
    setMarking(null);
  };

  /* ------------- dragging a scene ------------- */

  /*
    A scene is moved by its grip, not by its words, and it is moved whole:
    the heading and everything under it until the next heading. While the
    drag is on, the heading it would land above is marked, because dropping
    a scene is otherwise a guess.
  */
  const [sceneDrag, setSceneDrag] = useState(null);

  const headingAt = (x, y) => {
    const row = document.elementFromPoint(x, y)?.closest?.('.row');
    if (!row) return undefined;
    let id = null;
    refs.current.forEach((n, key) => { if (row.contains(n)) id = key; });
    if (!id) return undefined;
    // Which scene the pointer is over: the heading at or above this line.
    const i = indexOf.get(id);
    for (let j = i; j >= 0; j--) if (elements[j].type === 'scene_heading') return elements[j].id;
    return null;
  };

  const startSceneDrag = useCallback((e, id) => {
    e.preventDefault();
    e.stopPropagation();
    setSel(null);
    setSceneDrag({ id, over: id });
  }, []);

  useEffect(() => {
    if (!sceneDrag) return undefined;

    const onMove = (e) => {
      const over = headingAt(e.clientX, e.clientY);
      if (over !== undefined) setSceneDrag((d) => (d && d.over !== over ? { ...d, over } : d));
    };
    const onUp = (e) => {
      const over = headingAt(e.clientX, e.clientY);
      setSceneDrag(null);
      if (over === undefined || over === sceneDrag.id) return;
      /*
        Dropped on a heading, the scene goes above it. Dropped below the last
        heading there is nothing to go above, so it goes to the end — which
        is the only way to move a scene to the bottom of the script.
      */
      onDropScene?.(sceneDrag.id, over);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  });

  /* ---------------- comments ---------------- */

  const commentsOn = (id) => elements.find((el) => el.id === id)?.comments || [];

  const addComment = (id, body) =>
    setElements((els) =>
      els.map((el) =>
        el.id === id
          ? {
              ...el,
              comments: [
                ...(el.comments || []),
                { id: `c_${Date.now().toString(36)}`, author, body, at: Date.now() },
              ],
            }
          : el,
      ),
    );

  const deleteComment = (id, commentId) =>
    setElements((els) =>
      els.map((el) =>
        el.id === id ? { ...el, comments: (el.comments || []).filter((c) => c.id !== commentId) } : el,
      ),
    );

  // The toolbar's Comment button, which only knows that it was pressed.
  useEffect(() => {
    if (commentTick) setThread(activeEl?.id ?? null);
  }, [commentTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // The menu's dual-dialogue command, likewise.
  useEffect(() => {
    if (dualTick) toggleDual(active);
  }, [dualTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Park the thread beside the line it belongs to, like a margin note.
  useLayoutEffect(() => {
    if (!thread) return setThreadBox(null);
    const place = () => {
      const node = refs.current.get(thread);
      const page = pageRef.current;
      if (!node || !page) return setThreadBox(null);
      const a = node.getBoundingClientRect();
      const b = page.getBoundingClientRect();
      const z = prefs.zoom || 1;
      // Notes belong on the left, beside the line. Park the panel on the desk
      // next to the page when there is room for it there, and only tuck it
      // into the page's left margin when the window is too narrow for that.
      const canvas = page.closest('.canvas');
      const desk = canvas ? (b.left - canvas.getBoundingClientRect().left) / z : 0;
      const width = 264;
      const beside = desk > width + 12;
      setThreadBox({
        // Tucked in, it goes under the line: the words have to stay in sight
        // while somebody is suggesting better ones.
        top: beside ? (a.top - b.top) / z - 8 : (a.bottom - b.top) / z + 8,
        left: beside ? -(width + 12) : 6,
      });
    };
    place();
    // Narrowing the window — or opening the sidebar — can take the desk away,
    // so where the panel sits has to be decided again, not once.
    const canvas = pageRef.current?.closest('.canvas');
    const ro = canvas ? new ResizeObserver(place) : null;
    if (ro && canvas) ro.observe(canvas);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [thread, prefs.zoom, elements]);

  /* ---------------- autocomplete ---------------- */

  const suggestions = useMemo(() => {
    if (!activeEl || !sugOpen || prefs.autocomplete === false) return [];
    return suggestFor(activeEl, vocab);
  }, [activeEl, sugOpen, vocab, prefs.autocomplete]);

  // Park the dropdown just under the active element.
  useLayoutEffect(() => {
    if (!suggestions.length || !activeEl) return setSugBox(null);
    const node = refs.current.get(activeEl.id);
    const page = pageRef.current;
    if (!node || !page) return setSugBox(null);
    const a = node.getBoundingClientRect();
    const b = page.getBoundingClientRect();
    // Rects come back in zoomed pixels; the dropdown is positioned inside the
    // zoomed box, so divide the offsets back out.
    const z = prefs.zoom || 1;
    setSugBox({ top: (a.bottom - b.top) / z + 4, left: (a.left - b.left) / z });
  }, [suggestions, activeEl, prefs.zoom]);

  const applySuggestion = (i, item) => {
    const el = elements[i];
    replaceAt(i, { text: item.value, type: autoDetectType(el.type, item.value) });
    setSugOpen(false);
    focusAt(el.id, 'end');
  };

  /* ---------------- keyboard ---------------- */

  const handleKeyDown = (e, i) => {
    const ta = e.target;
    const el = elements[i];
    const atStart = ta.selectionStart === 0 && ta.selectionEnd === 0;
    const atEnd = ta.selectionStart === ta.value.length && ta.selectionEnd === ta.value.length;
    const hasSuggestions = suggestions.length > 0;
    const mod = e.ctrlKey || e.metaKey;

    /* ---- selecting across lines ---- */

    // Ctrl+A takes the whole script, not the line the caret happens to be in.
    if (mod && !e.altKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')) {
      e.preventDefault();
      selectAll();
      return;
    }

    // Copy and cut are handled on the document while a selection is live;
    // letting them through here would copy this field alone.
    if (multi && mod && /^[cx]$/i.test(e.key)) return;

    if (e.key === 'Escape' && multi) {
      e.preventDefault();
      setSel(null);
      place(el.id, ta.selectionStart);
      return;
    }

    if (e.shiftKey && !e.altKey && !mod) {
      const anchor = sel?.anchor || anchorOf(ta, el.id);
      const col = caretColumn(ta);

      // Up and down leave the line only at its real top and bottom edge, so
      // that extending through a wrapped paragraph still works row by row —
      // inside a field the browser does it, and does it better.
      if (e.key === 'ArrowUp' && i > 0 && (multi || isOnFirstRow(ta))) {
        e.preventDefault();
        const prev = elements[i - 1];
        extendTo(anchor, { id: prev.id, pos: Math.min(col, prev.text.length) });
        return;
      }
      if (e.key === 'ArrowDown' && i < elements.length - 1 && (multi || isOnLastRow(ta))) {
        e.preventDefault();
        const next = elements[i + 1];
        extendTo(anchor, { id: next.id, pos: Math.min(col, next.text.length) });
        return;
      }
      // Left and right step over the join between two lines.
      if (e.key === 'ArrowLeft' && i > 0 && (multi ? sel.head.pos === 0 : atStart)) {
        e.preventDefault();
        const prev = elements[i - 1];
        extendTo(anchor, { id: prev.id, pos: prev.text.length });
        return;
      }
      if (
        e.key === 'ArrowRight' &&
        i < elements.length - 1 &&
        (multi ? sel.head.pos === el.text.length : atEnd)
      ) {
        e.preventDefault();
        extendTo(anchor, { id: elements[i + 1].id, pos: 0 });
        return;
      }
      if (multi && (e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        extendTo(anchor, { id: el.id, pos: e.key === 'Home' ? 0 : el.text.length });
        return;
      }
    }

    /*
      Ctrl+Shift+← / → — by whole words, over the join between lines.

      Inside a line the browser's own word stepping is better than ours and
      is left to it; this only takes over at the edges, where the browser
      stops dead and every other editor keeps going.
    */
    if (mod && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const back = e.key === 'ArrowLeft';
      const anchor = sel?.anchor || anchorOf(ta, el.id);
      const head = multi ? sel.head : { id: el.id, pos: ta.selectionStart === anchor.pos ? ta.selectionEnd : ta.selectionStart };
      const hereIdx = indexOf.get(head.id);
      const here = elements[hereIdx];
      const next = wordBoundary(here.text, head.pos, back ? -1 : 1);

      if (next !== null) {
        if (!multi) return; // one line, and the browser already does this
        e.preventDefault();
        extendTo(anchor, { id: head.id, pos: next });
        return;
      }
      // At the edge of the line: step into the one next door and take its
      // first word from the far side.
      const over = elements[hereIdx + (back ? -1 : 1)];
      if (!over) return;
      e.preventDefault();
      const landing = back
        ? wordBoundary(over.text, over.text.length, -1) ?? 0
        : wordBoundary(over.text, 0, 1) ?? over.text.length;
      extendTo(anchor, { id: over.id, pos: landing });
      return;
    }

    // Ctrl+Shift+Home / End — from here to the top or the bottom of the script.
    if (mod && e.shiftKey && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      const anchor = sel?.anchor || anchorOf(ta, el.id);
      const edge = e.key === 'Home' ? elements[0] : elements[elements.length - 1];
      extendTo(anchor, { id: edge.id, pos: e.key === 'Home' ? 0 : edge.text.length });
      return;
    }

    /*
      Everything a selection swallows.

      With several lines selected, Backspace removes them, a letter replaces
      them, and Enter leaves a break where they were — which is what every
      editor does and what makes a selection worth having.
    */
    if (multi) {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const done = removeRange(elements, sel);
        if (done) {
          const at = done.elements.findIndex((x) => x.id === done.caret.id);
          const created = makeElement(nextTypeAfterEnter(done.elements[at].type), '');
          setElements([...done.elements.slice(0, at + 1), created, ...done.elements.slice(at + 1)]);
          setSel(null);
          setActive(at + 1);
          focusAt(created.id, 'start');
        }
        return;
      }
      // A printable character: out with the selection, in with the letter.
      if (e.key.length === 1 && !mod) {
        e.preventDefault();
        const done = removeRange(elements, sel);
        if (done) {
          const typed = insertParts(done.elements, done.caret, [
            { type: done.elements.find((x) => x.id === done.caret.id).type, text: e.key, styles: [] },
          ]);
          if (typed) {
            setElements(typed.elements);
            setSel(null);
            focusAt(typed.caret.id, typed.caret.pos);
          }
        }
        return;
      }
      // Any other movement key puts the selection down first.
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
        setSel(null);
      }
    }

    // Ctrl+Alt+D — this character speaks over the one before them.
    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.code === 'KeyD' || e.key.toLowerCase() === 'd')) {
      e.preventDefault();
      toggleDual(i);
      return;
    }

    // Ctrl+Shift+K — take this line out. It goes to the graveyard, so the
    // only way to lose writing outright is to empty it first.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      removeAt(i);
      return;
    }

    // Ctrl+Alt+M — a comment on this line, the shortcut Word has used forever.
    // e.key can be anything on a layout where Ctrl+Alt is AltGr, so trust the
    // physical key when the browser reports one.
    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.code === 'KeyM' || e.key.toLowerCase() === 'm')) {
      e.preventDefault();
      setThread(el.id);
      return;
    }

    // Inline emphasis over the selection, the way every editor does it.
    const EMPHASIS = { b: 'bold', i: 'italic', u: 'underline' };
    if ((e.ctrlKey || e.metaKey) && !e.altKey && EMPHASIS[e.key.toLowerCase()]) {
      e.preventDefault();
      const { selectionStart: from, selectionEnd: to } = ta;
      replaceAt(i, {
        styles: toggleStyle(el.styles, from, to, EMPHASIS[e.key.toLowerCase()]),
      });
      // The text never changes, so the selection simply stays put.
      requestAnimationFrame(() => {
        const node = refs.current.get(el.id);
        node?.setSelectionRange(from, to);
      });
      return;
    }

    // Element type shortcuts: Ctrl/Cmd + 1..7
    if ((e.ctrlKey || e.metaKey) && /^[1-7]$/.test(e.key)) {
      e.preventDefault();
      setType(i, TYPE_ORDER[Number(e.key) - 1]);
      return;
    }

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveBy(i, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }

    if (hasSuggestions) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSugIndex((n) => (n + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSugIndex((n) => (n - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSugOpen(false);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
        e.preventDefault();
        applySuggestion(i, suggestions[sugIndex] || suggestions[0]);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey)) {
        insertBelow(i, 'scene_heading');
        return;
      }
      splitAt(i, ta.selectionStart);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      setType(i, cycleType(el.type, e.shiftKey));
      return;
    }

    if (e.key === 'Backspace' && atStart) {
      if (el.text === '') {
        e.preventDefault();
        if (el.type !== 'action') setType(i, 'action');
        else removeAt(i);
        return;
      }
      if (i > 0) {
        e.preventDefault();
        mergeIntoPrev(i);
        return;
      }
    }

    if (e.key === 'Delete' && atEnd && i < elements.length - 1) {
      e.preventDefault();
      mergeIntoPrev(i + 1);
      focusAt(el.id, el.text.length);
      return;
    }

    if (e.key === 'ArrowUp' && i > 0 && isOnFirstRow(ta)) {
      e.preventDefault();
      setActive(i - 1);
      focusAt(elements[i - 1].id, 'end');
      return;
    }

    if (e.key === 'ArrowDown' && i < elements.length - 1 && isOnLastRow(ta)) {
      e.preventDefault();
      setActive(i + 1);
      focusAt(elements[i + 1].id, Math.min(caretColumn(ta), elements[i + 1].text.length));
    }
  };

  const handleFocus = (i) => {
    setActive(i);
    setSugIndex(0);
    setSugOpen(true);
  };

  /* ---------------- stable handlers ---------------- */

  /**
   * The rows are memoised, and a memoised row is only worth having if its
   * props hold still. These handlers close over the document and the caret, so
   * a fresh one is born on every keystroke — and handing those straight to the
   * rows would re-render every line in the script for every letter typed. On a
   * sixty-page script that was seconds per keystroke.
   *
   * So the rows get a wrapper whose identity never changes, and the wrapper
   * calls whichever version of the handler is current.
   */
  const live = useRef(null);
  live.current = { handleChange, handleKeyDown, handleFocus, setThread, reportCaret };

  const onChange = useCallback((i, raw) => live.current.handleChange(i, raw), []);
  // A caret that moves within a line has to be reported too, or undo returns
  // to where the writer was several words ago.
  const onCaretMove = useCallback(() => live.current.reportCaret(), []);
  const onKeyDown = useCallback((e, i) => live.current.handleKeyDown(e, i), []);
  const onFocus = useCallback((i) => live.current.handleFocus(i), []);
  const onOpenComments = useCallback((id) => live.current.setThread(id), []);

  /* ---------------- render ---------------- */

  return (
    <div className={`editor${prefs.highlightByType === false ? ' editor--one-highlight' : ''}`} style={{ zoom: prefs.zoom }}>
      {/* Real sheets, not one long roll: each page is its own piece of paper
          with the page number in its top margin, exactly where a printed
          script carries it. */}
      <div
        className={[
          'pages',
          multi ? 'pages--selecting' : '',
          dropAt ? 'pages--dropping' : '',
          sceneDrag ? 'pages--scene-drag' : '',
        ].filter(Boolean).join(' ')}
        ref={pageRef}
        onMouseDown={onPageMouseDown}
        onMouseMove={onPageMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onContextMenu={onPageContextMenu}
      >
        {sheets.map((ids, pageIndex) => (
          <section
            className="page"
            key={pageIndex}
            data-page={pageIndex}
            ref={(node) => registerSection(pageIndex, node)}
            aria-label={`Page ${pageLabels?.[pageIndex] || pageIndex + 1}`}
          >
            {/* Page one carries no number, by convention. */}
            {pageIndex > 0 && (
              <span className="page__number" aria-hidden="true">
                {pageLabels?.[pageIndex] || pageIndex + 1}.
              </span>
            )}
            {watermark?.enabled && watermark.text && (
              <span
                className="page__watermark"
                style={{ opacity: watermark.opacity ?? 0.12 }}
                aria-hidden="true"
              >
                {watermark.text}
              </span>
            )}

            {(() => {
              // The page being written on is always built, wherever it has
              // scrolled to — a jump from the scene list lands on it before the
              // observer has had a chance to notice.
              if (!visible.has(pageIndex) && pageIndex !== activePage) return null;

              // Rows, not elements: a pair of simultaneous speeches is one row
              // holding two columns, and everything else is a row of one.
              const onPage = ids.map((id) => elements[indexOf.get(id)]).filter(Boolean);
              const row = (el, first) => (
                <ElementRow
                  key={el.id}
                  element={el}
                  index={indexOf.get(el.id)}
                  // The first element on every sheet sits at the top margin.
                  isFirst={first}
                  isActive={indexOf.get(el.id) === active}
                  // While a selection crosses lines the editor paints it
                  // itself; two numbers is all a row needs to know, so the
                  // memoised rows still hold still while one is typed in.
                  selFrom={multi ? rangeIn(elements, sel, indexOf.get(el.id))?.[0] : undefined}
                  selTo={multi ? rangeIn(elements, sel, indexOf.get(el.id))?.[1] : undefined}
                  dimmed={prefs.focusMode && indexOf.get(el.id) !== active}
                  comments={prefs.commentMarks === false ? undefined : el.comments}
                  spellcheck={prefs.spellcheck !== false}
                  lang={prefs.docLanguage || 'en-US'}
                  threadOpen={thread === el.id}
                  onOpenComments={onOpenComments}
                  registerRef={registerRef}
                  onChange={onChange}
                  onKeyDown={onKeyDown}
                  onFocus={onFocus}
                  onCaretMove={onCaretMove}
                  revision={el.revision ? revisionBy(el.revision) : undefined}
                  onMark={onMarkLine}
                  onSceneDragStart={onDropScene ? startSceneDrag : undefined}
                  sceneLifted={sceneDrag?.id === el.id}
                  sceneOver={Boolean(sceneDrag) && sceneDrag.over === el.id && sceneDrag.id !== el.id}
                />
              );

              return groupDual(onPage).map((group, n) =>
                group.kind === 'dual' ? (
                  <div className="dual" key={group.left[0].id}>
                    <div className="dual__col">{group.left.map((el, k) => row(el, n === 0 && k === 0))}</div>
                    <div className="dual__col">{group.right.map((el, k) => row(el, n === 0 && k === 0))}</div>
                  </div>
                ) : (
                  row(group.el, n === 0)
                ),
              );
            })()}
          </section>
        ))}

        {marking && (
          <HighlightMenu
            at={marking}
            marked={marking.ranges.some((r) => isHighlighted(elements[indexOf.get(r.id)]?.styles, r.from, r.to))}
            onPick={highlight}
            // The browser's own, so the page's copying does what Ctrl+C does.
            onCopy={() => { document.execCommand('copy'); setMarking(null); }}
            onCut={() => { document.execCommand('cut'); setMarking(null); }}
            onClose={closeMarking}
          />
        )}

        {thread && threadBox && (
          <CommentThread
            comments={commentsOn(thread)}
            author={author}
            style={{ top: threadBox.top, left: threadBox.left }}
            onAdd={(body) => addComment(thread, body)}
            onDelete={(commentId) => deleteComment(thread, commentId)}
            onClose={() => {
              setThread(null);
              const node = refs.current.get(thread);
              node?.focus({ preventScroll: true });
            }}
          />
        )}

        {suggestions.length > 0 && sugBox && (
          <ul className="autocomplete" style={{ top: sugBox.top, left: sugBox.left }} role="listbox">
            {suggestions.map((item, n) => (
              <li
                key={item.value + n}
                role="option"
                aria-selected={n === sugIndex}
                className={n === sugIndex ? 'is-selected' : ''}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(active, item);
                }}
                onMouseEnter={() => setSugIndex(n)}
              >
                {item.label}
              </li>
            ))}
            <li className="autocomplete__hint">Tab or Enter to accept · Esc to dismiss</li>
          </ul>
        )}
      </div>
    </div>
  );
}
