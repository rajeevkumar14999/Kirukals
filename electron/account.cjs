/**
 * Asking kirukals.in whether somebody may sign in. See src/auth/session.js for
 * when, and console/ for who answers.
 *
 * Only the fields named here can leave, whatever the page asks for: never a
 * script, a note or a password. In development it asks the console on this
 * computer (npm run console), or wherever KIRUKALS_API_URL says.
 */
const { app, ipcMain, net } = require('electron');

const FIELDS = {
  'sign-in': ['email', 'key', 'computer'],
  password: ['email', 'key', 'newKey'],
};

function setUpAccount() {
  const api = process.env.KIRUKALS_API_URL || (app.isPackaged ? 'https://api.kirukals.in' : 'http://localhost:5495');

  /** The answer, with status 0 when nobody could be reached. */
  ipcMain.handle('account:ask', async (_event, what, said) => {
    if (!Object.hasOwn(FIELDS, what)) return { status: 0 };
    const body = { version: app.getVersion() };
    for (const name of FIELDS[what]) body[name] = said?.[name];
    try {
      const answer = await net.fetch(`${api}/v1/${what}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        signal: AbortSignal.timeout(12000),
      });
      const { name, email } = answer.status === 200 ? await answer.json() : {};
      return { status: answer.status, name, email };
    } catch {
      return { status: 0 };
    }
  });
}

module.exports = { setUpAccount };
