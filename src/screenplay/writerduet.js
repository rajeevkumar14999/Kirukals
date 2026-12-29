import { makeElement } from './elements';
import { normalise } from './markup';

/**
 * WriterDuet's own file, the .wdz.
 *
 * Inside the zip is one script.json, and nowhere in it is the script. What it
 * holds is every edit ever made: "this line became Action", "eleven characters
 * went in at 5", "that line was removed", "undo". To read the script, the
 * edits are played back in order, the way WriterDuet does when it opens one.
 *
 *   b[document].h[key] = { l: path, v: JSON value, a: 'u' merge | 's' reset }
 *
 * Keys sort by time. A path is data/<line>/<field>, and the line ids sort into
 * the order of the page. A line's words are under .c, as
 *
 *   [author, [['i', [author, seen, at, text]]], time]   put in
 *             ['d', [author, seen, at, count]]          taken out
 *             ['u', [author, seen]] / ['r', …]          undo, redo
 *
 * where `seen` lists how many edits of each author's this one was made on top
 * of, as "author:3;author:1".
 */

const TYPE = {
  Slugline: 'scene_heading',
  Action: 'action',
  Text: 'action',
  EditDialogName: 'character',
  EditDialogParen: 'parenthetical',
  EditDialogContent: 'dialogue',
  Transition: 'transition',
  Shot: 'shot',
};
// What a new title page says until somebody types over it.
const PLACEHOLDER = /^(untitled|author|address|phone|e-mail|copyright)$/i;

const byKey = (a, b) => (a < b ? -1 : Number(a > b));

const parse = (value) => {
  if (typeof value !== 'string') return value ?? null;
  try { return JSON.parse(value); } catch { return null; }
};

export const isWriterDuet = (doc) =>
  Boolean(doc?.b && typeof doc.b === 'object' && Object.values(doc.b).some((d) => d?.h));

/** One line's words, as its edits leave them. */
class Line {
  text = '';

  done = []; // every change made, in order: { author, at, put, took }

  undoable = {}; // author → their changes still standing

  redoable = {};

  count = {}; // author → edits seen so far

  overlapped = false;

  change(author, at, took, put) {
    const from = Math.max(0, Math.min(at, this.text.length));
    const gone = this.text.slice(from, from + took);
    this.text = this.text.slice(0, from) + put + this.text.slice(from + took);
    const made = { author, at: from, put, took: gone };
    this.done.push(made);
    return made;
  }

  /** Where a position ends up after changes its author had not seen. */
  static shift(at, changes) {
    return changes.reduce((p, c) => {
      if (c.at > p) return p;
      return Math.max(c.at, p - c.took.length) + c.put.length;
    }, at);
  }

  apply([kind, [author, seen, at, what]]) {
    const saw = Object.fromEntries(String(seen).split(';').filter(Boolean).map((s) => {
      const cut = s.lastIndexOf(':');
      return [s.slice(0, cut), Number(s.slice(cut + 1))];
    }));
    // Two people typing in one line at once: the later edit was aimed at a
    // line that did not yet have the other's words in it.
    const tally = {};
    const unseen = this.done.filter((c) => {
      tally[c.author] = (tally[c.author] || 0) + 1;
      return c.author !== author && tally[c.author] > (saw[c.author] || 0);
    });
    if (unseen.length) this.overlapped = true;

    const undo = (this.undoable[author] ||= []);
    const redo = (this.redoable[author] ||= []);
    const reverse = (change) => {
      const since = this.done.slice(this.done.indexOf(change) + 1).filter((c) => c.author !== author);
      return this.change(author, Line.shift(change.at, since), change.put.length, change.took);
    };

    if (kind === 'i') undo.push(this.change(author, Line.shift(at, unseen), 0, String(what)));
    else if (kind === 'd') undo.push(this.change(author, Line.shift(at, unseen), Number(what), ''));
    else if (kind === 'u') { if (undo.length) redo.push(reverse(undo.pop())); }
    else if (kind === 'r') { if (redo.length) undo.push(reverse(redo.pop())); }
    if (kind === 'i' || kind === 'd') redo.length = 0;
  }
}

/** Set, merge or clear one value in a tree, making the way down as needed. */
function put(tree, path, value, merge) {
  let at = tree;
  for (const step of path.slice(0, -1)) {
    if (!at[step] || typeof at[step] !== 'object') at[step] = {};
    at = at[step];
  }
  const last = path[path.length - 1];
  if (value === null) delete at[last];
  else if (merge && at[last] && typeof at[last] === 'object') Object.assign(at[last], value);
  else at[last] = value;
}

/** Play a document's edits back: its lines in page order, and its settings. */
function replay(history) {
  let tree = {};
  for (const key of Object.keys(history).sort(byKey)) {
    const { a, l = '', v } = history[key] || {};
    const value = parse(v);
    const path = l.split('/').filter(Boolean).map((step) => (step === '.' ? key : step));
    if (!path.length) {
      if (value && typeof value === 'object') tree = a === 'u' ? { ...tree, ...value } : value;
    } else put(tree, path, value, a === 'u');
  }

  const lines = Object.keys(tree.data || {}).sort(byKey).map((id) => {
    const record = tree.data[id];
    const line = new Line();
    const chunks = (from) => Object.keys(from || {}).sort(byKey).flatMap((k) => from[k]?.[1] || []);
    // `content` is what a template or an earlier save started the line with.
    for (const op of [...chunks(record.content), ...chunks(record['.c'])]) if (Array.isArray(op?.[1])) line.apply(op);
    return {
      type: record.type,
      removed: Boolean(record.removed),
      column: Number(record.column?.number) || 0,
      overlapped: line.overlapped,
      raw: line.text,
    };
  }).filter((line) => !line.removed);

  return { lines, custom: tree.formatting?.custom_line_types?.list || {} };
}

/** Bold is a pair of control characters in the text; here it is a range beside it. */
function unmark(raw) {
  let text = '';
  let bold = -1;
  let dropped = false;
  const styles = [];
  const close = () => { if (bold >= 0) styles.push({ from: bold, to: text.length, kind: 'bold' }); bold = -1; };
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code === 1) { if (bold < 0) bold = text.length; }
    else if (code === 2) close();
    else if (code < 32 && ch !== '\n' && ch !== '\t') dropped = true;
    else text += ch === '\u00a0' ? ' ' : ch;
  }
  close();
  // Space at the ends belongs to the typing, not to the line.
  const lead = text.length - text.trimStart().length;
  const trimmed = text.trim();
  return {
    text: trimmed,
    styles: normalise(styles.map((s) => ({ ...s, from: s.from - lead, to: s.to - lead })), trimmed.length),
    dropped,
  };
}

/**
 * The title page is loose lines as well. A few say what they are; the rest are
 * known by what they begin with, or by where they stand.
 */
function readTitlePage(document) {
  if (!document?.h) return {};
  const title = [];
  const author = [];
  const source = [];
  const contact = [];
  const page = {};
  const lines = replay(document.h).lines
    .map((l) => ({ type: l.type, text: unmark(l.raw).text }))
    .filter((l) => l.text && !PLACEHOLDER.test(l.text));
  const titleAt = lines.findIndex((l) => l.type === 'Title');

  lines.forEach(({ type, text }, i) => {
    const [, label, rest] = text.match(/^([\p{L} -]+?)\s*:\s*(.*)$/su) || [];
    const says = (label || '').toLowerCase();
    if (type === 'Title' || i < titleAt) title.push(says === 'title' ? rest : text);
    else if (type === 'Author') author.push(text);
    else if (/\bby$/i.test(label || text)) {
      page.credit = label || text;
      if (rest) author.push(rest);
    } else if (/^(draft )?date$/.test(says)) page.draftDate = rest;
    else if (contact.length || /^(address|phone|mobile|e-?mail|contact)$/.test(says)
      || ['Address', 'Phone', 'E-mail', 'Copyright'].includes(type)) contact.push(text);
    else source.push(text);
  });

  if (title.length) page.title = title.join(' ');
  if (author.length) page.author = author.join(', ');
  if (source.length) page.source = source.join(' ');
  if (contact.length) page.contact = contact.join('\n');
  return page;
}

export function fromWriterDuet(doc, notes = []) {
  const listed = doc.f?.branch_details?.list;
  const documents = Object.keys(doc.b)
    // Its bin and its private pad come along in the file. They are not the script.
    .filter((id) => id !== 'titlePage' && doc.b[id]?.h && !doc.b[id].details?.private
      && !doc.b[id].details?.removed && !(listed?.[id]?.draft && doc.b[id].details?.name === 'Graveyard'))
    .map((id) => {
      const { lines, custom } = replay(doc.b[id].h);
      return { id, name: doc.b[id].details?.name || 'Untitled', custom, lines: lines.filter((l) => unmark(l.raw).text) };
    })
    .filter((d) => d.lines.length);
  if (!documents.length) throw new Error('this WriterDuet file has no writing in it');

  const main = documents.find((d) => d.id === '-') || documents[0];
  const others = documents.filter((d) => d !== main).map((d) => `“${d.name}”`);
  if (others.length) notes.push(`This file holds more than one document. “${main.name}” was opened; ${others.join(', ')} was not.`);

  const elements = [];
  let unprinted = 0;
  let plain = false;
  let column = 0;
  for (const line of main.lines) {
    const custom = main.custom[line.type];
    // Notes are left off WriterDuet's printed pages. Its outline lines are not.
    if ((custom?.name || line.type) === 'Note') { unprinted += 1; continue; }

    const { text, styles, dropped } = unmark(line.raw);
    plain ||= dropped;
    const type = TYPE[line.type] || TYPE[custom?.behaves_like] || 'action';
    const bracketed = type !== 'parenthetical' || text.startsWith('(');
    const el = makeElement(type, bracketed ? text : `(${text})`);
    el.styles = bracketed ? styles : styles.map((s) => ({ ...s, from: s.from + 1, to: s.to + 1 }));
    // The second of two speeches side by side carries the flag. See dual.js.
    if (type === 'character' && line.column === 2 && column === 1) el.dual = true;
    column = line.column;
    elements.push(el);
  }
  if (!elements.length) throw new Error('this WriterDuet file has notes in it, but no script');

  if (unprinted) notes.push(`${unprinted} WriterDuet note${unprinted === 1 ? '' : 's'} left out.`);
  if (plain) notes.push('Some emphasis other than bold was left out.');
  if (main.lines.some((l) => l.overlapped)) notes.push('Two people were typing in the same line at once in places, so check those lines.');

  const titlePage = readTitlePage(doc.b.titlePage);
  titlePage.title ||= doc.script_info?.script_title || '';
  return { titlePage, elements };
}
