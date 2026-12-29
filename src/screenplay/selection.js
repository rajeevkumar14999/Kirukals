/**
 * Selecting across lines.
 *
 * A screenplay in this editor is a stack of separate text fields, one per
 * element, which is what makes the formatting, the pagination and the
 * per-line undo work. The cost is that the browser's own selection stops at
 * the edge of a field: Shift+Down, select-all, copying three speeches and a
 * stage direction — everything a writer does in Final Draft or Celtx without
 * thinking — had nowhere to live.
 *
 * So a selection is kept here instead of in the DOM. It is two points, each a
 * line and an offset into it, and everything else — what is highlighted, what
 * is copied, what Backspace removes — is worked out from those two points.
 * None of it touches the document until something asks it to.
 */

import { TYPES, autoDetectType, makeElement } from './elements';

/* ------------------------------------------------------------------ *
   Reading a selection
 * ------------------------------------------------------------------ */

/**
 * The selection in document order, as indices.
 *
 * A writer dragging upwards makes a selection whose anchor is after its head;
 * everything downstream wants it the other way round, and only this function
 * should have to know that.
 */
export function ordered(elements, sel) {
  if (!sel?.anchor || !sel?.head) return null;
  const at = (p) => elements.findIndex((el) => el.id === p.id);
  const ai = at(sel.anchor);
  const hi = at(sel.head);
  // A line that has since been deleted leaves a selection with nothing to
  // point at. That is not an error: it is a selection of nothing.
  if (ai === -1 || hi === -1) return null;
  const forward = ai < hi || (ai === hi && sel.anchor.pos <= sel.head.pos);
  return forward
    ? { a: { i: ai, pos: sel.anchor.pos }, b: { i: hi, pos: sel.head.pos } }
    : { a: { i: hi, pos: sel.head.pos }, b: { i: ai, pos: sel.anchor.pos } };
}

/** True when the two ends are in the same place — a caret, not a selection. */
export function isEmpty(elements, sel) {
  const r = ordered(elements, sel);
  return !r || (r.a.i === r.b.i && r.a.pos === r.b.pos);
}

/** True when the selection covers more than one line. */
export function isMulti(elements, sel) {
  const r = ordered(elements, sel);
  return Boolean(r) && r.a.i !== r.b.i;
}

/**
 * What is selected inside one line: [from, to], or null.
 *
 * This is what paints the highlight. The browser only draws a selection in
 * the field that has focus, so every other line in the range is painted by
 * the editor itself from this answer.
 */
export function rangeIn(elements, sel, index) {
  const r = ordered(elements, sel);
  if (!r || index < r.a.i || index > r.b.i) return null;
  const len = elements[index].text.length;
  const from = index === r.a.i ? Math.min(r.a.pos, len) : 0;
  const to = index === r.b.i ? Math.min(r.b.pos, len) : len;
  return to > from ? [from, to] : null;
}

/* ------------------------------------------------------------------ *
   Taking a copy
 * ------------------------------------------------------------------ */

/**
 * The selected elements, clipped to the selection.
 *
 * Whole elements with their type and emphasis, so that pasting back into the
 * script restores speeches as speeches and action as action rather than as a
 * wall of one type.
 */
export function sliceOf(elements, sel) {
  const r = ordered(elements, sel);
  if (!r) return [];
  const out = [];
  for (let i = r.a.i; i <= r.b.i; i += 1) {
    const el = elements[i];
    const from = i === r.a.i ? r.a.pos : 0;
    const to = i === r.b.i ? r.b.pos : el.text.length;
    if (from >= to && r.a.i !== r.b.i && i !== r.a.i && i !== r.b.i) continue;
    out.push({
      type: el.type,
      text: el.text.slice(from, to),
      styles: (el.styles || [])
        .map((s) => ({ ...s, from: Math.max(s.from, from) - from, to: Math.min(s.to, to) - from }))
        .filter((s) => s.to > s.from),
    });
  }
  // A selection that starts at the end of one line and ends inside the next
  // picks up an empty head; it is not part of what was selected.
  return out.filter((p, n) => p.text || (n > 0 && n < out.length - 1));
}

/**
 * The same thing as text, for the system clipboard.
 *
 * Indented the way the elements are indented on the page, so that a speech
 * pasted into an email still reads as a speech. Anything pasted back into
 * Kirukals comes from the structured copy instead, so this losing the types
 * costs nothing.
 */
export function toText(parts) {
  return parts
    .map((p) => {
      const pad = ' '.repeat(Math.round((TYPES[p.type]?.indent || 0) * 10));
      return p.text ? pad + p.text : '';
    })
    .join('\n');
}

/* ------------------------------------------------------------------ *
   Changing the document
 * ------------------------------------------------------------------ */

const clip = (styles = [], from, to, shift = 0) =>
  styles
    .map((s) => ({ ...s, from: Math.max(s.from, from) + shift, to: Math.min(s.to, to) + shift }))
    .filter((s) => s.to > s.from);

/**
 * Take the selection out, and say where the caret lands.
 *
 * The head of the first line and the tail of the last become one line, which
 * is what every editor does and what makes Backspace over three paragraphs
 * behave. The first line keeps its own type: deleting the end of a speech and
 * the start of the next does not turn the speech into something else.
 */
export function removeRange(elements, sel) {
  const r = ordered(elements, sel);
  if (!r || (r.a.i === r.b.i && r.a.pos === r.b.pos)) return null;

  const head = elements[r.a.i];
  const tail = elements[r.b.i];
  const before = head.text.slice(0, r.a.pos);
  const after = tail.text.slice(r.b.pos);
  // The line that remains is the first one, so it keeps the first one's rule:
  // deleting the end of a cue and the start of its speech leaves a cue, and a
  // cue is in capitals. This is what joining two lines with Backspace already
  // does, and the two must not disagree.
  const joined = before + after;
  const text = TYPES[head.type].uppercase ? joined.toUpperCase() : joined;

  const merged = {
    ...head,
    text,
    type: autoDetectType(head.type, text),
    styles: [
      ...clip(head.styles, 0, r.a.pos),
      ...clip(tail.styles, r.b.pos, tail.text.length, before.length - r.b.pos),
    ],
  };

  const next = [...elements.slice(0, r.a.i), merged, ...elements.slice(r.b.i + 1)];
  return {
    // A script is never empty: removing everything leaves one blank line to
    // go on writing in.
    elements: next.length ? next : [makeElement('action', '')],
    caret: { id: merged.id, pos: before.length },
  };
}

/**
 * Put elements in at the caret.
 *
 * The first pasted element joins the line the caret is in, the last one takes
 * whatever followed the caret along with it, and anything between them
 * becomes a line of its own — which is how pasting half a scene into the
 * middle of a sentence ends up looking like a scene and not like damage.
 */
export function insertParts(elements, caret, parts) {
  if (!parts?.length) return null;
  const i = elements.findIndex((el) => el.id === caret?.id);
  if (i === -1) return null;

  const el = elements[i];
  const at = Math.max(0, Math.min(caret.pos ?? el.text.length, el.text.length));
  const before = el.text.slice(0, at);
  const after = el.text.slice(at);
  const upper = (type, text) => (TYPES[type].uppercase ? text.toUpperCase() : text);

  if (parts.length === 1) {
    const added = upper(el.type, parts[0].text);
    const text = before + added + after;
    return {
      elements: elements.map((x, n) =>
        n === i
          ? {
              ...x,
              text,
              type: autoDetectType(el.type, text),
              styles: [
                ...clip(el.styles, 0, at),
                ...(parts[0].styles || []).map((s) => ({ ...s, from: s.from + at, to: s.to + at })),
                ...clip(el.styles, at, el.text.length, added.length),
              ],
            }
          : x,
      ),
      caret: { id: el.id, pos: at + added.length },
    };
  }

  const first = upper(el.type, parts[0].text);
  const headText = before + first;
  const head = {
    ...el,
    text: headText,
    type: autoDetectType(el.type, headText),
    styles: [
      ...clip(el.styles, 0, at),
      ...(parts[0].styles || []).map((s) => ({ ...s, from: s.from + at, to: s.to + at })),
    ],
  };

  const rest = parts.slice(1);
  let landed = null;
  const made = rest.map((part, n) => {
    const last = n === rest.length - 1;
    const body = upper(part.type, part.text);
    const created = makeElement(part.type, last ? body + after : body);
    created.type = autoDetectType(part.type, created.text);
    created.styles = [
      ...(part.styles || []),
      ...(last ? clip(el.styles, at, el.text.length, body.length - at) : []),
    ];
    if (last) landed = { id: created.id, pos: body.length };
    return created;
  });

  return {
    elements: [...elements.slice(0, i), head, ...made, ...elements.slice(i + 1)],
    caret: landed,
  };
}

/**
 * Text from somewhere else, turned into elements.
 *
 * Nothing clever is attempted. Each line becomes an element of the type being
 * pasted into, and the one auto-format the editor already applies — a line
 * beginning INT. or EXT. is a scene heading — applies here too, because a
 * writer pasting a scene in from an email expects the heading to be a heading.
 */
export function partsFromText(text, type = 'action') {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      return { type: autoDetectType(type, trimmed), text: trimmed, styles: [] };
    });
}

/* ------------------------------------------------------------------ *
   The clipboard this app keeps for itself
 * ------------------------------------------------------------------ */

/*
  What was copied, with its types intact.

  The system clipboard holds text, and text cannot say "this was a character
  cue". So the structured copy is kept here and used whenever the text on the
  clipboard is still the text this app put there — which means copying inside
  Kirukals keeps the formatting, copying out of it gives a readable script,
  and copying in from anywhere else is treated as the plain text it is.
*/
let held = { text: null, parts: null };

export const remember = (text, parts) => { held = { text, parts }; };

export const recall = (text) => (held.text && held.text === text ? held.parts : null);

/* ------------------------------------------------------------------ *
   Words
 * ------------------------------------------------------------------ */

/*
  What counts as part of a word.

  Letters and digits of any script, plus the apostrophes inside words like
  "don't" — and, importantly here, combining marks. Tamil writes a syllable
  as a letter with vowel signs hung off it: சொன்னேன் is four letters and
  four marks. Letters alone would make every mark a word boundary, and a
  double-click would take one consonant out of the middle of a word.
*/
const WORD = /[\p{L}\p{N}\p{M}'’\u200c\u200d_-]/u;

/**
 * The next word boundary from an offset, in one direction.
 *
 * The rule every editor uses: step over any run of spaces first, then over
 * the run of word characters beyond it. Returns null at the edge of the line,
 * which is the caller's cue to step into the line next door.
 */
export function wordBoundary(text, pos, dir) {
  const s = String(text);
  if (dir < 0) {
    if (pos <= 0) return null;
    let i = pos;
    while (i > 0 && !WORD.test(s[i - 1])) i -= 1;
    while (i > 0 && WORD.test(s[i - 1])) i -= 1;
    return i;
  }
  if (pos >= s.length) return null;
  let i = pos;
  while (i < s.length && !WORD.test(s[i])) i += 1;
  while (i < s.length && WORD.test(s[i])) i += 1;
  return i;
}

/** The whole word under an offset, as [from, to] — what a double-click takes. */
export function wordAt(text, pos) {
  const s = String(text);
  if (!s) return [0, 0];
  let from = Math.max(0, Math.min(pos, s.length));
  let to = from;
  // A click in the space between two words selects that space, not a word.
  if (from > 0 && !WORD.test(s[from]) && WORD.test(s[from - 1])) from -= 1;
  if (WORD.test(s[from] || '')) {
    while (from > 0 && WORD.test(s[from - 1])) from -= 1;
    to = from;
    while (to < s.length && WORD.test(s[to])) to += 1;
  } else {
    while (from > 0 && !WORD.test(s[from - 1]) && s[from - 1] !== '\n') from -= 1;
    to = pos;
    while (to < s.length && !WORD.test(s[to]) && s[to] !== '\n') to += 1;
  }
  return [from, to];
}

/** Grow a selection outwards so both ends sit on word boundaries. */
export function toWords(elements, sel) {
  const r = ordered(elements, sel);
  if (!r) return sel;
  const a = elements[r.a.i];
  const b = elements[r.b.i];
  const from = wordAt(a.text, r.a.pos)[0];
  const to = wordAt(b.text, Math.max(0, r.b.pos - 1))[1];
  const forward =
    sel.anchor.id === a.id && (sel.anchor.pos <= sel.head.pos || r.a.i !== r.b.i);
  return forward
    ? { anchor: { id: a.id, pos: from }, head: { id: b.id, pos: Math.max(to, r.b.pos) } }
    : { anchor: { id: b.id, pos: Math.max(to, r.b.pos) }, head: { id: a.id, pos: from } };
}

/* ------------------------------------------------------------------ *
   Moving a passage
 * ------------------------------------------------------------------ */

/**
 * Drag the selected text somewhere else.
 *
 * Taken out and put back in, in that order, which is the only order that
 * works: the target offset is measured against the script as the writer sees
 * it, and removing the passage first shifts everything after it. So the
 * target is translated into the document that remains before anything is
 * inserted — and a drop *inside* the selection is refused rather than
 * producing the nonsense of a passage pasted into the hole it left.
 */
export function moveRange(elements, sel, target, { copy = false } = {}) {
  const r = ordered(elements, sel);
  if (!r || !target) return null;

  const ti = elements.findIndex((el) => el.id === target.id);
  if (ti === -1) return null;

  // Dropping it back inside itself is not a move.
  const insideRows = ti > r.a.i && ti < r.b.i;
  const insideEdge =
    (ti === r.a.i && target.pos >= r.a.pos && (r.a.i !== r.b.i || target.pos <= r.b.pos)) ||
    (ti === r.b.i && r.a.i !== r.b.i && target.pos <= r.b.pos);
  if (insideRows || insideEdge) return null;

  const parts = sliceOf(elements, sel);
  if (!parts.length) return null;

  if (copy) return insertParts(elements, target, parts);

  const cut = removeRange(elements, sel);
  if (!cut) return null;

  /*
    Where the drop lands once the passage is gone.

    Three cases: before the passage, where nothing has moved; on the line the
    passage started in, which has now swallowed the tail of the last line, so
    the offset stands; and after it, where the line is still itself and only
    the lines between have gone.
  */
  let landing;
  if (ti < r.a.i) {
    landing = target;
  } else if (ti === r.a.i) {
    landing = { id: cut.caret.id, pos: Math.min(target.pos, cut.elements.find((e) => e.id === cut.caret.id).text.length) };
  } else if (ti === r.b.i) {
    // The last line was merged into the first, so the drop point moved with it.
    landing = { id: cut.caret.id, pos: cut.caret.pos + (target.pos - r.b.pos) };
  } else {
    landing = target;
  }

  return insertParts(cut.elements, landing, parts);
}
