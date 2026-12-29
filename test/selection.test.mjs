/**
 * Selecting, cutting and pasting across lines.
 *
 * Every check here is about a selection that crosses an element boundary,
 * because that is the case the browser cannot do for us and therefore the
 * only one that can be wrong. The failures that matter are silent ones: a
 * speech that loses its type on the way back in, emphasis left pointing at
 * characters that were deleted, a cut that eats the line after the one
 * selected.
 *
 *     node --import ./test/extensions.mjs test/selection.test.mjs
 */
import {
  insertParts,
  isEmpty,
  isMulti,
  ordered,
  partsFromText,
  rangeIn,
  removeRange,
  sliceOf,
  toText,
} from '../src/screenplay/selection.js';

let failed = 0;
const ok = (c, l) => { if (!c) failed++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
const eq = (a, b, l) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, `${l}${same ? '' : `\n         got:    ${JSON.stringify(a)}\n         wanted: ${JSON.stringify(b)}`}`);
};

const script = () => [
  { id: 'h1', type: 'scene_heading', text: 'INT. KITCHEN - NIGHT', styles: [] },
  { id: 'a1', type: 'action', text: 'She puts the kettle down.', styles: [] },
  { id: 'c1', type: 'character', text: 'KAVITHA', styles: [] },
  { id: 'd1', type: 'dialogue', text: 'I told you already.', styles: [{ from: 2, to: 6, kind: 'bold' }] },
];
const sel = (aId, aPos, hId, hPos) => ({ anchor: { id: aId, pos: aPos }, head: { id: hId, pos: hPos } });

console.log('\nreading a selection');
{
  const els = script();
  eq(ordered(els, sel('a1', 4, 'd1', 6)).a, { i: 1, pos: 4 }, 'a forward selection keeps its order');
  // Dragging upwards must give the same range as dragging down.
  eq(
    ordered(els, sel('d1', 6, 'a1', 4)),
    ordered(els, sel('a1', 4, 'd1', 6)),
    'a selection made upwards reads the same as one made downwards',
  );
  ok(isMulti(els, sel('a1', 0, 'd1', 1)), 'two lines is a selection this editor must draw');
  ok(!isMulti(els, sel('a1', 0, 'a1', 9)), 'one line is left to the browser');
  ok(isEmpty(els, sel('a1', 3, 'a1', 3)), 'a point is not a selection');
  eq(ordered(els, sel('gone', 0, 'd1', 1)), null, 'a selection pointing at a deleted line is simply nothing');
}

console.log('\nwhat each line highlights');
{
  const els = script();
  const s = sel('a1', 4, 'd1', 6);
  eq(rangeIn(els, s, 0), null, 'a line above the selection highlights nothing');
  eq(rangeIn(els, s, 1), [4, 25], 'the first line highlights from the caret to its end');
  eq(rangeIn(els, s, 2), [0, 7], 'a line in the middle highlights completely');
  eq(rangeIn(els, s, 3), [0, 6], 'the last line highlights up to the caret');
  eq(rangeIn(els, sel('a1', 0, 'c1', 0), 2), null, 'a selection ending at the start of a line does not highlight it');
}

console.log('\ncopying');
{
  const parts = sliceOf(script(), sel('a1', 4, 'd1', 6));
  eq(parts.map((p) => p.type), ['action', 'character', 'dialogue'], 'each line keeps what it is');
  eq(parts[0].text, 'puts the kettle down.', 'the first line is clipped to the selection');
  eq(parts[2].text, 'I told', 'and so is the last');
  eq(parts[2].styles, [{ from: 2, to: 6, kind: 'bold' }], 'emphasis inside the copy survives it');
  ok(toText(parts).includes('          KAVITHA'), 'as text, a cue is indented the way the page indents it');
}

console.log('\ncutting');
{
  const els = script();
  const out = removeRange(els, sel('a1', 4, 'd1', 6));
  eq(out.elements.length, 2, 'three lines become one, the heading untouched');
  eq(out.elements[1].text, 'She  you already.', 'the head and the tail join up');
  eq(
    removeRange(script(), sel('c1', 2, 'd1', 2)).elements[2].text,
    'KATOLD YOU ALREADY.',
    'the line that remains obeys its own type: a cue stays in capitals',
  );
  eq(out.elements[1].type, 'action', 'the line that remains is still what it was');
  eq(out.caret, { id: 'a1', pos: 4 }, 'the caret is where the deleted text used to start');
  eq(out.elements[0], els[0], 'nothing outside the selection is rebuilt');
  eq(
    removeRange(els, sel('d1', 0, 'd1', 0)),
    null,
    'deleting an empty selection is not an edit',
  );
  // Emphasis that pointed into the deleted half must not point at nothing.
  const kept = removeRange(script(), sel('c1', 0, 'd1', 4));
  ok(
    kept.elements[2].styles.every((s) => s.to <= kept.elements[2].text.length),
    'no emphasis is left pointing past the end of the line',
  );
  ok(removeRange(script(), sel('h1', 0, 'd1', 19)).elements.length === 1, 'selecting everything leaves one line to write in');
}

console.log('\npasting');
{
  const els = script();
  const parts = sliceOf(els, sel('c1', 0, 'd1', 19));
  const out = insertParts(els, { id: 'a1', pos: 25 }, parts);
  eq(out.elements.length, 5, 'a speech pasted in is a cue and a line, not one blob');
  eq(out.elements[1].text, 'She puts the kettle down.KAVITHA', 'the first pasted line joins the line in hand');
  eq(out.elements[2].type, 'dialogue', 'the rest arrive as the types they were copied as');
  eq(out.caret.pos, 19, 'the caret ends after what was pasted');

  const one = insertParts(script(), { id: 'd1', pos: 6 }, [{ type: 'dialogue', text: ' once', styles: [] }]);
  eq(one.elements[3].text, 'I told once you already.', 'a single pasted line goes in at the caret');
  eq(one.elements.length, 4, 'and makes no new line');
  eq(one.caret, { id: 'd1', pos: 11 }, 'with the caret after it');

  eq(insertParts(script(), { id: 'nope', pos: 0 }, parts), null, 'pasting at a caret that no longer exists does nothing');
}

console.log('\ntext from somewhere else');
{
  const parts = partsFromText('INT. CAR - DAY\nHe drives.', 'action');
  eq(parts.map((p) => p.type), ['scene_heading', 'action'], 'a pasted slugline is recognised as one');
  eq(parts[1].text, 'He drives.', 'the words themselves are left alone');
  eq(partsFromText('one line', 'dialogue')[0].type, 'dialogue', 'plain text arrives as the type it was pasted into');
}

console.log('\nthe round trip');
{
  // Copy a passage, cut it, paste it back: the script must be as it was.
  const els = script();
  const s = sel('a1', 4, 'd1', 6);
  const parts = sliceOf(els, s);
  const cut = removeRange(els, s);
  const back = insertParts(cut.elements, cut.caret, parts);
  eq(
    back.elements.map((e) => [e.type, e.text]),
    els.map((e) => [e.type, e.text]),
    'cut then paste leaves the script exactly as it was found',
  );
}

console.log(failed ? `\n${failed} failing\n` : '\nAll selection checks passed.\n');
process.exit(failed ? 1 : 0);
