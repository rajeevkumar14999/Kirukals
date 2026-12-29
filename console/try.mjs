/**
 * Runs the console on this computer, with made-up people: npm run console
 * Sign in with owner@example.com and try-the-console. They work only here.
 * Everything it stores is in console/.wrangler, and nothing goes online.
 */
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const options = { cwd: here, stdio: 'inherit', shell: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } };
const now = Math.floor(Date.now() / 1000), DAY = 86400;
const dayOf = (s) => new Date((s + 330 * 60) * 1000).toISOString().slice(0, 10);
let seed = 7;
const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const first = ['Asha', 'Ben', 'Chitra', 'Dev', 'Esther', 'Farid', 'Gita', 'Hari', 'Isha', 'Jonas', 'Kavya', 'Leela'];
const last = ['Iyer', 'Thomas', 'Menon', 'Rao', 'Khan', 'Das', 'Pillai', 'Nair'];
const sql = ['DELETE FROM accounts;', 'DELETE FROM computers;', 'DELETE FROM downloads;'];
for (let i = 0; i < 64; i += 1) {
  const a = first[i % first.length], b = last[(i * 5) % last.length], joined = Math.floor(now - chance() * 29 * DAY), used = Math.floor(joined + chance() * (now - joined));
  const email = `${a}.${b}${i}@example.com`.toLowerCase(), came = i % 7 > 0;
  sql.push(`INSERT INTO accounts VALUES ('${email}', '${a} ${b}', 'none', 'none', 1, ${joined}, ${came ? joined + 60 : 'NULL'});`);
  // Every ninth person signs in on a second computer too, and every seventh never downloaded it.
  for (let pc = 0; came && pc < (i % 9 ? 1 : 2); pc += 1) sql.push(`INSERT INTO computers VALUES ('${email}', 'made-up-${pc}', '${chance() < 0.7 ? '1.10.11' : '1.10.10'}', ${used});`);
}
const visits = {};
let old = 0, fresh = 0;
for (let i = 29; i >= 0; i -= 1) {
  const day = dayOf(now - i * DAY);
  visits[day] = Math.round(20 + chance() * 50 + (29 - i));
  old += Math.round(chance() * (i > 12 ? 9 : 2));
  sql.push(`INSERT INTO downloads VALUES ('${day}', '1.10.10', ${old});`);
  if (i <= 12) { fresh += Math.round(2 + chance() * 9); sql.push(`INSERT INTO downloads VALUES ('${day}', '1.10.11', ${fresh});`); }
}
writeFileSync(`${here}.made-up.local`, sql.join('\n'));
writeFileSync(`${here}.dev.vars`, `OWNER_EMAIL=owner@example.com\nOWNER_PASSWORD=try-the-console\nDEMO_VISITS='${JSON.stringify(visits)}'\n`);

for (const step of ['migrations apply kirukals-console --local', 'execute kirukals-console --local --yes --file .made-up.local']) {
  if (spawnSync(`npx --yes wrangler@4 d1 ${step}`, options).status) process.exit(1);
}
spawn(`npx --yes wrangler@4 dev --ip 127.0.0.1 --port ${process.env.PORT || 5495} --show-interactive-dev-session=false`, options).on('exit', (code) => process.exit(code ?? 0));
