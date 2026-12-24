/**
 * The translation services, and the one call the app makes into them.
 *
 * Kept apart from the choosing and the applying next door for the same reason
 * the speech engines are kept apart from the dictation arithmetic: everything
 * here needs a network and a configured endpoint, and nothing here can be
 * checked by a test. What *can* be checked lives in `translate.js`, which has
 * no idea any of this exists.
 *
 * Lines are translated one at a time, deliberately. A service handed twenty
 * lines and returning nineteen would shift every speech onto the wrong
 * character, and a script corrupted that way might not be noticed for days.
 */

import { TARGETS } from './translate';

const URL_ = import.meta.env.VITE_TRANSLATE_URL;
const KEY = import.meta.env.VITE_TRANSLATE_KEY;
const PROVIDER = import.meta.env.VITE_TRANSLATE_PROVIDER || 'libre';
const MODEL = import.meta.env.VITE_TRANSLATE_MODEL || 'gpt-4o-mini';

export const isConfigured = () => Boolean(URL_);
export const provider = () => PROVIDER;

const ask = async (url, init) => {
  const res = await fetch(url, init);
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`the service answered ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ''}`);
  }
  return res.json();
};

/**
 * LibreTranslate, and anything that speaks its shape. Self-hostable, which
 * is the only way to translate a script nobody else should see yet.
 */
async function viaLibre(text, target, source) {
  const data = await ask(URL_, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      q: text,
      source: source || 'auto',
      target,
      format: 'text',
      ...(KEY ? { api_key: KEY } : {}),
    }),
  });
  return (data.translatedText || '').trim();
}

/** Google's Cloud Translation, v2. */
async function viaGoogle(text, target, source) {
  const data = await ask(`${URL_}${URL_.includes('?') ? '&' : '?'}key=${encodeURIComponent(KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, target, format: 'text', ...(source ? { source } : {}) }),
  });
  const out = data?.data?.translations?.[0]?.translatedText || '';
  // Google returns HTML entities even in text format.
  return out.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
}

/**
 * A chat model, for the languages the plain translators do badly.
 *
 * The instruction is deliberately narrow: translate this line, return only
 * the line. It is not asked to improve the dialogue, shorten it, or make it
 * sound more natural — a screenwriter's line is the thing being translated,
 * not a brief for a better one.
 */
async function viaModel(text, target, source) {
  const name = TARGETS.find((t) => t.id === target)?.label || target;
  const data = await ask(URL_, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(KEY ? { Authorization: `Bearer ${KEY}` } : {}),
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            `Translate the user's line of screenplay ${source ? `from ${source} ` : ''}into ${name}. ` +
            'Return the translated line and nothing else: no quotation marks, no explanation, ' +
            'no alternatives. Keep names, places and any bracketed stage direction as they are. ' +
            'Do not shorten, expand, improve or reword the line beyond what translating it requires.',
        },
        { role: 'user', content: text },
      ],
    }),
  });
  return (data?.choices?.[0]?.message?.content || '').trim();
}

/** Translate one line. Which service is used is a setting, not a choice here. */
export function translateLine(text, target, source) {
  if (!isConfigured()) return Promise.reject(new Error('no translation service is configured'));
  if (PROVIDER === 'google') return viaGoogle(text, target, source);
  if (PROVIDER === 'model' || PROVIDER === 'openai') return viaModel(text, target, source);
  return viaLibre(text, target, source);
}

/**
 * Translate a list of lines, a few at a time, reporting as each one lands.
 *
 * Sequential enough not to trip a rate limit, parallel enough that a scene
 * does not take a minute. `onDone` is called per line so the dialog can fill
 * in as it goes rather than showing nothing until the last one arrives.
 */
export async function translateAll(lines, target, source, { onDone, concurrency = 4 } = {}) {
  const queue = [...lines];
  const results = new Map();

  const worker = async () => {
    while (queue.length) {
      const line = queue.shift();
      try {
        const text = await translateLine(line.text, target, source);
        results.set(line.id, { text, error: null });
        onDone?.(line.id, text, null);
      } catch (e) {
        const message = e.message || String(e);
        results.set(line.id, { text: '', error: message });
        onDone?.(line.id, '', message);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, lines.length) }, worker));
  return results;
}
