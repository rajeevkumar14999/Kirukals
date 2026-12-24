import { useMemo, useState } from 'react';
import { Modal } from './Dialogs';
import { TYPES } from '../screenplay/elements';
import { TARGETS, linesToOffer, sceneRange, scenes } from '../screenplay/translate';
import { isConfigured, provider, translateAll } from '../screenplay/translator';
import '../styles/voice.css';

/**
 * AutoTranslate — the dialogue and the action, in another language.
 *
 * Nothing is translated without being shown first. The middle of this dialog
 * is a list of what each line says and what it would say, every translation
 * editable, every line a checkbox — because a translation service is right
 * most of the time and the times it is not are exactly the lines a writer
 * would never have let through.
 *
 * Headings, character cues and transitions are not offered at all. A slugline
 * is a technical instruction, and a translated cue would break every speech
 * that refers to that character.
 */
export default function TranslateDialog({ doc, active, onApply, onClose }) {
  const elements = doc.elements;
  const list = useMemo(() => scenes(elements), [elements]);

  // Which scene the writer was in when they opened this — the likeliest
  // answer to "translate what?", so it is the one already chosen.
  const startingScene = useMemo(() => {
    let current = null;
    for (const el of elements) {
      if (el.type === 'scene_heading') current = el.id;
      if (el.id === active?.id) return current;
    }
    return list[0]?.id || null;
  }, [elements, active?.id, list]);

  const [scope, setScope] = useState(active?.id ? 'line' : 'scene');
  const [sceneId, setSceneId] = useState(startingScene);
  const [target, setTarget] = useState('ta');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  // id -> translated text, edited freely before it is applied
  const [draft, setDraft] = useState(new Map());
  const [failed, setFailed] = useState(new Map());
  const [chosen, setChosen] = useState(new Set());
  const [notice, setNotice] = useState(null);

  const lines = useMemo(() => {
    if (scope === 'line') {
      const el = elements.find((x) => x.id === active?.id);
      return el && el.text.trim() ? [el] : [];
    }
    if (scope === 'scene') return linesToOffer(sceneRange(elements, sceneId));
    return linesToOffer(elements);
  }, [scope, sceneId, elements, active?.id]);

  const run = async () => {
    if (!lines.length) return;
    setBusy(true);
    setDone(0);
    setNotice(null);
    setDraft(new Map());
    setFailed(new Map());
    const picked = new Set();
    await translateAll(lines, target, null, {
      onDone: (id, text, error) => {
        setDone((n) => n + 1);
        if (error) {
          setFailed((m) => new Map(m).set(id, error));
          return;
        }
        setDraft((m) => new Map(m).set(id, text));
        picked.add(id);
        setChosen(new Set(picked));
      },
    });
    setBusy(false);
  };

  const apply = () => {
    const picked = new Map();
    for (const id of chosen) {
      const text = draft.get(id);
      if (text?.trim()) picked.set(id, text);
    }
    if (!picked.size) return;
    onApply(picked);
    setNotice(
      `${picked.size} line${picked.size === 1 ? '' : 's'} translated. ` +
        'Each one keeps what it used to say in Line Alternates (Ctrl+Alt+A).',
    );
    setDraft(new Map());
    setChosen(new Set());
  };

  const toggle = (id) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  if (!isConfigured()) {
    return (
      <Modal title="AutoTranslate" onClose={onClose}>
        <p className="hint">
          Translation needs a service to call, and Kirukals otherwise runs entirely on this
          machine. Set <code>VITE_TRANSLATE_URL</code> (and a key, if the service wants one) and
          this dialog will offer the dialogue and action of any scene.
        </p>
        <p className="hint">
          A LibreTranslate instance of your own keeps an unfinished script off other people’s
          servers, which is the reason the option is a setting rather than something built in.
        </p>
      </Modal>
    );
  }

  return (
    <Modal title="AutoTranslate" wide onClose={onClose}>
      <div className="voice__bar">
        <label className="voice__lang">
          <span>Translate</span>
          <select value={scope} onChange={(e) => setScope(e.target.value)} disabled={busy}>
            <option value="line" disabled={!active?.id}>This line</option>
            <option value="scene">One scene</option>
            <option value="all">The whole script</option>
          </select>
        </label>

        {scope === 'scene' && (
          <label className="voice__lang">
            <span>Scene</span>
            <select value={sceneId || ''} onChange={(e) => setSceneId(e.target.value)} disabled={busy}>
              {list.map((s) => (
                <option key={s.id} value={s.id}>{s.number}. {s.heading || 'untitled'}</option>
              ))}
            </select>
          </label>
        )}

        <label className="voice__lang">
          <span>Into</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
            {TARGETS.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>

        <button className="btn btn--primary" onClick={run} disabled={busy || !lines.length}>
          {busy ? `Translating ${done}/${lines.length}…` : `Translate ${lines.length} line${lines.length === 1 ? '' : 's'}`}
        </button>
      </div>

      {notice && <p className="voice__done" role="status">{notice}</p>}

      {!lines.length && (
        <p className="hint">
          Nothing to translate here — this scene has no dialogue or action in it yet.
        </p>
      )}

      {draft.size > 0 || failed.size > 0 ? (
        <>
          <p className="voice__label">
            What each line would say. Correct anything, untick anything, then apply.
          </p>
          <ul className="tr__list">
            {lines.map((el) => {
              const error = failed.get(el.id);
              const text = draft.get(el.id);
              if (text === undefined && !error) return null;
              return (
                <li key={el.id} className={`tr__row${error ? ' tr__row--bad' : ''}`}>
                  <label className="tr__pick">
                    <input
                      type="checkbox"
                      checked={chosen.has(el.id)}
                      disabled={Boolean(error)}
                      onChange={() => toggle(el.id)}
                      aria-label={`Use the translation of “${el.text.slice(0, 40)}”`}
                    />
                    <span className="tr__type">{TYPES[el.type].short}</span>
                  </label>
                  <p className="tr__was">{el.text}</p>
                  {error ? (
                    <p className="tr__error">{error}</p>
                  ) : (
                    <textarea
                      className="tr__now"
                      value={text}
                      rows={Math.min(4, Math.ceil(text.length / 60) || 1)}
                      onChange={(e) => setDraft((m) => new Map(m).set(el.id, e.target.value))}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          <div className="modal__actions voice__actions">
            <span className="voice__saved">
              {chosen.size} of {draft.size} chosen
            </span>
            <button className="btn" onClick={() => setChosen(new Set(draft.keys()))}>All</button>
            <button className="btn" onClick={() => setChosen(new Set())}>None</button>
            <button className="btn btn--primary" onClick={apply} disabled={!chosen.size}>
              Put {chosen.size || 'them'} into the script
            </button>
          </div>
        </>
      ) : null}

      <p className="hint">
        Only dialogue, action and parentheticals are offered — scene headings and character cues
        stay as they are, because a cue that no longer matches its speeches breaks the script.
        Every translated line keeps its original in Line Alternates, so nothing is lost and one
        click puts it back.
        {provider() === 'model' || provider() === 'openai'
          ? ' Your service is a language model: it is asked to translate the line and return it, not to improve it.'
          : ''}
      </p>
    </Modal>
  );
}
