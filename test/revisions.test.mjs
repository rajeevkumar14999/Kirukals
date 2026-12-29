/**
 * Revision marks, locked pages and moving scenes.
 *
 * These three share a test because they share a purpose: they are what a
 * script needs once other people are working from it. The thing each must
 * not do is quietly change what the page says — a mark is a note about a
 * change, a lock is a note about a page number, and moving a scene moves
 * every line of it or none.
 *
 *     node --import ./test/extensions.mjs test/revisions.test.mjs
 */
import {
  REVISIONS,
  clearMarks,
  countMarks,
  markChanged,
  nextRevision,
  revisedPages,
  toggleMark,
} from '../src/screenplay/revisions.js';
import { lockPages, paginate } from '../src/screenplay/paginate.js';
import { moveSceneBefore, sceneBlocks } from '../src/screenplay/tools.js';
import { wordAt, wordBoundary, moveRange, toWords } from '../src/screenplay/selection.js';

let failed = 0;
const ok = (c, l) => { if (!c) failed++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
const eq = (a, b, l) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, `${l}${same ? '' : `\n         got:    ${JSON.stringify(a)}\n         wanted: ${JSON.stringify(b)}`}`);
};

const el = (id, type, text) => ({ id, type, text, styles: [] });
const script = () => [
  el('h1', 'scene_heading', 'INT. KITCHEN - NIGHT'),
  el('a1', 'action', 'She puts the kettle down.'),
  el('c1', 'character', 'KAVITHA'),
  el('d1', 'dialogue', 'I told you already.'),
  el('h2', 'scene_heading', 'EXT. STREET - DAY'),
  el('a2', 'action', 'Rain.'),
];

console.log('\nwords');
{
  const line = "I told you already, don't ask.";
  eq(wordBoundary(line, 0, 1), 1, 'forward from the start of a one-letter word clears it');
  eq(wordBoundary(line, 2, 1), 6, 'forward takes the rest of the word and the space after it');
  eq(wordBoundary(line, 6, -1), 2, 'and back again lands where it started');
  eq(wordBoundary(line, 0, -1), null, 'there is nothing before the first character');
  eq(wordBoundary(line, line.length, 1), null, 'nor after the last');
  eq(wordAt(line, 4), [2, 6], 'a double-click in a word takes the whole word');
  // Tamil is written without spaces inside a word and with them between
  // words, like English, so the same rule has to hold for it.
  const tamil = 'நான் சொன்னேன் okay';
  eq(tamil.slice(...wordAt(tamil, 7)), 'சொன்னேன்', 'a double-click takes a Tamil word whole');
  eq(wordBoundary(tamil, 0, 1), 4, 'and stepping by words stops at the end of one');
  eq(wordAt("don't ask", 2), [0, 5], "an apostrophe is inside the word, not the end of it");

  const els = [el('x', 'action', 'one two three'), el('y', 'action', 'four five six')];
  const grown = toWords(els, { anchor: { id: 'x', pos: 5 }, head: { id: 'y', pos: 6 } });
  eq(grown, { anchor: { id: 'x', pos: 4 }, head: { id: 'y', pos: 9 } }, 'both ends of a selection grow out to whole words');
}

console.log('\nmoving a passage');
{
  const els = script();
  const sel = { anchor: { id: 'c1', pos: 0 }, head: { id: 'd1', pos: 19 } };

  const down = moveRange(els, sel, { id: 'a2', pos: 5 });
  eq(
    down.elements.map((e) => e.text),
    ['INT. KITCHEN - NIGHT', 'She puts the kettle down.', '', 'EXT. STREET - DAY', 'Rain.KAVITHA', 'I told you already.'],
    'a speech dragged to the end of the script arrives there whole',
  );
  eq(down.elements.length, 6, 'and nothing is lost on the way');

  const up = moveRange(els, sel, { id: 'h1', pos: 20 });
  eq(up.elements[0].text, 'INT. KITCHEN - NIGHTKAVITHA', 'dragged upwards it joins the line it was dropped on');
  eq(up.elements[1].text, 'I told you already.', 'and the rest of it follows');

  eq(moveRange(els, sel, { id: 'd1', pos: 4 }), null, 'dropping a passage inside itself is refused');
  eq(moveRange(els, sel, { id: 'c1', pos: 2 }), null, 'including on its own first line');

  const copied = moveRange(els, sel, { id: 'a2', pos: 5 }, { copy: true });
  eq(copied.elements[2].text, 'KAVITHA', 'held down, the same drag leaves the original where it was');
  eq(
    copied.elements.filter((e) => e.text.includes('I told you already.')).length,
    2,
    'and the passage is now in the script twice',
  );
}

console.log('\nrevision marks');
{
  const before = script();
  const after = before.map((e) => (e.id === 'd1' ? { ...e, text: 'I told you twice.' } : e));
  const marked = markChanged(before, after, 'blue');
  eq(marked.find((e) => e.id === 'd1').revision, 'blue', 'the line that changed is marked');
  ok(!marked.find((e) => e.id === 'a1').revision, 'the lines that did not are left alone');
  ok(marked.find((e) => e.id === 'a1') === before[1], 'and are not even rebuilt');

  eq(markChanged(before, before, 'blue'), before, 'a change that changed nothing marks nothing');
  eq(markChanged(before, after, null), after, 'with marking off, nothing is marked');

  const added = [...before, el('a3', 'action', 'She leaves.')];
  ok(markChanged(before, added, 'pink').at(-1).revision === 'pink', 'a new line counts as a change');

  const byHand = toggleMark(before, 'a1', 'blue');
  eq(byHand[1].revision, 'blue', 'a line can be marked by hand');
  ok(!('revision' in toggleMark(byHand, 'a1', 'blue')[1]), 'and unmarked again, leaving no trace');

  const mixed = toggleMark(toggleMark(before, 'a1', 'blue'), 'd1', 'pink');
  eq(countMarks(mixed).map((r) => [r.id, r.count]), [['blue', 1], ['pink', 1]], 'marks are counted by colour, in the order of the ladder');
  eq(clearMarks(mixed, 'blue').filter((e) => e.revision).length, 1, 'one colour can be cleared on its own');
  eq(clearMarks(mixed).filter((e) => e.revision).length, 0, 'or all of them at once');
  eq(clearMarks(before), before, 'clearing nothing is not an edit');

  eq(nextRevision('white'), 'blue', 'the ladder starts white, blue');
  eq(nextRevision(REVISIONS.at(-1).id), REVISIONS.at(-1).id, 'and stops at the top rather than falling off it');

  const { pageOf } = paginate(mixed);
  eq(revisedPages(mixed, pageOf), [1], 'the pages that would be reissued are the ones carrying a mark');
}

console.log('\nlocked pages');
{
  // A script long enough to run over three pages.
  const long = [];
  for (let i = 0; i < 180; i++) long.push(el(`e${i}`, 'action', `Line ${i}.`));
  const lock = lockPages(long);
  const base = paginate(long);
  ok(base.pageCount >= 3, 'the test script is long enough to have pages to lock');

  // Write a lot into the first page.
  const swollen = [...long];
  for (let i = 0; i < 40; i++) swollen.splice(3 + i, 0, el(`new${i}`, 'action', `Inserted ${i}.`));
  const after = paginate(swollen, lock);

  eq(after.labels[0], '1', 'page one is still page one');
  ok(after.labels[1].startsWith('1'), 'what overflowed it became an A-page of page one');
  eq(after.labels[1], '1A', 'named the way a production names it');
  const firstOld = after.labels[after.pages.findIndex((ids) => ids.includes(long[120].id))];
  eq(firstOld, String(lock.pageOf[long[120].id]), 'a line far below has not moved page, which is the whole point');

  const unlocked = paginate(swollen);
  ok(unlocked.labels.every((l) => /^\d+$/.test(l)), 'without a lock there are no A-pages');
  ok(unlocked.pageCount !== after.pageCount || unlocked.labels.at(-1) !== after.labels.at(-1), 'and the numbering differs, as it should');

  eq(paginate(long, lock).labels, base.labels, 'locking a script that has not changed changes no numbers');
}

console.log('\nmoving scenes');
{
  const els = script();
  eq(sceneBlocks(els).map((b) => b.id), ['h1', 'h2'], 'the script is two scenes');
  eq(sceneBlocks(els)[0].els.length, 4, 'a scene is its heading and what follows it');

  const moved = moveSceneBefore(els, 'h2', 'h1');
  eq(moved.map((e) => e.id), ['h2', 'a2', 'h1', 'a1', 'c1', 'd1'], 'a scene dragged above another takes its lines with it');
  eq(moveSceneBefore(els, 'h1', null).map((e) => e.id), ['h2', 'a2', 'h1', 'a1', 'c1', 'd1'], 'and can be dropped at the end');
  eq(moveSceneBefore(els, 'h1', 'h1'), els, 'a scene dropped on itself is not an edit');
  eq(moveSceneBefore(els, 'nope', 'h1'), els, 'nor is dragging a scene that is not there');
  eq(moveSceneBefore(els, 'h2', 'nope'), els, 'nor dropping one nowhere');

  // Matter before the first heading must survive being rearranged around.
  const withPreamble = [el('t1', 'action', 'FADE IN:'), ...els];
  eq(moveSceneBefore(withPreamble, 'h2', 'h1')[0].id, 't1', 'what sits above the first scene stays above it');
  eq(moveSceneBefore(withPreamble, 'h2', 'h1').length, 7, 'and nothing is dropped');
}

console.log(failed ? `\n${failed} failing\n` : '\nAll revision, lock and scene checks passed.\n');
process.exit(failed ? 1 : 0);
