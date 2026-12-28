/**
 * The script in the website's pictures, written for them and nobody's work.
 * Prints it as a Kirukals document, with its preproduction sheets filled in by
 * the app's own suggestions.
 */
import { suggestShots, sceneBlocks } from '../../src/screenplay/shots.js';
import { suggestBudget } from '../../src/screenplay/budget.js';

const LINES = `
S|EXT. MADURAI BUS STAND - NIGHT
A|Rain hammers the tin roof. One tube light, blinking. MEERA (24) runs in with a trunk bigger than she is.
C|MEERA
D|Anna! The last bus to Theni?
A|The TICKET CLERK, 60, does not look up from his crossword.
C|TICKET CLERK
D|Left. Ten minutes ago. Six letters, "regret".
C|MEERA
P|(counting on her fingers)
D|Missed.
A|He looks up.
S|INT. TEA STALL - CONTINUOUS
A|KAVIN (27), sleeves rolled, pours tea from a height nobody asked for. Meera drops the trunk. The glasses jump.
C|KAVIN
D|Tea? It is the only thing here that leaves on time.
C|MEERA
D|One. Strong. No jokes in it.
C|KAVIN
P|(sliding the glass over)
D|Then it will be ten rupees. The jokes were free.
A|She almost smiles. Outside, headlights sweep the wall. An engine coughs.
C|MEERA
D|Is that my bus?
C|KAVIN
D|That is my father's lorry. It is slower, but it does go to Theni.
T|CUT TO:
S|EXT. GHAT ROAD - DAWN
A|The lorry climbs into the mist. Two glasses of tea on the dashboard, not a drop spilled.
C|MEERA
D|You always drive this carefully?
C|KAVIN
D|Only when there is tea.
S|INT. LORRY - DAY
A|The trunk slides. The lid springs open. It is full of film cans.
C|KAVIN
D|You are carrying a whole cinema.
C|MEERA
D|Just the last reel. Nobody has seen how it ends.
`.trim().split('\n');

const TYPE = { S: 'scene_heading', A: 'action', C: 'character', D: 'dialogue', P: 'parenthetical', T: 'transition' };
const elements = LINES.map((line, i) => ({ id: `e${i}`, type: TYPE[line[0]], text: line.slice(2), styles: [], comments: [] }));

const mark = (i, words, kind) => {
  const from = elements[i].text.indexOf(words);
  elements[i].styles.push({ from, to: from + words.length, kind });
};
mark(1, 'One tube light, blinking.', 'hl-yellow');
mark(12, 'pours tea from a height nobody asked for', 'hl-green');

const doc = { id: 'sample', name: 'The Last Reel', titlePage: { title: 'The Last Reel', author: '' }, elements, createdAt: 1, updatedAt: 1 };
const scenes = sceneBlocks(elements);
const RATE = { story: 50000, cast: 15000, direction: 25000, crew: 6000, locations: 9000, camera: 18000, art: 7000, travel: 5000, food: 350, post: 30000, sound: 30000 };
const budget = suggestBudget(doc, { pageCount: 3 });
const items = (budget.items || budget).map((it) => ({ ...it, rate: RATE[it.cat] || 8000 }));

console.log(JSON.stringify({
  ...doc,
  pad: 'Things to check\n\n- Does the last bus really leave at 11.40?\n- Ask Appa what a film can weighs.\n- Rain machine, or wait for October?\n\nThe tea is the love story. Keep it off the nose.',
  documents: [{ id: 'd_cast', name: 'Casting', body: 'Meera: someone who can look annoyed and hopeful at once.' }, { id: 'd_songs', name: 'Songs', body: '' }],
  preproduction: {
    locations: {}, cast: {},
    shots: Object.fromEntries(scenes.map((s) => [s.id, { list: suggestShots(s) }])),
    budget: { ...(Array.isArray(budget) ? {} : budget), items },
  },
}));
