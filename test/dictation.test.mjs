/**
 * What dictation does to a script.
 *
 * Speech arrives as a string; the only question that matters is what the
 * element list looks like afterwards. It has to go in at the caret and not at
 * the end of the line, it has to leave the words alone, it must not weld
 * itself onto the word in front of it, and it must never invent a script or a
 * scene — the whole point is that it joins the document already open.
 *
 *     node --import ./test/extensions.mjs test/dictation.test.mjs
 */
import { appendSpeech, biasWords, insertSpoken, sceneFor } from '../src/screenplay/dictation.js';

let failed = 0;
const ok = (c, l) => { if (!c) failed++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
const eq = (a, b, l) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, `${l}${same ? '' : `\n         got:    ${JSON.stringify(a)}\n         wanted: ${JSON.stringify(b)}`}`);
};

const script = () => [
  { id: 's1', type: 'scene_heading', text: 'INT. KITCHEN - NIGHT', styles: [] },
  { id: 'c1', type: 'character', text: 'KAVITHA', styles: [] },
  { id: 'd1', type: 'dialogue', text: 'I told you already.', styles: [{ from: 2, to: 6, kind: 'bold' }] },
];

console.log('\nwhere the words go');
{
  const els = script();
  const r = insertSpoken(els, { id: 'd1', pos: 7 }, 'nothing at all');
  eq(r.elements[2].text, 'I told nothing at all you already.', 'at the caret, spaced on both sides');
  eq(r.caret, { id: 'd1', pos: 21 }, 'the caret ends after the spoken words');
  eq(r.elements.length, els.length, 'no line is created for a single spoken phrase');
  eq(r.elements[0], els[0], 'nothing else in the script is touched');
}

console.log('\nemphasis');
{
  eq(
    insertSpoken(script(), { id: 'd1', pos: 7 }, 'nothing').elements[2].styles,
    [{ from: 2, to: 6, kind: 'bold' }],
    'a bold word before the caret does not swallow the dictation',
  );
  eq(
    insertSpoken(script(), { id: 'd1', pos: 4 }, 'really').elements[2].styles,
    [{ from: 2, to: 13, kind: 'bold' }],
    'dictating inside a bold word extends it',
  );
}

console.log('\nthe formatting rule the keyboard uses');
{
  eq(
    insertSpoken(script(), { id: 'c1', pos: 7 }, "o'brien").elements[1].text,
    "KAVITHA O'BRIEN",
    'a character cue uppercases what is dictated into it',
  );
  eq(
    insertSpoken([{ id: 'a1', type: 'action', text: '', styles: [] }], { id: 'a1', pos: 0 }, 'INT. CAR - DAY')
      .elements[0].type,
    'scene_heading',
    'a dictated slugline becomes a scene heading, as a typed one does',
  );
}

console.log('\nseveral lines at once');
{
  const r = insertSpoken(script(), { id: 'd1', pos: 19 }, 'Line two.\nLine three.');
  eq(r.elements.length, 4, 'one new element for the second spoken line');
  eq(r.elements.map((e) => e.type), ['scene_heading', 'character', 'dialogue', 'dialogue'], 'each keeps the type dictated into');
  eq(r.elements[2].text, 'I told you already. Line two.', 'the first spoken line joins the line in hand');
  eq(r.elements[3].text, 'Line three.', 'the rest stand on their own');

  const mid = insertSpoken(script(), { id: 'd1', pos: 7 }, 'one\ntwo');
  eq(mid.elements[2].text, 'I told one', 'what was before the caret stays put');
  eq(mid.elements[3].text, 'two you already.', 'what followed it rides down to the last line');
  eq(mid.caret.pos, 3, 'and the caret sits between the two');
}

console.log('\nnothing to do');
{
  eq(insertSpoken(script(), { id: 'd1', pos: 0 }, '   '), null, 'silence changes nothing');
  eq(insertSpoken(script(), { id: 'gone', pos: 0 }, 'hello'), null, 'a caret on a deleted line changes nothing');
  eq(
    insertSpoken(script(), { id: 'd1', pos: 999 }, 'late').elements[2].text,
    'I told you already. late',
    'a caret left behind by an edit is clamped, not thrown',
  );
}

console.log('\nthe words themselves');
{
  eq(appendSpeech('Hello', 'world'), 'Hello world', 'phrases are spaced');
  eq(appendSpeech('Hello', ', again'), 'Hello, again', 'a comma hugs the word before it');
  eq(appendSpeech('', 'வணக்கம்'), 'வணக்கம்', 'Tamil arrives exactly as spoken');
  eq(
    appendSpeech('அவன் சொன்னான்', 'okay da'),
    'அவன் சொன்னான் okay da',
    'Tamil and English in one line are joined, not translated',
  );
  eq(
    insertSpoken(
      [{ id: 'd1', type: 'dialogue', text: '', styles: [] }],
      { id: 'd1', pos: 0 },
      'நான் சொன்னேன், okay da.',
    ).elements[0].text,
    'நான் சொன்னேன், okay da.',
    'a mixed sentence reaches the page character for character',
  );
}

console.log('\nwhich scene is being spoken into');
{
  eq(sceneFor(script(), 'd1'), { number: 1, id: 's1', heading: 'INT. KITCHEN - NIGHT' }, 'the heading above the line');
  eq(sceneFor(script(), 's1'), { number: 1, id: 's1', heading: 'INT. KITCHEN - NIGHT' }, 'a heading is its own scene');
  eq(sceneFor([{ id: 'a1', type: 'action', text: 'x' }], 'a1'), null, 'a line before the first heading has no scene');
}

console.log('\nthe words the recogniser is told to expect');
{
  const vocab = { names: ['KAVITHA', 'MAYA'], locations: ['COFFEE SHOP', 'MARINA BEACH'], times: ['DAY'] };
  eq(biasWords(vocab), 'KAVITHA, MAYA, COFFEE SHOP, MARINA BEACH.', 'the cast and the locations, and nothing else');
  eq(biasWords({ names: [], locations: [] }), '', 'an empty script biases nothing');
  eq(biasWords(null), '', 'no vocabulary at all is not an error');
  ok(biasWords({ names: Array.from({ length: 200 }, (_, i) => `NAME${i}`), locations: [] }).split(', ').length === 60,
    'the list is capped, so it cannot dilute itself');
}

console.log(failed ? `\n${failed} failing\n` : '\nAll dictation checks passed.\n');
process.exit(failed ? 1 : 0);
