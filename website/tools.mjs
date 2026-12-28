/**
 * The cards on the front page. `open` is the screen the card leads to in the
 * online editor; src/openWith.js is the other end of it.
 */
export const GROUPS = [
  { id: 'write', label: 'Write' },
  { id: 'files', label: 'Open and export' },
  { id: 'review', label: 'Review' },
  { id: 'plan', label: 'Plan the shoot' },
];

export const TOOLS = [
  { group: 'write', icon: 'script', name: 'Screenplay editor', open: '', text: 'Scene headings, action, cues and dialogue fall into place as you type, on real numbered pages.' },
  { group: 'write', icon: 'notepad', name: 'Notepad', open: 'notepad', text: 'Notes in tabs that float over the script, so you can jot while you read the page.' },
  { group: 'write', icon: 'title', name: 'Title page', open: 'title', text: 'Title, writers, draft and contact details, laid out the way a reader expects.' },
  { group: 'write', icon: 'project', name: 'Several scripts at once', open: 'portfolio', text: 'Keep each project in its own tab and switch without losing your place.' },

  { group: 'files', icon: 'import', name: 'Import a script', open: 'project', text: 'Open files from Final Draft, WriterDuet, Celtx and Fountain, or plain text.' },
  { group: 'files', icon: 'pdf', name: 'Script to PDF', open: 'export', text: 'Page for page what you see in the editor, ready to send to a reader.' },
  { group: 'files', icon: 'export', name: 'Final Draft and Fountain', open: 'export', text: 'Hand a production office the .fdx it asks for, or keep a plain Fountain copy.' },
  { group: 'files', icon: 'backup', name: 'Backups to a folder', open: 'backups', text: 'A fresh copy of every script in a folder you choose, each time it saves.' },

  { group: 'review', icon: 'comments', name: 'Comments and highlights', open: 'comments', text: 'Leave a note on any line, or mark words in five colours. Neither one prints.' },
  { group: 'review', icon: 'revisions', name: 'Revisions', open: 'revisions', text: 'Changed lines carry a coloured mark, and page numbers can be locked.' },
  { group: 'review', icon: 'analysis', name: 'Script analysis', open: 'analysis', text: 'Who speaks, how much, and where the pages go, scene by scene.' },
  { group: 'review', icon: 'watermark', name: 'Watermark', open: 'watermark', text: 'Print a reader’s name, or “Draft”, across every page.' },

  { group: 'plan', icon: 'locations', name: 'Locations', open: 'locations', text: 'Every scene heading, gathered. Scout options A, B and C with map links.' },
  { group: 'plan', icon: 'people', name: 'Actors', open: 'cast', text: 'Every speaking role as a row, with options, photographs and your final choice.' },
  { group: 'plan', icon: 'costumes', name: 'Costumes', open: 'costumes', text: 'What each character wears, scene by scene, and what it will cost.' },
  { group: 'plan', icon: 'shots', name: 'Shot division', open: 'shots', text: 'Get a first shot list for any scene, then change size, angle, move and lens.' },
  { group: 'plan', icon: 'plan', name: 'Shoot plan', open: 'plan', text: 'Tick scenes into days. Every day has a Plan B, and prints as a call sheet.' },
  { group: 'plan', icon: 'budget', name: 'Budget', open: 'budget', text: 'Lines drafted from the script. Add your rates, then track what you spend.' },
  { group: 'plan', icon: 'deck', name: 'Pitch deck', open: 'deck', text: 'Slides that fill in from your script, cast and budget. Present or export.' },
];

export const FAQ = [
  ['Is it really free?', 'Yes. Every feature, as many scripts as you like, and every export format. There is no trial and nothing to pay.'],
  ['Do I need an account?', 'You make one the first time you open Kirukals. It is kept on your own computer, so there is no email to confirm. You can also look around as a guest, but a guest’s scripts are erased when you leave.'],
  ['Where are my scripts kept?', 'On your computer. The Windows app keeps them there, and the online editor keeps them inside your browser. They are never sent to us, which also means we cannot get them back for you. Turn on external backups to keep a second copy in a folder you choose.'],
  ['Will my online scripts show up in the Windows app?', 'Not by themselves, because each keeps its own. Export a backup file from one and import it in the other. Comments, highlights and planning sheets come with it.'],
  ['Does it work on a Mac?', 'The download is for Windows 10 and 11. On a Mac or Linux computer, use Kirukals online in Chrome or Edge.'],
  ['Why does Windows warn me about the installer?', 'The installer is not signed with a paid certificate yet, so Windows does not recognise the publisher. The download page shows what you will see, and how to check that the file is the real one.'],
  ['Can I write in Tamil?', 'Yes. You can type in Tamil, Hindi, Malayalam, Telugu, Kannada and other languages. The menus are in English.'],
];
