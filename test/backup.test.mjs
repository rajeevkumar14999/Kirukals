import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The smallest database and folder that the real backup code will run against.
const rows = new Map([['img_1', { id: 'img_1', type: 'image/png', blob: 'picture bytes' }]]);
const later = (result) => { const r = { result }; queueMicrotask(() => r.onsuccess?.({ target: r })); return r; };
const db = {
  objectStoreNames: { contains: () => true },
  transaction: () => {
    const tx = { objectStore: () => ({ get: (id) => later(rows.get(id)) }) };
    setTimeout(() => tx.oncomplete?.(), 0);
    return tx;
  },
};
globalThis.indexedDB = { open: () => later(db) };

const files = {};
const dir = (at) => ({
  name: 'backups',
  requestPermission: async () => 'granted',
  getDirectoryHandle: async (n) => dir(`${at}${n}/`),
  getFileHandle: async (n) => ({
    createWritable: async () => ({ write: async (d) => { files[at + n] = d; }, close: async () => {} }),
  }),
});
globalThis.window = { showDirectoryPicker: async () => dir('') };

const here = path.dirname(fileURLToPath(import.meta.url));
const B = await import(pathToFileURL(path.join(here, '..', 'src', 'screenplay', 'backup.js')).href);
const ok = (c, l) => { console.log((c ? '  ok   ' : '  FAIL ') + l); if (!c) process.exitCode = 1; };

const doc = { id: 'd1', name: 'Rain', preproduction: { shots: [{ ref: 'img_1' }, { ref: 'img_gone' }] } };
ok((await B.backupDoc(doc)) === false, 'nothing is written before a folder is chosen');
await B.pickFolder();
ok((await B.backupDoc(doc)) === true, 'a backup completes');
ok(JSON.parse(files['rain-d1.json']).id === 'd1', 'the script is written');
ok(files['pictures/img_1.png'] === 'picture bytes', 'its pictures are written beside it');
ok(Object.keys(files).length === 2, 'a missing picture is skipped, not fatal');
ok(B.state().lastWrite > 0, 'and the app knows a copy exists');
