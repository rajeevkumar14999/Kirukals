/**
 * Turning speech into script, without turning it into something else.
 *
 * Everything here is arithmetic on the document the writer already has: where
 * the caret is, what the spoken words are, and what the element list looks
 * like once those words are in it. Nothing rewrites, summarises, improves or
 * invents a line — the words that go in are the words that came out, with the
 * same formatting rule the keyboard would have applied to them.
 */

import { TYPES, autoDetectType, makeElement } from './elements';

/**
 * The languages dictation offers.
 *
 * `engine` is what a browser speech engine is asked for — it wants exactly one
 * language and will not code-switch. `auto` marks the mixed setting, where a
 * transcription service is left to work the language out for itself, which is
 * the only way a sentence that starts in Tamil and ends in English survives.
 */
export const VOICE_LANGUAGES = [
  { id: 'en-IN', label: 'English (India)', engine: 'en-IN' },
  { id: 'en-US', label: 'English (United States)', engine: 'en-US' },
  { id: 'ta-IN', label: 'தமிழ் · Tamil', engine: 'ta-IN' },
  {
    id: 'mixed',
    label: 'தமிழ் + English · mixed',
    // A browser engine cannot be told "either", so it is asked for Tamil,
    // which is the one that mis-hears the other language least. A service is
    // told nothing at all and detects it.
    engine: 'ta-IN',
    auto: true,
  },
];

export const voiceLanguage = (id) =>
  VOICE_LANGUAGES.find((l) => l.id === id) || VOICE_LANGUAGES[0];

/** Punctuation that closes up to the word before it rather than standing off. */
const HUGS_LEFT = /^[,.!?;:…、。！？]/;
const OPENS = /[([{\-–—/"'«¿¡]$/;

/**
 * Add spoken words to what has already been heard.
 *
 * Speech arrives as separate utterances with no spacing of their own, so the
 * join is made here: one space between phrases, none before a comma and none
 * after an opening bracket. The words themselves are untouched.
 */
export function appendSpeech(sofar, phrase) {
  const head = sofar || '';
  const tail = (phrase || '').trim();
  if (!tail) return head;
  if (!head) return tail;
  if (/\s$/.test(head) || OPENS.test(head) || HUGS_LEFT.test(tail)) return head + tail;
  return `${head} ${tail}`;
}

/**
 * Re-join the rest of the line after words have been put into the middle of it.
 *
 * Dictating into the middle of a sentence must not weld the new words onto the
 * old ones — "I told nothing at allyou already" is the bug this exists to stop.
 */
function rejoinTail(head, tail) {
  if (!tail) return head;
  if (/^\s/.test(tail) || /\s$/.test(head) || HUGS_LEFT.test(tail) || OPENS.test(head)) {
    return head + tail;
  }
  return `${head} ${tail}`;
}

/**
 * Move style ranges along to make room for an insertion.
 *
 * A range that ends at or before the caret keeps its length; a range the caret
 * was inside grows to hold the new words, because that is what emphasis means
 * — speaking into the middle of a bold phrase adds to the bold phrase. Words
 * spoken at the edge of one do not inherit it.
 */
function shiftStyles(styles = [], at, delta) {
  return styles
    .map((s) => ({
      ...s,
      from: s.from > at ? s.from + delta : s.from,
      to: s.to > at ? s.to + delta : s.to,
    }))
    .filter((s) => s.to > s.from);
}

/** The styles of a range of text, clipped to it and rebased on its start. */
function clipStyles(styles = [], from, to) {
  return styles
    .map((s) => ({ ...s, from: Math.max(s.from, from) - from, to: Math.min(s.to, to) - from }))
    .filter((s) => s.to > s.from);
}

/**
 * The words this script already uses, for a recogniser to expect.
 *
 * Proper nouns are where dictation actually fails. A recogniser hearing
 * "KAVITHA" has no reason to prefer it over the several ordinary words that
 * sound the same — unless it has been told that this script has a Kavitha in
 * it, which the script knows and can say. The names of the cast and the
 * locations, and nothing else: it is a list of words, not an instruction, and
 * it cannot make the recogniser write a line nobody spoke.
 *
 * Kept short. A long list dilutes itself, and some services will echo an
 * over-long prompt back as if it had been said.
 */
export function biasWords(vocab, limit = 60) {
  if (!vocab) return '';
  const words = [...(vocab.names || []), ...(vocab.locations || [])]
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, limit);
  return words.length ? `${words.join(', ')}.` : '';
}

/** The scene a line belongs to: the heading above it, and its number. */
export function sceneFor(elements, id) {
  if (!id) return null;
  let scene = null;
  let number = 0;
  for (const el of elements) {
    if (el.type === 'scene_heading') {
      number += 1;
      scene = { number, id: el.id, heading: el.text };
    }
    if (el.id === id) return scene;
  }
  return null;
}

/**
 * Put the transcript into the script at the caret.
 *
 * The caret is a line id and an offset into it, which is what the editor
 * reports as the writer moves about. Text goes in at that offset — not at the
 * end of the line, and not in a line of its own — so dictating into the middle
 * of a sentence works the way typing there does.
 *
 * A transcript the writer has broken into lines becomes that many elements,
 * each carrying the type of the line it was dictated into, so speaking several
 * lines of dialogue does not produce one long paragraph.
 *
 * Returns the new element list and where the caret has ended up, or `null`
 * when there is nothing to do — an empty transcript, or a caret pointing at a
 * line that is no longer there.
 */
export function insertSpoken(elements, caret, transcript) {
  const text = (transcript || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return null;

  const i = elements.findIndex((el) => el.id === caret?.id);
  if (i === -1) return null;

  const el = elements[i];
  const upper = TYPES[el.type].uppercase;
  // The caret can be stale by a keystroke or two; clamp rather than throw.
  const at = Math.max(0, Math.min(caret.pos ?? el.text.length, el.text.length));
  const before = el.text.slice(0, at);
  const after = el.text.slice(at);

  const lines = text.split('\n').map((line) => (upper ? line.toUpperCase() : line));
  const [first, ...rest] = lines;

  // The first spoken line joins the line being written on, spaced the way a
  // continuing sentence is spaced and not at all when it starts one.
  const head = appendSpeech(before, first);

  if (!rest.length) {
    const merged = rejoinTail(head, after);
    const patched = {
      ...el,
      text: merged,
      type: autoDetectType(el.type, merged),
      styles: shiftStyles(el.styles, at, head.length - at),
    };
    return {
      elements: elements.map((x, n) => (n === i ? patched : x)),
      caret: { id: el.id, pos: head.length },
    };
  }

  // Several lines: the first stays put, the rest become elements of their own,
  // and whatever followed the caret rides along on the last of them.
  // The line being written on keeps its own emphasis and its own notes; what
  // followed the caret rides down to the last spoken line, and takes its
  // emphasis with it.
  const headEl = {
    ...el,
    text: head,
    type: autoDetectType(el.type, head),
    styles: clipStyles(el.styles, 0, at),
  };

  let caretPos = 0;
  const made = rest.map((line, n) => {
    const lastOne = n === rest.length - 1;
    const body = lastOne ? rejoinTail(line, after) : line;
    const created = makeElement(el.type, body);
    created.type = autoDetectType(el.type, body);
    if (lastOne) {
      created.styles = clipStyles(el.styles, at, el.text.length).map((s) => ({
        ...s,
        from: s.from + (body.length - after.length),
        to: s.to + (body.length - after.length),
      }));
      caretPos = line.length;
    }
    return created;
  });

  const last = made[made.length - 1];
  return {
    elements: [...elements.slice(0, i), headEl, ...made, ...elements.slice(i + 1)],
    caret: { id: last.id, pos: caretPos },
  };
}
