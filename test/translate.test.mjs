/**
 * Translating a script without damaging it.
 *
 * The dangerous failures here are quiet ones: a speech that ends up under the
 * wrong character, a cue translated so that nothing refers to it any more, or
 * an original line that cannot be got back. So the checks are mostly about
 * what must *not* happen.
 *
 *     node --import ./test/extensions.mjs test/translate.test.mjs
 */
import {
  applyTranslations,
  linesToOffer,
  sceneRange,
  scenes,
} from '../src/screenplay/translate.js';

let failed = 0;
const ok = (c, l) => { if (!c) failed++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
const eq = (a, b, l) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, `${l}${same ? '' : `\n         got:    ${JSON.stringify(a)}\n         wanted: ${JSON.stringify(b)}`}`);
};

const script = () => [
  { id: 's1', type: 'scene_heading', text: 'INT. KITCHEN - NIGHT', styles: [] },
  { id: 'a1', type: 'action', text: 'She puts the kettle down.', styles: [] },
  { id: 'c1', type: 'character', text: 'KAVITHA', styles: [] },
  { id: 'p1', type: 'parenthetical', text: '(quietly)', styles: [] },
  { id: 'd1', type: 'dialogue', text: 'I told you already.', styles: [{ from: 2, to: 6, kind: 'bold' }] },
  { id: 't1', type: 'transition', text: 'CUT TO:', styles: [] },
  { id: 's2', type: 'scene_heading', text: 'EXT. BEACH - DAY', styles: [] },
  { id: 'd2', type: 'dialogue', text: 'Not here.', styles: [] },
];

console.log('\nwhat is offered');
{
  eq(
    linesToOffer(script()).map((e) => e.id),
    ['a1', 'p1', 'd1', 'd2'],
    'dialogue, action and parentheticals — and nothing else',
  );
  const types = new Set(linesToOffer(script()).map((e) => e.type));
  ok(!types.has('scene_heading'), 'a slugline is never offered: it is a technical instruction');
  ok(!types.has('character'), 'a cue is never offered: translating it orphans its speeches');
  ok(!types.has('transition'), 'a transition is never offered');
  eq(
    linesToOffer([{ id: 'x', type: 'dialogue', text: '   ', styles: [] }]),
    [],
    'a blank line is not worth a request',
  );
}

console.log('\nscenes');
{
  eq(scenes(script()).map((s) => s.number), [1, 2], 'scenes are numbered as the scene list numbers them');
  eq(
    sceneRange(script(), 's1').map((e) => e.id),
    ['s1', 'a1', 'c1', 'p1', 'd1', 't1'],
    'a scene runs from its heading to the next one',
  );
  eq(sceneRange(script(), 's2').map((e) => e.id), ['s2', 'd2'], 'the last scene runs to the end');
  eq(sceneRange(script(), 'nope').length, 8, 'an unknown scene falls back to the whole script');
}

console.log('\nputting translations back');
{
  const out = applyTranslations(script(), new Map([['d1', 'நான் ஏற்கனவே சொன்னேன்.']]));
  eq(out[4].text, 'நான் ஏற்கனவே சொன்னேன்.', 'the chosen line is translated');
  eq(out[4].alts, ['I told you already.'], 'the original is kept as an alternate, one click away');
  eq(out[4].styles, [], 'emphasis is dropped: the characters it pointed at are gone');
  eq(out[1], script()[1], 'a line nobody chose is untouched, object and all');
  eq(out.length, 8, 'no line is added or lost');
  eq(out.map((e) => e.type), script().map((e) => e.type), 'no element changes what it is');
}

console.log('\nrefusing to do harm');
{
  const els = script();
  eq(
    applyTranslations(els, new Map([['d1', '   ']]))[4].text,
    'I told you already.',
    'an empty translation is ignored rather than emptying the line',
  );
  eq(
    applyTranslations(els, new Map([['d1', 'I told you already.']]))[4].alts,
    undefined,
    'a translation identical to the original adds no pointless alternate',
  );
  eq(applyTranslations(els, new Map())[4], els[4], 'translating nothing changes nothing');

  // An existing alternate must survive: the writer put it there.
  const withAlt = els.map((e) => (e.id === 'd1' ? { ...e, alts: ['An older line.'] } : e));
  eq(
    applyTranslations(withAlt, new Map([['d1', 'புதிய வரி.']]))[4].alts,
    ['An older line.', 'I told you already.'],
    'an alternate the writer already had is kept, and the original joins it',
  );
}

console.log('\nthe uppercase rule still applies');
{
  const els = [{ id: 'c1', type: 'character', text: 'KAVITHA', styles: [] }];
  eq(
    applyTranslations(els, new Map([['c1', 'kavitha']]))[0].text,
    'KAVITHA',
    'were a cue ever translated, it would still be a cue',
  );
}

console.log(failed ? `\n${failed} failing\n` : '\nAll translation checks passed.\n');
process.exit(failed ? 1 : 0);
