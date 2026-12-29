/**
 * Choosing what to translate, and putting the result back.
 *
 * Two rules shape everything here.
 *
 * The first is that a translation never destroys the original. A translated
 * line keeps what it used to say as an alternate, so the writer can put it
 * back with one click — the same mechanism the Line Alternates dialog already
 * uses. Nobody should have to choose between seeing a scene in Tamil and still
 * having written it in English.
 *
 * The second is that lines are translated one at a time. A service handed
 * twenty lines and returning nineteen would shift every speech onto the wrong
 * character, and a script quietly corrupted in that way might not be noticed
 * for days. One line per request makes that class of mistake impossible.
 */

import { TYPES } from './elements';

/** Only what the writer asked for: what people say, and what happens. */
export const TRANSLATABLE = ['dialogue', 'action', 'parenthetical'];

export const TARGETS = [
  { id: 'ta', label: 'தமிழ் · Tamil' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी · Hindi' },
  { id: 'ml', label: 'മലയാളം · Malayalam' },
  { id: 'te', label: 'తెలుగు · Telugu' },
  { id: 'kn', label: 'ಕನ್ನಡ · Kannada' },
  { id: 'fr', label: 'Français · French' },
  { id: 'es', label: 'Español · Spanish' },
  { id: 'de', label: 'Deutsch · German' },
];

/* ------------------------------------------------------------------ *
   Choosing what to translate
 * ------------------------------------------------------------------ */

/** The elements of one scene: its heading, and everything up to the next. */
export function sceneRange(elements, headingId) {
  const start = elements.findIndex((el) => el.id === headingId);
  if (start === -1) return elements;
  let end = elements.length;
  for (let i = start + 1; i < elements.length; i += 1) {
    if (elements[i].type === 'scene_heading') { end = i; break; }
  }
  return elements.slice(start, end);
}

/** Every scene heading, numbered the way the scene list numbers them. */
export function scenes(elements) {
  return elements
    .filter((el) => el.type === 'scene_heading')
    .map((el, i) => ({ id: el.id, number: i + 1, heading: el.text }));
}

/**
 * The lines in a stretch of script that are worth offering.
 *
 * Headings, cues and transitions are left alone: a slugline is a technical
 * instruction in a fixed vocabulary, and translating a character's name would
 * break every cue that refers to them.
 */
export const linesToOffer = (elements) =>
  elements.filter((el) => TRANSLATABLE.includes(el.type) && el.text.trim());

/* ------------------------------------------------------------------ *
   Putting it back into the script
 * ------------------------------------------------------------------ */

/**
 * Swap translated lines in, keeping every original as an alternate.
 *
 * `picked` is a map of element id to the translation the writer approved —
 * which may have been edited by hand first, since a translation is a draft
 * like any other. Styles are dropped on a changed line: emphasis is a range
 * of characters, and the characters are not the same ones any more.
 */
export function applyTranslations(elements, picked) {
  return elements.map((el) => {
    const next = picked.get(el.id);
    if (!next || !next.trim() || next === el.text) return el;
    const text = TYPES[el.type].uppercase ? next.toUpperCase() : next;
    return {
      ...el,
      text,
      styles: [],
      // The line it used to be, one click away in Line Alternates.
      alts: [...(el.alts || []), el.text],
    };
  });
}
