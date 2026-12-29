/**
 * One drawing for each card on the front page, 100 across, doing what the tool
 * does. They are made like the ones in doodles.mjs, coloured by their group
 * (--wash), and each has a part or two that keeps moving:
 *
 *   ink    lines that write themselves, one after another
 *   pop    things that appear one after another
 *   fall   something that arrives from `--from` and stays a while
 *   nudge  something that goes to `--to` and comes back
 *
 * site.css has the motion. Without it every drawing is simply finished.
 */
import { fill, group, pen, ring } from './doodles.mjs';

const each = (list, make) => list.map(make).join('');
const move = (kind, style, ...parts) => `<g class="${kind}" style="${style}">${parts.join('')}</g>`;
const box = (x, y, w, h) => `M${x} ${y + 1}C${x + w * 0.3} ${y - 1} ${x + w * 0.7} ${y} ${x + w} ${y - 1}C${x + w + 1} ${y + h * 0.3} ${x + w} ${y + h * 0.7} ${x + w + 1} ${y + h}C${x + w * 0.6} ${y + h + 1} ${x + w * 0.3} ${y + h} ${x - 1} ${y + h + 1}C${x} ${y + h * 0.6} ${x - 1} ${y + h * 0.3} ${x} ${y + 1}Z`;
const wash = (d, x = 3, y = 4, at = 0.3) => `<g transform="translate(${x} ${y})">${fill(d, 'wash', at)}</g>`;
/** A white thing with its colour slipping out from under it. */
const sheet = (d, at = 0) => wash(d, 4, 5, at + 0.4) + fill(d, 'paper', at) + pen(d, at, 0.7);
/** A coloured thing, the colour a little off the lines. */
const solid = (d, at = 0) => fill(d, 'paper', at) + wash(d, 2, 3, at + 0.4) + pen(d, at, 0.7);
const thin = ';stroke-width:2.6';
const ink = (lines, colour = 'hue') => group('ink', ...lines.map((d, i) => pen(d, 0, 0.3, `;--n:${i};stroke:var(--${colour})`)));
const pop = (n, ...parts) => move('pop', `--n:${n}`, ...parts);

const CARDS = {
  // The pencil writes the page.
  script: [
    sheet(box(20, 10, 52, 78)), ink(['M29 24H52', 'M29 36H63', 'M29 45H58', 'M38 57H54', 'M34 67H60']),
    group('jot', fill('M58 78L62 66L84 40L93 48L70 73Z', 'paper', 0.4), fill('M62 66L84 40L93 48L70 73Z', 'amber', 0.5), pen('M58 78L62 66L84 40C88 38 95 44 93 48L70 73L58 78ZM62 66L70 73M80 45L89 53', 0.4, 0.6, thin))],
  // The top leaf turns over.
  notepad: [
    sheet(box(18, 20, 60, 68)), each(['M28 40H64', 'M28 52H68', 'M28 64H58', 'M28 76H62'], (d, i) => pen(d, 0.5 + i * 0.1, 0.2, thin)),
    group('leaf', fill(box(18, 20, 60, 68), 'paper', 0), pen(box(18, 20, 60, 68), 0, 0.1), ink(['M28 40H60', 'M28 52H66', 'M28 64H50'])),
    each([28, 41, 54, 67], (x, i) => pen(`M${x} 27C${x - 6} 22 ${x - 5} 11 ${x} 11C${x + 5} 11 ${x + 5} 20 ${x + 1} 26`, 0.6 + i * 0.1, 0.2, thin))],
  // A title, and the light finds it.
  title: [
    sheet(box(22, 8, 56, 82)),
    move('glow', '', fill('M33 28H67V43H33Z', 'wash', 0.5)), '<text x="50" y="40.5" text-anchor="middle">TITLE</text>',
    ink(['M46 52H55', 'M38 60H62', 'M30 80H42', 'M58 80H70']),
    pop(1, pen('M84 14L88 8M90 22L97 21M12 18L6 13', 0, 0.1, ';stroke:var(--hue)'))],
  // Three scripts in one hand, fanned out and gathered.
  project: [
    move('fan', '--to:rotate(-20deg) translate(-9px,0)', sheet(box(28, 20, 44, 62), 0.4)), move('fan', '--to:rotate(20deg) translate(9px,0)', sheet(box(28, 20, 44, 62), 0.2)),
    sheet(box(28, 20, 44, 62)), each(['M37 34H55', 'M37 45H63', 'M37 54H60', 'M43 66H57'], (d, i) => pen(d, 0.6 + i * 0.1, 0.2, thin))],
  // A page drops into the tray.
  import: [
    pen('M22 54L12 66M78 54L88 66', 0.3, 0.3),
    move('fall', '--from:translate(0,-34px)', sheet(box(32, 14, 36, 52), 0.2), each(['M40 26H54', 'M40 36H60', 'M40 45H57'], (d, i) => pen(d, 0.5 + i * 0.1, 0.2, thin))),
    solid('M12 62H34C36 74 64 74 66 62H88C89 72 89 80 88 89C62 91 38 91 12 89C11 80 11 72 12 62Z', 0.1)],
  // The printer hands over a page.
  pdf: [
    fill(box(30, 10, 40, 28), 'paper', 0), pen(box(30, 10, 40, 28), 0.3, 0.4),
    solid(box(12, 34, 76, 36)), fill(ring(77, 45, 3), 'paper', 0.6), pen(ring(77, 45, 3), 0.6, 0.2, thin), pen('M24 60H76', 0.6, 0.3),
    '<svg x="0" y="60" width="100" height="40" viewBox="0 60 100 40" overflow="hidden">', move('fall', '--from:translate(0,-40px)', fill(box(30, 56, 40, 36), 'paper', 0), pen(box(30, 56, 40, 36), 0.2, 0.4), each(['M38 70H52', 'M38 78H62', 'M38 85H58'], (d, i) => pen(d, 0.4 + i * 0.1, 0.2, ';stroke:var(--hue);stroke-width:2.6'))), '</svg>'],
  // Off it goes, folded into a plane.
  export: [
    group('trail', pen('M6 84C20 92 34 84 30 74S16 74 24 84 42 78 48 62', 0, 0.6, ';stroke:var(--hue)')),
    group('plane', fill('M20 42L92 12L68 78L48 58Z', 'paper', 0), fill('M92 12L68 78L48 58Z', 'wash', 0.4), pen('M20 42L92 12L68 78L48 58L20 42ZM48 58L92 12M48 58L46 80L57 67', 0, 0.9))],
  // Every save, one more copy in the folder.
  backup: [
    pen('M10 32C10 26 11 23 14 22H34L42 31H86C90 32 90 36 90 40', 0, 0.5),
    move('nudge', '--to:translate(0,-15px)', sheet(box(30, 24, 40, 46), 0.2), each(['M38 32H52', 'M38 40H61'], (d, i) => pen(d, 0.5 + i * 0.1, 0.2, thin))),
    solid('M6 44C34 42 66 42 94 44C93 60 91 74 88 88C62 90 38 90 12 88C9 74 7 60 6 44Z', 0.1),
    group('round', pen('M38 66C38 54 54 50 60 59M61 51V60H52M62 67C62 79 46 82 40 74M39 82V73H48', 0.8, 0.6))],
  // A line is marked, and somebody has something to say about it.
  comments: [
    sheet(box(10, 26, 52, 64)), group('marker', pen('M20 57H50', 0, 0.4, ';stroke:var(--mark);stroke-width:11')), each(['M20 44H42', 'M20 57H50', 'M20 68H46', 'M20 78H40'], (d, i) => pen(d, 0.4 + i * 0.1, 0.2, thin)),
    pop(1, solid('M46 10C62 7 78 7 90 10C94 18 94 28 91 36C82 39 74 39 66 39L55 50L55 39L46 37C42 28 42 18 46 10Z'), group('dots', ...[56, 68, 80].map((x, i) => pen(`M${x} 23V24`, 0, 0.1, `;--n:${i};stroke-width:6`))))],
  // One line goes, another comes, and the margin says so.
  revisions: [
    sheet(box(18, 10, 60, 80)), each(['M28 25H58', 'M28 38H60', 'M28 64H56', 'M28 76H48'], (d, i) => pen(d, 0.4 + i * 0.1, 0.2, thin)),
    group('ink', pen('M24 40C34 34 48 43 64 36', 0, 0.3, ';--n:0;stroke:var(--hue)'), pen('M28 51H58', 0, 0.3, ';--n:3;stroke:var(--files)')),
    pop(6, pen('M70 45V57M65 48L75 54M75 48L65 54', 0, 0.1, ';stroke:var(--hue)')), pop(8, solid('M66 70H92V90H66Z'), pen('M72 70C70 56 88 56 86 70', 0, 0.1))],
  // Bars grow; the glass goes along them.
  analysis: [
    pen('M10 12C9 38 9 64 11 88C38 89 64 89 92 88', 0, 0.6),
    each([[20, 52, 34], [38, 30, 56], [56, 42, 44], [74, 20, 66]], ([x, y, h], i) => move('grow', `--n:${i}`, solid(box(x, y, 12, h)))),
    group('look', fill(ring(34, 34, 15), 'glass', 0.5), pen(ring(34, 34, 15), 0.5, 0.5), pen('M45 45L58 59', 0.9, 0.2, ';stroke-width:6'))],
  // Stamped across the page.
  watermark: [
    sheet(box(20, 26, 58, 66)), each(['M30 40H56', 'M30 51H68', 'M30 62H62', 'M30 73H66', 'M30 83H50'], (d, i) => pen(d, 0.4 + i * 0.1, 0.2, thin)),
    group('mark', `<g transform="rotate(-22 49 62)">${pen(box(25, 52, 48, 19), 0, 0.1, ';stroke:var(--hue)')}<text x="49" y="66.5" text-anchor="middle">DRAFT</text></g>`),
    group('stamp', solid('M34 40H66V50H34Z'), solid('M44 40C47 32 47 26 42 20C40 8 60 8 58 20C53 26 53 32 56 40Z'))],
  // The pin tries one place, then another.
  locations: [
    sheet('M8 42L34 32L64 42L92 32V80L64 90L34 80L8 90Z'), pen('M34 32V80M64 42V90', 0.6, 0.3, thin),
    ink(['M14 74C24 62 34 72 46 64S68 72 86 50']),
    group('pin', solid('M50 62C42 48 34 40 34 27C34 16 42 9 50 9C59 9 67 16 67 27C67 40 58 48 50 62Z', 0.2), fill(ring(50, 27, 6), 'paper', 0.6), pen(ring(50, 27, 6), 0.6, 0.2))],
  // Laughing and crying.
  people: [
    move('nudge', '--to:rotate(9deg) translate(3px,4px)', sheet('M48 32C62 38 78 36 92 28C96 52 90 76 72 88C54 80 46 58 48 32Z', 0.3), pen('M57 50C60 46 65 46 67 50M77 48C79 44 84 43 87 46M64 74C66 64 76 62 82 69', 0.8, 0.5)),
    move('nudge', '--to:rotate(-9deg) translate(-3px,-4px)', solid('M8 14C22 22 40 22 54 12C60 38 54 62 36 74C18 66 6 42 8 14Z'), pen('M17 34C20 29 26 29 28 34M37 33C39 28 45 27 48 31', 0.6, 0.3), fill('M20 48C28 53 40 52 47 45C46 60 25 64 20 48Z', 'paper', 0.6), pen('M20 48C28 53 40 52 47 45C46 60 25 64 20 48Z', 0.7, 0.3))],
  // On the rail, still swinging.
  costumes: [
    pen('M8 12C36 10 64 11 92 12', 0, 0.4),
    group('swing', pen('M50 30V24C58 22 57 12 50 13C46 14 45 17 46 19', 0.2, 0.4), pen('M50 30L28 42M50 30L72 42', 0.4, 0.3),
      solid('M34 38C38 46 44 48 50 48C56 48 62 46 66 38L74 46C70 54 66 58 64 62C70 72 76 82 80 91C60 95 40 95 20 91C24 82 30 72 36 62C34 58 30 54 26 46Z', 0.2), pen('M36 62C46 65 54 65 64 62', 0.8, 0.2),
      each([[40, 76], [54, 72], [66, 82], [50, 86], [32, 86]], ([x, y], i) => pop(i, pen(`M${x} ${y}V${y + 0.5}`, 0, 0.1, ';stroke:var(--hue);stroke-width:6'))))],
  // Wide, then close.
  shots: [
    fill(box(8, 18, 84, 64), 'paper', 0), fill('M9 64C36 58 64 58 91 64V81H9Z', 'wash', 0.4), pen(box(8, 18, 84, 64), 0, 0.8), pen('M9 64C36 58 64 58 91 64', 0.5, 0.3, thin),
    fill('M38 74C37 58 42 52 50 52C58 52 63 58 62 74Z', 'paper', 0.4), pen('M38 74C37 58 42 52 50 52C58 52 63 58 62 74', 0.6, 0.4), fill(ring(50, 41, 9), 'paper', 0.4), pen(ring(50, 41, 9), 0.6, 0.3),
    group('frame', pen('M16 36V26H27M73 26H84V36M84 64V74H73M27 74H16V64', 0.9, 0.4, ';stroke:var(--review)')), group('rec', pen('M80 10V10.5', 0, 0.1, ';stroke:var(--review);stroke-width:8'))],
  // Day after day, ticked off.
  plan: [
    sheet(box(12, 18, 74, 70)), fill('M13 19H85V36H13Z', 'wash', 0.4), pen('M12 36C36 35 62 36 86 35', 0.5, 0.3), pen('M30 25V11M67 25V11', 0.6, 0.2), pen('M37 36V88M61 36V88M12 62H86', 0.7, 0.4, ';stroke-width:2'),
    ink(['M18 49L23 54L32 43', 'M43 49L48 54L57 43', 'M67 49L72 54L81 43', 'M18 75L23 80L32 69', 'M43 75L48 80L57 69']), pop(6, pen('M69 70L79 81M79 70L69 81', 0, 0.1, ';stroke:var(--review)'))],
  // Coin on coin.
  budget: [
    ...[[34, 80, 0], [34, 69, 1], [34, 58, 2], [70, 80, 1], [70, 69, 3], [34, 47, 4]].map(([x, y, n]) => move('fall', `--from:translate(0,-60px);--n:${n}`,
      solid(`M${x - 19} ${y - 4}C${x - 18} ${y - 12} ${x + 18} ${y - 12} ${x + 19} ${y - 4}V${y + 5}C${x + 17} ${y + 13} ${x - 17} ${y + 13} ${x - 19} ${y + 5}Z`), pen(`M${x - 19} ${y - 4}C${x - 17} ${y + 4} ${x + 17} ${y + 4} ${x + 19} ${y - 4}`, 0.3, 0.2, thin))),
    pop(6, pen('M65 14H87M65 23H87M66 14C82 12 82 32 66 32L82 49', 0, 0.1, ';stroke:var(--hue)'))],
  // The slides go by.
  deck: [
    pen('M34 72L24 94M66 72L76 94M50 72V86', 0.5, 0.4), pen('M50 14V6', 0.6, 0.1), sheet(box(10, 14, 80, 56)),
    group('slide', fill('M22 60L40 34L52 50L62 40L78 60Z', 'wash', 0.4), pen('M22 60L40 34L52 50L62 40L78 60Z', 0.5, 0.5, thin), pen(ring(66, 28, 5), 0.8, 0.2, thin)),
    group('slide slide--b', solid('M26 46H36V60H26Z'), solid('M45 36H55V60H45Z'), solid('M64 26H74V60H64Z')),
    group('slide slide--c', solid('M50 21L55 35L70 36L58 45L63 60L50 51L37 60L42 45L30 36L45 35Z'))],
};

/** The drawing for a tool, by its icon's name. `late` is when it starts, in seconds. */
export const card = (name, late) => {
  if (!CARDS[name]) throw new Error(`No drawing for ${name}.`);
  return `<span class="art" style="--late:${late}s" aria-hidden="true"><svg viewBox="0 0 100 100">${CARDS[name].join('')}</svg></span>`;
};
