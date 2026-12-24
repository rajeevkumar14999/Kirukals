/**
 * Two ways of hearing, behind one door.
 *
 * A browser already has a speech engine and it costs nothing to use: Chrome
 * and Edge will listen continuously and hand back words as they are spoken.
 * The installed app does not — Electron ships Chromium without the keys to
 * Google's speech service — so there the audio is recorded in short stretches
 * and sent to a transcription service instead.
 *
 * Both engines answer the same four calls (`start`, `pause`, `resume`, `stop`)
 * and report through the same three callbacks, so the hook above them does not
 * know or care which one is listening. Neither engine edits what it heard.
 */

import { isDesktopApp } from '../downloads';

/* ------------------------------------------------------------------ *
   The browser's own engine
 * ------------------------------------------------------------------ */

const Recognition = () =>
  typeof window !== 'undefined' &&
  (window.SpeechRecognition || window.webkitSpeechRecognition);

/**
 * Whether the browser's engine is really there.
 *
 * The constructor being defined is not the same as the engine existing.
 * Electron bundles Chromium's speech class but not the keys to the service
 * behind it, so `new webkitSpeechRecognition()` succeeds, `start()` succeeds,
 * and then it fails asynchronously every single time. Asking "is this the
 * installed app?" is the only honest test available before trying it.
 */
export const browserSupported = () => Boolean(Recognition()) && !isDesktopApp();

/**
 * Speech recognition as the browser does it.
 *
 * Two awkward truths are handled here. It stops on its own after a pause in
 * speech, so it is started again while the writer still means to be talking;
 * and it reports the same phrase repeatedly as "interim" before settling on a
 * final version, so only finals are kept and the interim is passed along
 * separately for the writer to watch.
 */
function browserEngine({ lang, onPhrase, onInterim, onError }) {
  const Ctor = Recognition();
  let rec = null;
  let running = false; // the writer wants it listening
  let stopping = false;

  const build = () => {
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const said = result[0]?.transcript || '';
        if (result.isFinal) onPhrase(said);
        else interim += said;
      }
      onInterim(interim);
    };

    r.onerror = (event) => {
      // Nobody spoke, or the pause was long. Neither is a failure worth
      // reporting — the restart below simply carries on listening.
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      running = false;
      onError(
        event.error === 'not-allowed'
          ? 'The microphone is blocked for this page. Click the padlock in the address bar, set Microphone to Allow, then press Resume.'
          : event.error === 'network' || event.error === 'service-not-allowed'
            ? 'This browser could not reach its speech service — it needs the internet, even though the rest of Kirukals does not.'
            : `The microphone stopped: ${event.error}.`,
      );
    };

    r.onend = () => {
      onInterim('');
      // It gives up after a silence; the writer has not.
      if (running && !stopping) {
        try {
          r.start();
        } catch {
          /* already starting — the next onend will try again */
        }
      }
    };

    return r;
  };

  return {
    kind: 'browser',
    start() {
      rec = build();
      running = true;
      stopping = false;
      rec.start();
    },
    pause() {
      running = false;
      rec?.stop();
    },
    resume() {
      running = true;
      stopping = false;
      try {
        rec?.start();
      } catch {
        rec = build();
        rec.start();
      }
    },
    stop() {
      running = false;
      stopping = true;
      rec?.stop();
      rec = null;
    },
  };
}

/* ------------------------------------------------------------------ *
   A transcription service
 * ------------------------------------------------------------------ */

const URL_ = import.meta.env.VITE_STT_URL;
const KEY = import.meta.env.VITE_STT_KEY;
const MODEL = import.meta.env.VITE_STT_MODEL || 'whisper-1';

/*
  How speech is cut into requests.

  It used to be cut every six seconds by the clock, which was the single
  worst thing about the accuracy: the knife fell wherever it fell, usually
  in the middle of a word, and both halves were then transcribed as
  whatever they most sounded like on their own. A recogniser given "கவி"
  and "தா" will not return "கவிதா".

  So the cut now waits for the writer to stop talking. A stretch runs until
  there has been a moment's silence — or until the long stop, for somebody
  who does not pause — which means the recogniser almost always gets whole
  phrases, with the context that makes the words in them recoverable.
*/
const MIN_MS = Number(import.meta.env.VITE_STT_MIN_MS) || 2500;
const MAX_MS = Number(import.meta.env.VITE_STT_SLICE_MS) || 15000;
const HUSH_MS = Number(import.meta.env.VITE_STT_HUSH_MS) || 700;
// Below this, the room counts as quiet. Measured as RMS on a -1..1 signal;
// ordinary speech sits an order of magnitude above it.
const HUSH_LEVEL = Number(import.meta.env.VITE_STT_HUSH_LEVEL) || 0.012;

export const cloudConfigured = () => Boolean(URL_ && KEY);

/**
 * Send one stretch of audio and return exactly what came back.
 *
 * `hint` is a list of words the script already contains — the cast, the
 * locations. It is not an instruction and nothing is asked of the model
 * beyond listening: it is there because a recogniser that has been told
 * KAVITHA is a word will return KAVITHA instead of the six ordinary words
 * that sound like it. Proper nouns are most of what dictation gets wrong,
 * and they are exactly what the open script already knows.
 */
export async function transcribe(blob, language, hint) {
  const form = new FormData();
  form.append('file', blob, 'speech.webm');
  form.append('model', MODEL);
  // No language means "work it out", which is what mixed speech needs.
  if (language) form.append('language', language);
  if (hint) form.append('prompt', hint);
  // Nothing creative: return the likeliest transcription, every time.
  form.append('temperature', '0');
  form.append('response_format', 'json');

  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}` },
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`the service answered ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }
  const data = await res.json();
  return (data.text || '').trim();
}

/**
 * Recording in stretches, because a half-file cannot be transcribed.
 *
 * A recorder's chunks are not separately playable — the header is only in the
 * first one — so rather than slicing one long recording, the recorder is
 * stopped and started every few seconds. Each stretch is a complete little
 * file, sent off while the next one is already being spoken.
 */
function cloudEngine({ lang, auto, hint, onPhrase, onInterim, onError }) {
  let stream = null;
  let recorder = null;
  let watch = null;
  let meter = null;
  let running = false;
  let inFlight = 0;

  const send = async (blob) => {
    if (!blob || blob.size < 1200) return; // silence, or the tail of a stop
    inFlight += 1;
    onInterim(inFlight === 1 ? 'Transcribing…' : `Transcribing… (${inFlight})`);
    try {
      const said = await transcribe(blob, auto ? '' : lang.split('-')[0], hint?.());
      if (said) onPhrase(said);
    } catch (e) {
      onError(`Transcription failed — ${e.message || e}`);
    } finally {
      inFlight -= 1;
      onInterim(inFlight > 0 ? 'Transcribing…' : '');
    }
  };

  /** How loud the room is this instant, as RMS over the last few milliseconds. */
  const loudness = () => {
    if (!meter) return 1;
    meter.analyser.getByteTimeDomainData(meter.data);
    let sum = 0;
    for (const v of meter.data) {
      const x = (v - 128) / 128;
      sum += x * x;
    }
    return Math.sqrt(sum / meter.data.length);
  };

  /**
   * One stretch: record until the writer pauses, then send it and go again.
   *
   * The next recorder is started from the last one's `onstop`, so there is
   * never a moment with no recorder running and a word cannot fall between
   * two of them.
   */
  const cycle = () => {
    if (!running || !stream) return;

    const parts = [];
    // Opus at a real bitrate. The default can be as low as 24kbps, which is
    // fine for a voice note and not fine for a recogniser.
    const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 }
      : {};
    recorder = new MediaRecorder(stream, options);

    const began = Date.now();
    let quietSince = null;
    let heardSomething = false;

    recorder.ondataavailable = (e) => e.data?.size && parts.push(e.data);
    recorder.onstop = () => {
      clearInterval(watch);
      watch = null;
      // A stretch nobody spoke into is not worth a request.
      if (heardSomething) send(new Blob(parts, { type: recorder.mimeType || 'audio/webm' }));
      if (running) cycle();
    };

    recorder.start();

    watch = setInterval(() => {
      if (recorder?.state !== 'recording') return;
      const level = loudness();
      const elapsed = Date.now() - began;
      if (level >= HUSH_LEVEL) {
        heardSomething = true;
        quietSince = null;
      } else if (quietSince === null) {
        quietSince = Date.now();
      }

      const pausedLongEnough =
        heardSomething &&
        elapsed >= MIN_MS &&
        quietSince !== null &&
        Date.now() - quietSince >= HUSH_MS;

      // Cut at the pause. Failing that, cut at the long stop — somebody may
      // simply not be pausing, and the audio still has to be sent eventually.
      if (pausedLongEnough || elapsed >= MAX_MS) recorder.stop();
    }, 100);
  };

  const halt = () => {
    clearInterval(watch);
    watch = null;
    if (recorder?.state === 'recording') recorder.stop();
    recorder = null;
  };

  return {
    kind: 'cloud',
    async start() {
      stream = await navigator.mediaDevices.getUserMedia({
        // A voice, cleaned up the way a headset would: one channel, no echo,
        // no hiss, and a level that does not drop when somebody leans back.
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      meter = { ctx, analyser, data: new Uint8Array(analyser.fftSize) };
      running = true;
      cycle();
    },
    pause() {
      running = false;
      halt();
    },
    resume() {
      running = true;
      cycle();
    },
    stop() {
      running = false;
      halt();
      meter?.ctx.close().catch(() => {});
      meter = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    },
  };
}

/* ------------------------------------------------------------------ *
   Choosing
 * ------------------------------------------------------------------ */

/**
 * What this machine can listen with, best first.
 *
 * A configured service leads where there is one, and that ordering is the
 * accuracy answer rather than a preference: the browser's engine is given one
 * language and no context, while a service can be given the cast list and left
 * to detect the language itself — which is the difference between a Tamil
 * sentence with three English words in it arriving intact and arriving as
 * nonsense. The browser's engine is free, instant and private, so it stays,
 * and the writer is told plainly what each one is for.
 */
export function engineChoices() {
  const out = [];
  if (cloudConfigured()) {
    out.push({
      id: 'cloud',
      label: 'Transcription service',
      note: 'Most accurate, and the only one that handles Tamil and English in one sentence. Audio leaves this machine.',
    });
  }
  if (browserSupported()) {
    out.push({
      id: 'browser',
      label: 'This browser',
      note: 'Instant and free, one language at a time. Accuracy in Tamil is modest.',
    });
  }
  return out;
}

export const availableEngine = () => engineChoices()[0]?.id || null;

export function createEngine({ engine, lang, auto, hint, onPhrase, onInterim, onError }) {
  const use = engine || availableEngine();
  if (use === 'browser') return browserEngine({ lang, onPhrase, onInterim, onError });
  if (use === 'cloud') return cloudEngine({ lang, auto, hint, onPhrase, onInterim, onError });
  return null;
}
