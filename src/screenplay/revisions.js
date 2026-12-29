/**
 * Revision marks.
 *
 * A production draft is not reissued whole. Pages that changed go out in a
 * new colour, and every line that changed on them carries an asterisk in the
 * margin, so an actor holding last week's sides can see at a glance what is
 * different. The colours run in a fixed order that the industry has used
 * long enough to be a convention, and a draft is referred to by the colour
 * it reached: "the pink pages".
 *
 * This module decides what is marked. It never decides what the writer
 * wrote: a mark is a record of a change, added afterwards, and clearing it
 * changes nothing on the page.
 */

/** The ladder, in the order a production climbs it. */
export const REVISIONS = [
  { id: 'white', name: 'White', paper: '#ffffff', ink: '#6b6b6b' },
  { id: 'blue', name: 'Blue', paper: '#cfe3f7', ink: '#1f6fb2' },
  { id: 'pink', name: 'Pink', paper: '#f9d5e0', ink: '#c2457a' },
  { id: 'yellow', name: 'Yellow', paper: '#f9eec0', ink: '#a98416' },
  { id: 'green', name: 'Green', paper: '#cfe8d2', ink: '#2f8a46' },
  { id: 'goldenrod', name: 'Goldenrod', paper: '#f2dda0', ink: '#a97d14' },
  { id: 'buff', name: 'Buff', paper: '#eadfc8', ink: '#8d7340' },
  { id: 'salmon', name: 'Salmon', paper: '#f8d3c0', ink: '#c26239' },
  { id: 'cherry', name: 'Cherry', paper: '#eec3c9', ink: '#b03a4c' },
];

export const revisionBy = (id) => REVISIONS.find((r) => r.id === id) || REVISIONS[0];

/** The next colour up the ladder; the last one stays where it is. */
export function nextRevision(id) {
  const i = REVISIONS.findIndex((r) => r.id === id);
  return REVISIONS[Math.min(i + 1, REVISIONS.length - 1)].id;
}

/**
 * Which lines a change touched.
 *
 * Compared by identity first, because elements are immutable here — an
 * untouched line is the very same object — and only then by content, so that
 * a line rebuilt without really changing (a caret move, a comment added)
 * does not earn a mark it does not deserve.
 */
export function markChanged(before, after, colour) {
  if (!colour) return after;
  const was = new Map(before.map((el) => [el.id, el]));
  let touched = false;

  const marked = after.map((el) => {
    const old = was.get(el.id);
    if (old === el) return el;
    // New line, or one whose words or kind have changed.
    const changed = !old || old.text !== el.text || old.type !== el.type;
    if (!changed || el.revision === colour) return el;
    touched = true;
    return { ...el, revision: colour };
  });

  return touched ? marked : after;
}

/** Mark or unmark one line by hand, for the cases a diff cannot know about. */
export function toggleMark(elements, id, colour) {
  return elements.map((el) => {
    if (el.id !== id) return el;
    if (el.revision === colour) {
      const { revision: _gone, ...rest } = el;
      return rest;
    }
    return { ...el, revision: colour };
  });
}

/**
 * Clear marks — all of them, or one colour's.
 *
 * What a production does when it issues a fresh draft: the asterisks from
 * the last round come off, and the next round starts from a clean page.
 */
export function clearMarks(elements, colour = null) {
  let touched = false;
  const out = elements.map((el) => {
    if (!el.revision) return el;
    if (colour && el.revision !== colour) return el;
    touched = true;
    const { revision: _gone, ...rest } = el;
    return rest;
  });
  return touched ? out : elements;
}

/** How many lines each colour has marked, newest colours last. */
export function countMarks(elements) {
  const tally = new Map();
  for (const el of elements) {
    if (el.revision) tally.set(el.revision, (tally.get(el.revision) || 0) + 1);
  }
  return REVISIONS.filter((r) => tally.has(r.id)).map((r) => ({ ...r, count: tally.get(r.id) }));
}

/** The pages carrying a mark — the ones that would actually be reissued. */
export function revisedPages(elements, pageOf) {
  const seen = new Set();
  for (const el of elements) if (el.revision && pageOf[el.id]) seen.add(pageOf[el.id]);
  return [...seen].sort((a, b) => a - b);
}
