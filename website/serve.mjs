/** Serves dist-site/ the way the real host will, to look at before uploading. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LOCAL } from './security.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist-site');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', yml: 'text/yaml', webmanifest: 'application/manifest+json', xml: 'application/xml', txt: 'text/plain' };

http.createServer((req, res) => {
  const asked = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let at = path.join(ROOT, asked);
  if (!at.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  const folder = fs.existsSync(at) && fs.statSync(at).isDirectory();
  if (folder && !asked.endsWith('/')) { res.writeHead(301, { Location: `${asked}/` }).end(); return; }
  if (folder) at = path.join(at, 'index.html');
  const found = fs.existsSync(at);
  if (!found) at = path.join(ROOT, '404.html');
  res.writeHead(found ? 200 : 404, { ...LOCAL, 'Content-Type': TYPES[path.extname(at).slice(1)] || 'application/octet-stream', 'Content-Length': fs.statSync(at).size, 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(at).pipe(res);
}).listen(Number(process.env.PORT) || 5490);
