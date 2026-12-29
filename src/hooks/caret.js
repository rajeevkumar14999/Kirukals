// Which visual (wrapped) row is the caret on, and how many rows are there?
// Measured with a hidden mirror div that copies the textarea's box + font, so
// arrow keys can move between elements only at the real top/bottom edges.

let mirror = null;

function getMirror() {
  if (mirror) return mirror;
  mirror = document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  Object.assign(mirror.style, {
    position: 'absolute',
    top: '-9999px',
    left: '-9999px',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    wordWrap: 'break-word',
  });
  document.body.appendChild(mirror);
  return mirror;
}

function measure(el, text) {
  const m = getMirror();
  const cs = getComputedStyle(el);
  for (const p of [
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing',
    'lineHeight', 'textTransform', 'padding', 'borderWidth', 'boxSizing', 'width',
  ]) {
    m.style[p] = cs[p];
  }
  // A trailing newline collapses without a sentinel character.
  m.textContent = text + '​';
  return m.getBoundingClientRect().height;
}

export function caretRows(el) {
  const cs = getComputedStyle(el);
  let lineHeight = parseFloat(cs.lineHeight);
  if (!lineHeight || Number.isNaN(lineHeight)) lineHeight = parseFloat(cs.fontSize) * 1.2;

  const before = measure(el, el.value.slice(0, el.selectionStart));
  const total = measure(el, el.value);
  return {
    row: Math.max(0, Math.round(before / lineHeight) - 1),
    rows: Math.max(1, Math.round(total / lineHeight)),
  };
}

export const isOnFirstRow = (el) => caretRows(el).row === 0;

export function isOnLastRow(el) {
  const { row, rows } = caretRows(el);
  return row >= rows - 1;
}

// Column offset within the caret's own visual row, used to land the caret in
// roughly the same horizontal spot when stepping into a neighbouring element.
export function caretColumn(el) {
  const upto = el.value.slice(0, el.selectionStart);
  const nl = upto.lastIndexOf('\n');
  return el.selectionStart - (nl + 1);
}

/**
 * Which character of a line is under a point on the screen.
 *
 * A textarea will not say. Asking the browser for the caret position at a
 * point returns a node inside the field's own shadow tree, which cannot be
 * matched against anything, so every answer had to be thrown away and the
 * end of the line used instead — which is why dragging a selection used to
 * snap to the end of whatever line it finished on.
 *
 * The mirror beside it is ordinary DOM holding the same glyphs at the same
 * metrics, so the question can be asked of that instead: walk its text, find
 * the run the point is inside, and narrow down to the character by halving.
 */
export function offsetAtPoint(mirror, x, y) {
  if (!mirror) return null;
  const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let base = 0;
  let best = null;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.nodeValue.length;
    // The rows this run occupies; a wrapped run has more than one.
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (y < rect.top || y > rect.bottom) continue;
      // The point is on this run's row. Halve the run until one character
      // is left, keeping whichever half the point falls in.
      let lo = 0;
      let hi = len;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        range.setStart(node, mid);
        range.setEnd(node, Math.min(mid + 1, len));
        const r = range.getBoundingClientRect();
        if (y > r.bottom) lo = mid + 1;
        else if (y < r.top) hi = mid;
        else if (x > r.left + r.width / 2) lo = mid + 1;
        else hi = mid;
      }
      best = base + lo;
      break;
    }
    if (best !== null) break;
    base += len;
  }
  return best;
}
