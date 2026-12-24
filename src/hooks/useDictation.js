import { useCallback, useEffect, useRef, useState } from 'react';
import { appendSpeech, voiceLanguage } from '../screenplay/dictation';
import { availableEngine, createEngine, engineChoices } from '../screenplay/stt';

/**
 * A microphone with four buttons.
 *
 * The state is deliberately small: what has been heard, what is being heard
 * right now, and which of start/pause/resume/stop makes sense next. The
 * transcript is held here rather than inside the engine because the writer is
 * allowed to correct it while the microphone is still open — an engine that
 * owned the text would overwrite those corrections with its next phrase.
 */
export function useDictation(languageId, { engine, hint } = {}) {
  const [status, setStatus] = useState('idle'); // idle | listening | paused
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const mic = useRef(null);

  const choices = engineChoices();
  const engineKind = engine || availableEngine();
  const supported = Boolean(engineKind);

  // The bias list is read at the moment a stretch of audio is sent, not when
  // the microphone opened: the cast grows while a scene is being dictated.
  const hintRef = useRef(hint);
  hintRef.current = hint;

  // Close the microphone if the dialog goes away while it is open.
  useEffect(() => () => mic.current?.stop(), []);

  // The clock runs while it is listening and holds while it is paused, which
  // is the only honest way to show how much has been spoken.
  useEffect(() => {
    if (status !== 'listening') return undefined;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  const start = useCallback(async () => {
    setError(null);
    const lang = voiceLanguage(languageId);
    const made = createEngine({
      engine: engineKind,
      lang: lang.engine,
      auto: Boolean(lang.auto),
      hint: () => hintRef.current,
      onPhrase: (phrase) => setText((sofar) => appendSpeech(sofar, phrase)),
      onInterim: setInterim,
      onError: (message) => {
        setError(message);
        setInterim('');
        // A microphone that has failed is not listening, whatever it says.
        setStatus((s) => (s === 'listening' ? 'paused' : s));
      },
    });
    if (!made) {
      setError('No speech engine is available here.');
      return;
    }
    mic.current = made;
    try {
      await made.start();
      setStatus('listening');
    } catch (e) {
      mic.current = null;
      setError(
        e?.name === 'NotAllowedError'
          ? 'The microphone is blocked. Allow it for Kirukals in your system sound settings — and if this is the installed app, close it and open it again so it can ask.'
          : e?.name === 'NotFoundError'
            ? 'No microphone was found on this computer.'
            : `The microphone would not open: ${e?.message || e}`,
      );
    }
  }, [languageId, engineKind]);

  const pause = useCallback(() => {
    mic.current?.pause();
    setInterim('');
    setStatus('paused');
  }, []);

  const resume = useCallback(() => {
    setError(null);
    mic.current?.resume();
    setStatus('listening');
  }, []);

  /** Close the microphone. Everything heard so far stays on screen. */
  const stop = useCallback(() => {
    mic.current?.stop();
    mic.current = null;
    setInterim('');
    setStatus('idle');
  }, []);

  /** Start again from nothing — after an insert, or a transcript abandoned. */
  const reset = useCallback(() => {
    setText('');
    setInterim('');
    setSeconds(0);
    setError(null);
  }, []);

  return {
    status, text, setText, interim, error, seconds,
    supported, engineKind, choices,
    start, pause, resume, stop, reset,
  };
}
