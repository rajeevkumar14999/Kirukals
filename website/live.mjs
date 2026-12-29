/**
 * The first picture on the front page, acting out its own caption: a line is
 * highlighted, the notepad is opened and the notes are typed.
 *
 * It is two real screenshots, 1899 across: page.jpg is the editor with the
 * green taken off, pad.jpg the open notepad. Everything is placed in the
 * pixels of that screenshot (--u in site.css is one of them). The letters are
 * already in pad.jpg; a white cover slides off them one letter at a time.
 *
 * Without site.js, or for someone who asks for less motion, it is the finished
 * picture. Take new screenshots and these numbers have to be measured again.
 */
const at = (x, y, w, h) => `--x:${x};--y:${y};--w:${w};--h:${h}`;

// Where each typed line is on the pad, how many letters, and when it starts.
const LETTER = 11.54, SPEED = 0.034;
const LINES = [[183, 15], [243, 42], [274, 34], [304, 36], [365, 48]];
let start = 5.1;
const typed = LINES.map(([y, letters]) => {
  const takes = letters * SPEED;
  const line = `<span class="live__line" style="${at(22, y - 15, Math.ceil(letters * LETTER) + 4, 30)};--at:${start.toFixed(2)}s;--for:${takes.toFixed(2)}s;--letters:${letters}"></span>`;
  start += takes + 0.3;
  return line;
}).join('');

export const live = `<div class="live" style="--end:${start.toFixed(2)}s">
    <img src="/img/page.jpg" width="1899" height="954" loading="lazy" alt="The Kirukals editor with a green highlight on a line of the script, and a notepad with notes floating over the page">
    <span class="live__mark" style="${at(1223, 883, 447, 27)};--at:1.1s;--for:1.1s"></span><span class="live__mark" style="${at(821, 907, 129, 27)};--at:2.25s;--for:.4s"></span>
    <span class="live__ring" style="${at(1704, 15, 48, 48)}"></span>
    <span class="live__pad" style="${at(1224, 180, 630, 570)}"><img src="/img/pad.jpg" width="630" height="570" loading="lazy" alt="">${typed}<span class="live__count" style="${at(14, 536, 185, 32)}"></span></span>
    <svg class="live__hand" viewBox="0 0 24 32" aria-hidden="true"><path d="M2 2v23l6-5 4 9 5-2-4-9h8z"/></svg>
  </div>`;
