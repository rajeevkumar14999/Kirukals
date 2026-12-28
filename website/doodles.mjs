/**
 * The drawings on the front page. Each is a few pen strokes that draw
 * themselves in order, with loose colour underneath, and then one small thing
 * that keeps moving. site.css has the motion; without it, or for someone who
 * asks for less motion, they are simply finished drawings.
 *
 *   fill(d, colour, at)   colour, appearing `at` seconds in
 *   pen(d, at, for)       a stroke, drawn from `at`, taking `for` seconds
 */
const fill = (d, colour, at = 0.7) => `<path class="ink-fill" style="--at:${at}s;fill:var(--${colour})" d="${d}"/>`;
const pen = (d, at = 0, takes = 0.6, more = '') => `<path class="pen" pathLength="1" style="--at:${at}s;--for:${takes}s${more}" d="${d}"/>`;
const group = (name, ...parts) => `<g class="${name}">${parts.join('')}</g>`;
const ring = (x, y, r) => `M${x - r} ${y + 1}C${x - r} ${y - r * 0.6} ${x - r * 0.5} ${y - r} ${x + 1} ${y - r}C${x + r * 0.6} ${y - r} ${x + r} ${y - r * 0.5} ${x + r} ${y}C${x + r} ${y + r * 0.6} ${x + r * 0.5} ${y + r} ${x} ${y + r}C${x - r * 0.6} ${y + r} ${x - r} ${y + r * 0.5} ${x - r + 1} ${y - 3}`;

const ART = {
  bulb: [160,
    fill('M46 66C44 40 64 26 86 28C110 30 124 48 120 70C117 88 106 94 104 108L70 110C66 94 48 88 46 66Z', 'amber'),
    pen('M61 105C59 92 44 85 44 62C44 40 60 26 80 26C101 26 117 41 116 63C115 84 101 91 99 104', 0, 0.9),
    pen('M61 112C74 115 88 114 100 111', 0.8, 0.2), pen('M63 121C74 124 87 124 97 120', 0.9, 0.2), pen('M72 130C77 136 84 136 88 129', 1, 0.2),
    pen('M71 103C70 86 60 76 66 69C72 64 75 74 80 74C85 74 89 63 94 69C99 77 90 86 90 102', 0.7, 0.5),
    group('rays', ...['M80 14V3', 'M36 29L27 20', 'M124 28L133 19', 'M27 65H14', 'M133 64H146'].map((d, i) => pen(d, 1.1 + i * 0.07, 0.2)))],
  page: [160,
    fill('M44 26C70 23 98 24 114 26L136 49C138 84 137 118 135 149C104 151 72 150 43 149C42 108 42 66 44 26Z', 'sky', 0.8),
    fill('M36 18C62 16 92 17 108 18L130 42C131 78 130 112 129 142C98 144 66 143 36 142C35 100 35 58 36 18Z', 'paper', 0),
    pen('M108 18C92 17 62 16 36 18C35 58 35 100 36 142C66 143 98 144 129 142C130 112 131 78 130 42L108 18C109 27 108 35 109 42C116 43 122 42 129 42', 0, 1.1),
    group('writing', ...['M50 46H88', 'M50 62H112', 'M50 74H102', 'M68 91H96', 'M58 103H108', 'M58 115H92', 'M50 130H84'].map((d, i) => pen(d, 1 + i * 0.22, 0.3, `;--n:${i}`)))],
  tea: [160,
    fill('M55 76C74 82 98 82 116 75C113 98 110 120 107 139C92 144 74 144 62 139C59 118 57 98 55 76Z', 'amber'),
    pen('M48 56C52 86 54 114 58 138C72 143 90 143 103 138C107 112 110 84 114 56', 0, 0.8),
    pen('M48 56C50 47 112 46 114 56C112 65 51 65 48 55', 0.6, 0.4), pen('M51 74C70 80 94 80 111 73', 0.9, 0.3),
    group('steam', ...['M66 40C59 31 74 24 66 12', 'M82 38C75 28 90 20 82 6', 'M98 40C91 31 106 24 98 12'].map((d, i) => pen(d, 1.1 + i * 0.12, 0.4, `;--n:${i}`)))],
  clapper: [160,
    fill('M31 74C66 71 110 72 145 74C146 98 145 124 144 146C108 149 68 148 32 146C30 120 30 98 31 74Z', 'rose'),
    pen('M24 54C60 52 104 53 138 54C139 84 138 114 137 138C100 140 60 139 25 138C23 110 23 82 24 54Z', 0, 1),
    pen('M24 70C60 68 104 69 138 70', 0.8, 0.3), pen('M44 54L34 69', 1, 0.1), pen('M68 53L58 69', 1.05, 0.1), pen('M92 53L82 69', 1.1, 0.1), pen('M116 54L106 69', 1.15, 0.1),
    pen('M38 88H82', 1.1, 0.2), pen('M38 104H72', 1.2, 0.2), pen('M38 120H78', 1.3, 0.2), pen('M106 96L117 88C116 100 116 112 117 123M106 124H128', 1.3, 0.4),
    group('clap', fill('M24 34C60 31 104 32 138 34L138 50C100 51 60 51 24 51Z', 'paper', 0), pen('M24 50C23 45 23 39 24 34C60 31 104 32 138 34C139 40 138 46 138 50C100 52 60 51 24 50Z', 0.5, 0.7),
      ...[40, 64, 88, 112].map((x, i) => pen(`M${x - 6} 34L${x + 5} 50`, 1.1 + i * 0.05, 0.1)))],
  camera: [160,
    fill('M48 66C76 63 106 64 132 66C133 82 132 98 131 112C104 114 76 113 49 112C47 96 47 82 48 66Z', 'leaf'),
    pen('M42 60C70 58 100 59 126 60C127 76 126 92 125 105C98 107 70 106 43 105C41 90 41 74 42 60Z', 0, 0.8),
    pen('M42 72L20 62C19 76 19 90 20 102L42 92', 0.7, 0.4),
    pen('M70 106C62 122 54 138 48 154', 1, 0.25), pen('M84 106C85 122 84 138 85 155', 1.1, 0.25), pen('M97 106C106 122 113 138 119 153', 1.2, 0.25),
    group('reel', pen(ring(64, 36, 21), 0.8, 0.5), ...[[64, 25], [54, 43], [74, 43]].map(([x, y], i) => pen(ring(x, y, 5), 1.2 + i * 0.1, 0.2))),
    group('reel reel--b', pen(ring(106, 38, 19), 1, 0.5), ...[[106, 28], [97, 44], [115, 44]].map(([x, y], i) => pen(ring(x, y, 4.5), 1.4 + i * 0.1, 0.2))),
    pen('M106 74L114 74M106 84L114 84', 1.3, 0.2)],
  horn: [160,
    fill('M50 70C80 64 102 50 122 34C126 66 126 98 122 130C102 116 80 104 50 100C40 100 34 94 34 85C34 76 40 70 50 70Z', 'violet'),
    pen('M44 64C74 58 96 44 116 28C120 60 120 92 116 124C96 110 74 98 44 94C34 94 28 88 28 79C28 70 34 64 44 64C46 74 46 84 44 94', 0, 1.1),
    pen('M52 96C54 110 58 124 62 134C68 137 74 135 77 131C73 120 70 110 69 101', 0.9, 0.4),
    group('shout', pen('M128 62C135 71 135 82 128 91', 1.2, 0.2, ';--n:0'), pen('M137 50C150 66 150 88 137 104', 1.3, 0.3, ';--n:1'), pen('M147 39C165 61 165 94 147 116', 1.4, 0.3, ';--n:2'))],
  star: [44, fill('M23 7L31 36L6 18L38 18L14 38Z', 'amber', 0.6), pen('M20 4L29 36L4 15L38 15L11 37L20 4', 0, 0.8)],
  spring: [64, pen('M6 34C18 10 32 14 28 28S10 36 18 22 46 8 42 26 26 36 34 22 56 12 58 30', 0, 0.9)],
  cross: [36, pen('M8 9C14 15 21 22 28 28', 0, 0.2), pen('M27 8C21 15 14 22 8 28', 0.2, 0.2)],
  dot: [30, pen(ring(15, 15, 9), 0, 0.4)],
  arrow: [120, pen('M8 30C34 4 66 12 60 38S28 58 40 34 82 22 106 62', 0, 1), pen('M88 58C95 60 101 62 107 64C108 57 109 49 108 40', 0.9, 0.3)],
  lock: [160,
    fill('M42 78C68 75 100 76 126 78C127 100 126 122 125 144C98 147 70 146 43 144C41 122 41 100 42 78Z', 'amber'),
    pen('M36 72C62 70 94 71 120 72C121 94 120 116 119 138C92 140 64 139 37 138C35 116 35 94 36 72Z', 0, 0.9),
    group('shackle', pen('M52 71C48 34 58 20 78 20C98 20 108 34 104 71', 0.8, 0.6)),
    pen('M78 114V122C70 124 70 96 78 96C87 96 87 110 78 113', 1.3, 0.4)],
};

/** One drawing. `late` is when it starts, in seconds; `deep` how far it follows the pointer. */
export const doodle = (name, { place = name, late = 0, deep = 0 } = {}) => {
  const [size, ...parts] = ART[name];
  return `<span class="doodle doodle--${place}" style="--late:${late}s;--deep:${deep}" aria-hidden="true"><svg viewBox="0 0 ${size} ${size}">${parts.join('')}</svg></span>`;
};

// The pencil's way across: loops, straight behind the two buttons, more loops, into the camera.
const WAY = 'M-20 74C60 20 120 24 150 62S120 118 104 84 160 26 214 54 214 112 190 92 236 40 300 60C380 84 420 62 500 60C640 58 780 62 940 60C1010 58 1040 20 1078 44S1064 104 1040 82 1070 26 1130 52S1190 62 1222 50';

export const hero = `<div class="scene" aria-hidden="true">
    <svg class="way" viewBox="0 0 1440 130"><path class="pen" pathLength="1" d="${WAY}"/><g class="pencil" style="offset-path:path('${WAY}')"><path class="pencil__wood" d="M0 0L7 -19L17 -11Z"/><path class="pencil__body" d="M7 -19L45 -67L55 -59L17 -11Z"/><path class="pencil__end" d="M45 -67L51 -75C55 -77 62 -72 61 -67L55 -59Z"/><path class="pencil__line" d="M0 0L7 -19L45 -67L51 -75C55 -77 62 -72 61 -67L17 -11ZM7 -19L17 -11M45 -67L55 -59M12 -15L50 -63"/></g></svg>
    ${[
    doodle('bulb', { late: 0.2, deep: 14 }), doodle('page', { late: 0.6, deep: 8 }), doodle('tea', { late: 1.1, deep: 18 }),
    doodle('clapper', { late: 2.6, deep: 10 }), doodle('horn', { late: 3, deep: 16 }), doodle('camera', { late: 2.3, deep: 6 }),
    doodle('star', { place: 'star-a', late: 0.9, deep: 26 }), doodle('star', { place: 'star-b', late: 3.2, deep: 24 }),
    doodle('spring', { place: 'spring-a', late: 1.4, deep: 20 }), doodle('spring', { place: 'spring-b', late: 3.4, deep: 22 }),
    doodle('cross', { place: 'cross-a', late: 1.6, deep: 30 }), doodle('cross', { place: 'cross-b', late: 2.9, deep: 28 }),
    doodle('dot', { place: 'dot-a', late: 1.2, deep: 24 }), doodle('dot', { place: 'dot-b', late: 3.6, deep: 30 }),
  ].join('\n    ')}
  </div>`;

// Three takes of the same wobble. Stepping between them is what makes a drawing look alive.
export const wobble = `<svg class="sr" aria-hidden="true">${[3, 11, 27].map((seed, i) => `<filter id="wobble-${i}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>`).join('')}</svg>`;
