/**
 * The drawings on the front page and the download page. Each is a few pen strokes that draw
 * themselves in order, with loose colour underneath, and then one small thing
 * that keeps moving. site.css has the motion; without it, or for someone who
 * asks for less motion, they are simply finished drawings.
 *
 *   fill(d, colour, at)   colour, appearing `at` seconds in
 *   pen(d, at, for)       a stroke, drawn from `at`, taking `for` seconds
 */
export const fill = (d, colour, at = 0.7) => `<path class="ink-fill" style="--at:${at}s;fill:var(--${colour})" d="${d}"/>`;
export const pen = (d, at = 0, takes = 0.6, more = '') => `<path class="pen" pathLength="1" style="--at:${at}s;--for:${takes}s${more}" d="${d}"/>`;
export const group = (name, ...parts) => `<g class="${name}">${parts.join('')}</g>`;
export const ring = (x, y, r) => `M${x - r} ${y + 1}C${x - r} ${y - r * 0.6} ${x - r * 0.5} ${y - r} ${x + 1} ${y - r}C${x + r * 0.6} ${y - r} ${x + r} ${y - r * 0.5} ${x + r} ${y}C${x + r} ${y + r * 0.6} ${x + r * 0.5} ${y + r} ${x} ${y + r}C${x - r * 0.6} ${y + r} ${x - r} ${y + r * 0.5} ${x - r + 1} ${y - 3}`;

// A crushed sheet, 60 across, with what is left of its lines.
const BALL = 'M10 22L20 8L34 10L46 6L54 20L52 34L56 44L42 54L28 50L14 54L6 40Z';
const ball = (at = 0) => fill(BALL, 'paper', at) + fill('M42 12L54 20L52 34L56 44L42 54L28 50L40 32Z', 'shade', at + 0.3)
  + pen(BALL, at, 0.6) + pen('M20 8L26 24L10 22M26 24L46 6M26 24L40 32L54 20M40 32L42 54M26 24L18 38L6 40M18 38L28 50', at + 0.4, 0.5, ';stroke-width:2.5')
  + pen('M30 17L38 13M31 38L36 41M12 29L18 28', at + 0.8, 0.2, ';stroke:var(--files);stroke-width:2.5');
const put = (x, y, scale, turn, inside, name = '') => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})"><g class="${name}">${inside}</g></g>`;

const FINGER = (x, y) => `M${x} ${y + 34}C${x - 2} ${y + 20} ${x - 2} ${y + 8} ${x + 2} ${y + 2}C${x + 7} ${y - 4} ${x + 15} ${y - 3} ${x + 18} ${y + 3}C${x + 20} ${y + 14} ${x + 20} ${y + 26} ${x + 19} ${y + 35}C${x + 15} ${y + 42} ${x + 4} ${y + 42} ${x} ${y + 34}Z`;
const PALM = 'M63 106C58 124 58 142 66 158L70 176H130C138 160 144 140 140 108Z';
const THUMB = 'M60 134C74 132 94 137 107 142C117 147 115 160 103 159C88 160 74 159 65 156C60 150 58 142 60 134Z';
const SHEET = 'M50 8C82 5 116 6 150 9C152 46 152 84 149 122H52C49 84 48 46 50 8Z';
const HALF = 'M50 52L66 36L84 46L100 28L118 42L138 34L146 58L158 76L144 92L148 112L120 122H80L52 114L58 92L40 78Z';
const WAD = 'M66 84L58 68L78 56L94 64L108 48L124 62L142 66L138 86L150 100L130 118H74L50 104Z';
const BIN = 'M27 62C30 76 140 76 143 62C137 96 132 126 126 152C104 161 66 161 44 152C38 126 33 96 27 62Z';

const ART = {
  crush: [200,
    group('crunch', ...['M36 62L22 53', 'M32 90H14', 'M168 60L181 51', 'M170 90H187', 'M52 34L43 20', 'M154 32L163 19'].map((d) => pen(d, 0, 0.1))),
    group('arm',
      group('draft', fill(SHEET, 'paper', 0), pen(SHEET, 0, 0.1),
        group('lines', ...['M66 26H112', 'M66 41H134', 'M66 54H126', 'M84 69H118', 'M74 82H130'].map((d, i) => pen(d, 0, 0.1, `;--n:${i}`))),
        group('no', pen('M62 20C84 42 112 66 138 88', 0, 0.1, ';--n:0'), pen('M140 18C116 42 88 66 62 92', 0, 0.1, ';--n:1'))),
      group('half', fill(HALF, 'paper', 0), fill('M118 42L138 34L146 58L158 76L144 92L148 112L120 122L112 78Z', 'shade', 0), pen(HALF, 0, 0.1),
        pen('M66 36L78 66L58 92M78 66L100 28M78 66L112 78L118 42M112 78L144 92M112 78L100 110M146 58L112 78', 0, 0.1, ';stroke-width:3')),
      group('wad', fill(WAD, 'paper', 0), fill('M124 62L142 66L138 86L150 100L130 118H108L118 88Z', 'shade', 0), pen(WAD, 0, 0.1),
        pen('M78 56L88 82L66 84M88 82L108 48M88 82L118 88L124 62M118 88L138 86', 0, 0.1, ';stroke-width:3')),
      group('fist',
        fill('M60 168H138C141 180 144 200 148 260H50C52 200 57 182 60 168Z', 'paper', 0), fill('M66 172H144C147 184 150 204 155 260H57C59 204 63 186 66 172Z', 'sky', 0.4),
        fill(PALM, 'paper', 0), fill(PALM, 'skin', 0.4), pen(PALM, 0, 0.7),
        ...[[64, 98], [83, 94], [102, 95], [121, 100]].map(([x, y], i) => fill(FINGER(x, y), 'skin', 0.4) + pen(FINGER(x, y), 0.4 + i * 0.12, 0.3)),
        fill(THUMB, 'skin', 0.4), pen(THUMB, 0.9, 0.4),
        pen('M51 260C53 210 56 186 61 170C86 174 112 174 138 169C143 186 146 210 148 260', 0.7, 0.4)))],
  basket: [170,
    fill('M27 62C30 48 140 48 143 62C140 76 30 76 27 62Z', 'shade', 0), pen('M27 62C30 48 140 48 143 62', 0.6, 0.3),
    put(34, 22, 0.86, -8, ball(0.8)), put(84, 20, 0.9, 14, ball(0.9)), put(58, 2, 0.88, 20, ball(1.1), 'hop'),
    group('bin', fill(BIN, 'paper', 0), fill('M34 70C60 80 122 80 149 68C143 100 138 130 132 156C110 165 72 165 50 156C44 130 39 100 34 70Z', 'leaf', 0.6), pen(BIN, 0, 0.9),
      ...['M48 73L59 156', 'M71 74L76 158', 'M99 74L94 158', 'M122 73L111 156'].map((d, i) => pen(d, 0.9 + i * 0.08, 0.2, ';stroke-width:3')),
      pen('M33 92C60 103 110 103 137 92', 1.2, 0.3, ';stroke-width:3'), pen('M39 122C64 132 106 132 131 122', 1.3, 0.3, ';stroke-width:3'))],
  typewriter: [170,
    group('carriage', fill('M48 6C70 4 98 4 120 6C121 26 121 46 120 66H48C47 46 47 26 48 6Z', 'paper', 0), pen('M48 66C47 46 47 26 48 6C70 4 98 4 120 6C121 26 121 46 120 66', 0.5, 0.6),
      group('writing', ...['M60 20H86', 'M60 32H108', 'M60 44H98'].map((d, i) => pen(d, 0, 0.3, `;--n:${i * 2}`))),
      fill('M22 62H146V80H22Z', 'shade', 0.5), pen('M22 62C62 60 106 60 146 62C147 68 147 74 146 80C106 82 62 82 22 80C21 74 21 68 22 62Z', 0.3, 0.6),
      pen('M22 71H12M146 71H158M12 64V78M158 64V78', 0.9, 0.2), pen('M22 62L10 48', 1, 0.2)),
    fill('M36 80H132C137 104 142 126 148 148H20C25 126 30 104 36 80Z', 'paper', 0), fill('M43 84H139C144 108 149 132 155 154H27C32 132 37 108 43 84Z', 'rose', 0.7),
    pen('M36 80C31 104 26 126 20 148C62 151 106 151 148 148C142 126 137 104 132 80', 0, 0.9),
    group('keys', ...[[46, 98], [65, 97], [84, 97], [103, 97], [122, 98], [42, 115], [63, 115], [84, 115], [105, 115], [126, 115]].map(([x, y], i) => `<g style="--n:${(i * 7) % 10}">${fill(ring(x, y, 6), 'paper', 0.9)}${pen(ring(x, y, 6), 0.8 + i * 0.05, 0.2, ';stroke-width:3')}</g>`)),
    pen('M58 134H110', 1.3, 0.2)],
  ball: [60, ball()],
  tally: [100, group('count', ...['M14 18C13 38 15 58 13 80', 'M33 16C35 38 32 60 34 81', 'M53 18C52 40 55 60 53 79', 'M73 15C74 38 71 60 73 81', 'M2 70C30 56 58 42 90 26'].map((d, i) => pen(d, 0.2 * i, 0.2, `;--n:${i}`)))],
  snapped: [130,
    fill('M20 78L58 60L62 68L56 70L66 78L28 94Z', 'amber', 0.5), pen('M58 60L18 76L4 92L26 94L66 78L57 72L63 68L58 60ZM18 76L26 94', 0, 0.7), pen('M9 87L12 92', 0.7, 0.1),
    fill('M78 62L112 78L104 94L72 80L80 74L73 70Z', 'amber', 0.5), pen('M78 62L118 80C124 84 118 98 110 96L70 80L79 75L72 70L78 62ZM106 75L99 92', 0.4, 0.7),
    pen('M66 52L64 42M76 52L82 43', 1, 0.2)],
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

// The download page: a draft is typed, turned down, crushed and thrown over the
// picture into the basket, and the tally goes up by one. site.css has the timing.
export const drafts = `<div class="toss" aria-hidden="true">
    ${[
    doodle('typewriter', { late: 0.2, deep: 10 }), doodle('ball', { place: 'ball-a', late: 1.2, deep: 14 }), doodle('ball', { place: 'ball-b', late: 1.5, deep: 8 }),
    doodle('ball', { place: 'ball-c', late: 1.7, deep: 18 }), doodle('snapped', { late: 1.4, deep: 12 }), doodle('tally', { late: 1.6 }),
    doodle('basket', { late: 0.6 }), doodle('crush', { late: 0 }),
  ].join('\n    ')}
    <span class="throw"><span class="throw__on"><span class="throw__up">${doodle('ball', { place: 'thrown' })}</span></span></span>
  </div>`;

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
export const wobble = `<svg class="sr" aria-hidden="true">${[3, 11, 27].map((seed, i) => `<filter id="wobble-${i}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>`).join('')}<filter id="wobble-card" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="1" seed="5"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter></svg>`;
