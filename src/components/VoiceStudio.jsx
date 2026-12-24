import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Dialogs';
import { TYPES } from '../screenplay/elements';
import { VOICE_LANGUAGES, biasWords, sceneFor } from '../screenplay/dictation';
import { useDictation } from '../hooks/useDictation';
import '../styles/voice.css';

/** The document language is a fair first guess at the spoken one. */
const fromDocLanguage = (doc) => {
  if (!doc) return 'en-IN';
  if (doc.startsWith('ta')) return 'ta-IN';
  if (doc === 'en-US' || doc === 'en-GB') return 'en-US';
  if (doc.startsWith('en')) return 'en-IN';
  return 'en-IN';
};

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Voice Studio — speaking a scene onto the page.
 *
 * It does one thing: it writes down what was said and puts it where the caret
 * is. There is no rewriting, no tidying and no suggesting; the transcript sits
 * in a box the writer can correct before a word of it reaches the script,
 * because a machine that mishears "Kavitha" as "cavity" should be corrected
 * once, here, rather than hunted for later in the middle of a scene.
 */
export default function VoiceStudio({ elements, caret, savedAt, prefs, vocab, onInsert, onClose }) {
  const [language, setLanguage] = useState(() => fromDocLanguage(prefs?.docLanguage));
  const [engine, setEngine] = useState(null); // null = whichever is best here
  const [inserted, setInserted] = useState(null);
  const box = useRef(null);

  // The cast and the locations, handed to the recogniser so it stops turning
  // the names in this script into the ordinary words that sound like them.
  const hint = useMemo(() => biasWords(vocab), [vocab]);

  const {
    status, text, setText, interim, error, seconds,
    supported, engineKind, choices,
    start, pause, resume, stop, reset,
  } = useDictation(language, { engine, hint });

  const listening = status === 'listening';
  const paused = status === 'paused';
  const live = Boolean(text || interim);

  // Where it is going, named the way the writer thinks of it.
  const target = useMemo(() => {
    const el = elements.find((x) => x.id === caret?.id);
    if (!el) return null;
    const scene = sceneFor(elements, el.id);
    return {
      type: TYPES[el.type].label,
      scene: scene ? `Scene ${scene.number} — ${scene.heading || 'untitled'}` : 'Before the first scene',
    };
  }, [elements, caret?.id]);

  // The transcript scrolls itself, so the newest words are the visible ones.
  useEffect(() => {
    const node = box.current;
    if (node && listening) node.scrollTop = node.scrollHeight;
  }, [text, interim, listening]);

  const put = () => {
    const done = onInsert(text);
    if (!done) return;
    setInserted(Date.now());
    reset();
    // The microphone stays open on purpose: dictating a scene is several
    // goes at it, and having to press start between each one is a nuisance.
  };

  const close = () => {
    stop();
    onClose();
  };

  return (
    <Modal title="Voice Studio" wide onClose={close}>
      {!supported ? (
        <p className="hint">
          There is no speech engine here. The browser versions of Chrome and Edge have one built
          in; the installed app needs a transcription service configured (<code>VITE_STT_URL</code>
          {' '}and <code>VITE_STT_KEY</code>), because Electron ships without Chrome’s.
        </p>
      ) : (
        <>
          <div className="voice__target">
            {target ? (
              <>
                <b>{target.scene}</b>
                <span>
                  Going in at the caret, on the {target.type.toLowerCase()} line you were last on.
                </span>
              </>
            ) : (
              <span>Put the caret on a line in the script first — that is where the words go.</span>
            )}
          </div>

          <div className="voice__bar">
            <button
              className={`voice__mic${listening ? ' is-live' : ''}`}
              onClick={listening ? pause : status === 'paused' ? resume : start}
              aria-label={listening ? 'Pause dictation' : paused ? 'Resume dictation' : 'Start dictation'}
              title={listening ? 'Pause' : paused ? 'Resume' : 'Start dictating'}
            >
              {listening ? '❚❚' : '🎙'}
            </button>

            <span className={`voice__status voice__status--${status}`}>
              <i className="voice__dot" aria-hidden="true" />
              {listening ? 'Listening' : paused ? 'Paused' : live ? 'Stopped' : 'Ready'}
              {(listening || paused || live) && <em>{clock(seconds)}</em>}
            </span>

            <div className="voice__controls">
              {listening && <button className="btn" onClick={pause}>Pause</button>}
              {paused && <button className="btn" onClick={resume}>Resume</button>}
              {(listening || paused) && <button className="btn" onClick={stop}>Stop</button>}
            </div>

            {choices.length > 1 && (
              <label className="voice__lang">
                <span>Heard by</span>
                <select
                  value={engineKind}
                  onChange={(e) => { stop(); setEngine(e.target.value); }}
                  disabled={listening}
                  title={choices.find((c) => c.id === engineKind)?.note}
                >
                  {choices.map((c) => (
                    <option key={c.id} value={c.id} title={c.note}>{c.label}</option>
                  ))}
                </select>
              </label>
            )}

            <label className="voice__lang">
              <span>Language</span>
              <select
                value={language}
                onChange={(e) => {
                  // An engine is started for one language and will not change
                  // its mind, so switching closes the microphone. The words
                  // already heard are kept.
                  stop();
                  setLanguage(e.target.value);
                }}
                disabled={listening}
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>{l.label}</option>
                ))}
              </select>
            </label>
          </div>

          {error && <p className="voice__error" role="alert">{error}</p>}

          <label className="voice__label" htmlFor="voice-transcript">
            Transcription — correct anything misheard before it goes in
          </label>
          <div className="voice__box">
            <textarea
              id="voice-transcript"
              ref={box}
              className="voice__text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                listening
                  ? 'Speak — the words appear here as you say them.'
                  : 'Press the microphone and speak. Nothing reaches the script until you insert it.'
              }
              spellCheck={false}
              lang={language === 'ta-IN' ? 'ta' : 'en'}
            />
            {interim && <span className="voice__interim">{interim}</span>}
          </div>

          <div className="modal__actions voice__actions">
            <span className="voice__saved">
              {inserted
                ? savedAt && savedAt >= inserted
                  ? `Inserted and saved ${new Date(savedAt).toLocaleTimeString()}`
                  : 'Inserted — saving…'
                : savedAt
                  ? `Script saved ${new Date(savedAt).toLocaleTimeString()}`
                  : 'Saving…'}
            </span>
            <button className="btn" onClick={reset} disabled={!live}>Clear</button>
            <button
              className="btn btn--primary"
              onClick={put}
              disabled={!text.trim() || !target}
            >
              Insert into the script
            </button>
          </div>

          <p className="hint">
            {engineKind === 'cloud' ? (
              <>
                Audio is sent to your transcription service when you pause, a phrase at a time, so
                whole sentences are recognised rather than halves of them.
                {hint ? ' The cast and locations in this script are sent with it, so their names come back spelled as you wrote them.' : ''}
              </>
            ) : (
              <>
                Your browser does the listening — instant, free, and no audio leaves the machine,
                but it is given one language at a time and gets Tamil names wrong more often than
                a transcription service does. For Tamil and English in one sentence, speak slightly
                more deliberately and expect to correct proper nouns here before inserting.
              </>
            )}
            {' '}The words are inserted exactly as transcribed; nothing is rewritten.
          </p>
        </>
      )}
    </Modal>
  );
}
