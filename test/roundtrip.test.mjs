/** A script written out as a backup and imported again: all of it, or only its words? */
import { importScriptFile } from '../src/screenplay/import.js';

let failed = 0;
const eq = (got, wanted, label) => {
  const pass = JSON.stringify(got) === JSON.stringify(wanted);
  if (!pass) failed += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${label}${pass ? '' : `\n         got:    ${JSON.stringify(got)}\n         wanted: ${JSON.stringify(wanted)}`}`);
};

const elements = [
  { id: 's', type: 'scene_heading', text: 'INT. SHED - NIGHT', styles: [] },
  { id: 'd', type: 'dialogue', text: 'Go now.', styles: [{ from: 0, to: 2, kind: 'bold' }], comments: [{ id: 'c', author: 'P', body: 'Hold', at: 1 }], tags: [{ cat: 'Props', label: 'lamp' }] },
];
const kept = { pad: 'mine', pins: ['s'], preproduction: { shots: { s: { list: [] } } } };
const read = (doc) => importScriptFile(new File([JSON.stringify(doc)], 'shed.json'));

const back = await read({ id: 'x', name: 'Shed', createdAt: 1, updatedAt: 2, titlePage: { title: 'Shed' }, elements, ...kept });
eq(back.elements, elements, 'every line comes back with its id, emphasis, comments and tags');
eq([back.titlePage, back.rest], [{ title: 'Shed' }, kept], 'and everything kept beside the lines, but not the old identity');

const odd = await read({ elements: [{ type: 'nonsense', text: 'Still here.' }] });
eq([odd.elements[0].type, odd.elements[0].text, Boolean(odd.elements[0].id)], ['action', 'Still here.', true], 'a line of no known kind is kept as action');

process.exit(failed ? 1 : 0);
