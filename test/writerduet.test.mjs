/**
 * WriterDuet files.
 *
 * A .wdz has no script in it, only the edits that made one, so every case here
 * is a short history and the lines it should come back as. The layout was
 * worked out from real files and checked against their printed pages; the
 * writing below is invented.
 */
import { deflateRawSync } from 'node:zlib';

const { importScriptFile } = await import('../src/screenplay/import.js');

let failed = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) failed += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};

/** Edits in order, as WriterDuet keys them. */
const history = (data, edits) => {
  const h = { '-': { a: 's', l: '', v: JSON.stringify({ formatting: { custom_line_types: { list: { custom1: { name: 'Beat', behaves_like: 'Action' } } } }, settings: {}, data }) } };
  edits.forEach(([l, v, a], i) => { h[`-O${String(i).padStart(5, '0')}`] = { l, v: JSON.stringify(v), ...(a ? { a } : {}) }; });
  return h;
};
const line = (id, type) => [`data/${id}`, { type }, 'u'];
const edit = (id, op) => [`data/${id}/.c/.`, [op[1][0], [op], 0]];
const typed = (id, type, text) => [line(id, type), edit(id, ['i', [7, '', 0, text]])];
const file = (edits, more = {}, title = []) => ({
  script_info: { script_title: 'From The Info' },
  b: {
    '-': { details: { name: 'First Draft' }, h: history({ a0: { type: 'Slugline' } }, edits) },
    titlePage: { details: { name: 'Title Page' }, h: history({
      A: { type: 'Title', content: { x: [0, [['i', [0, '', 0, 'Untitled']]], 0] } },
      C: { type: 'Text', content: { x: [0, [['i', [0, '', 0, 'written by']]], 0] } },
      D: { type: 'Author', content: { x: [0, [['i', [0, '', 0, 'Author']]], 0] } },
      F: { type: 'Phone', content: { x: [0, [['i', [0, '', 0, 'Phone']]], 0] } },
    }, title) },
    ...more,
  },
});

/** Zipped the way WriterDuet zips it: one deflated entry. */
function wdz(doc) {
  const name = Buffer.from('script.json');
  const raw = Buffer.from(JSON.stringify(doc));
  const packed = deflateRawSync(raw);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + packed.length, 16);
  return new File([Buffer.concat([local, name, packed, entry, name, end])], 'Test.wdz');
}
const read = (...args) => importScriptFile(wdz(file(...args)));
const texts = (r) => r.elements.map((e) => e.text);

{
  const r = await read([
    edit('a0', ['i', [7, '', 0, 'INT. SHED - NIGHT']]),
    ...typed('c0', 'Action', 'Rain.'),
    ...typed('b0', 'Action', 'A lamp swings.'),
    ...typed('d0', 'EditDialogName', 'KAVI'),
    ...typed('e0', 'EditDialogParen', 'low'),
    ...typed('f0', 'EditDialogContent', 'நாளை வா.'),
    ...typed('g0', 'Transition', 'CUT TO:'),
    ...typed('h0', 'custom1', 'A beat.'),
  ]);
  eq(r.elements.map((e) => [e.type, e.text]), [
    ['scene_heading', 'INT. SHED - NIGHT'], ['action', 'A lamp swings.'], ['action', 'Rain.'],
    ['character', 'KAVI'], ['parenthetical', '(low)'], ['dialogue', 'நாளை வா.'], ['transition', 'CUT TO:'], ['action', 'A beat.'],
  ], 'lines come back typed, and in page order rather than typing order');
}
{
  const r = await read([
    line('b0', 'Action'),
    edit('b0', ['i', [7, '', 0, 'one two']]),
    edit('b0', ['d', [7, '7:1', 0, 4]]),
    edit('b0', ['i', [7, '7:2', 3, ' three']]),
    edit('b0', ['i', [7, '7:3', 9, '!!']]),
    edit('b0', ['u', [7, '7:4']]),
    ...typed('c0', 'Action', 'gone for good'),
    ['data/c0/removed', true],
    ...typed('d0', 'Action', 'gone and back'),
    ['data/d0/removed', true],
    ['data/d0/removed', null],
    ...typed('e0', 'Action', 'CLOSE ON'),
    ['data/e0/type', 'Shot'],
  ]);
  eq(texts(r), ['two three', 'gone and back', 'CLOSE ON'], 'deleting, undoing, removing and restoring all count');
  eq(r.elements[2].type, 'shot', 'a line changed to another type keeps the last one');
}
{
  const r = await read([
    line('b0', 'Action'),
    edit('b0', ['i', [7, '', 0, 'abc']]), edit('b0', ['i', [7, '7:1', 3, 'def']]),
    edit('b0', ['u', [7, '7:2']]), edit('b0', ['u', [7, '7:3']]), edit('b0', ['r', [7, '7:4']]),
  ]);
  eq(texts(r), ['abc'], 'two undos and a redo land in between');
}
{
  const r = await read([
    line('b0', 'Action'),
    edit('b0', ['i', [7, '', 0, 'The door.']]),
    edit('b0', ['i', [7, '7:1', 0, 'Slowly. ']]),
    edit('b0', ['i', [8, '7:1', 9, ' It opens.']]), // had not seen "Slowly."
  ]);
  eq(texts(r), ['Slowly. The door. It opens.'], 'two people in one line at once do not scramble it');
  eq(/same line at once/.test(r.notes.join()), true, 'and the writer is told to check it');
}
{
  const r = await read([...typed('b0', 'Action', ' \u0001Mood:\u0002 calm'), ...typed('c0', 'Note', 'ask Kavi'), ...typed('d0', 'Outline', 'She leaves.')]);
  eq([r.elements[0].text, r.elements[0].styles], ['Mood: calm', [{ from: 0, to: 5, kind: 'bold' }]], 'bold is kept, and its markers are not');
  eq([texts(r).length, r.notes], [2, ['1 WriterDuet note left out.']], 'a note stays out and is mentioned; an outline line prints');
}
{
  const side = (id, n) => [`data/${id}/column/number`, n];
  const r = await read([
    ...typed('b0', 'EditDialogName', 'KAVI'), side('b0', 1), ...typed('c0', 'EditDialogContent', 'Go.'), side('c0', 1),
    ...typed('d0', 'EditDialogName', 'MEENA'), side('d0', 2), ...typed('e0', 'EditDialogContent', 'Stay.'), side('e0', 2),
    ...typed('f0', 'EditDialogName', 'KAVI'), ...typed('g0', 'EditDialogContent', 'Fine.'),
  ]);
  eq(r.elements.map((e) => Boolean(e.dual)), [false, false, true, false, false, false], 'speeches side by side stay side by side');
}
{
  const plain = typed('b0', 'Action', 'x');
  eq((await read(plain)).titlePage, { credit: 'written by', title: 'From The Info' }, 'an untouched title page gives no placeholders');
  const r = await read(plain, {}, [
    edit('A', ['d', [7, '0:1', 0, 8]]), edit('A', ['i', [7, '0:1;7:1', 0, 'The Shed']]),
    edit('D', ['d', [7, '0:1', 0, 6]]), edit('D', ['i', [7, '0:1;7:1', 0, 'K. Writer']]),
    ...typed('E', 'Text', 'Language: Tamil'), ...typed('E1', 'Text', 'Date: 1.2.2026'),
    edit('F', ['i', [7, '0:1', 5, ': 555 0100']]), ...typed('G', 'Text', 'Registration 12'),
  ]);
  eq(r.titlePage, { credit: 'written by', draftDate: '1.2.2026', title: 'The Shed', author: 'K. Writer', source: 'Language: Tamil', contact: 'Phone: 555 0100\nRegistration 12' }, 'a filled one comes across whole');
}
{
  const pad = { pad: { details: { name: 'Private Pad', private: true }, h: history({}, typed('b0', 'Action', 'secret')) } };
  const two = { two: { details: { name: 'Second Draft' }, h: history({}, typed('b0', 'Action', 'other')) } };
  const r = await read(typed('b0', 'Action', 'main'), { ...pad, ...two });
  eq([texts(r), r.notes.join().includes('“Second Draft” was not'), r.notes.join().includes('Private')], [['main'], true, false], 'the first document opens and a second is mentioned');
  const empty = await read([]).catch((e) => e.message);
  eq(/^this WriterDuet file has no writing in it/.test(empty), true, 'an empty one says it is empty');
}

console.log(failed ? `\n  ${failed} FAILED` : '\n  all good');
process.exit(failed ? 1 : 0);
