import { useEffect, useRef } from 'react';
import '../styles/tabs.css';

/** The scripts that are open, one tab each, and a way to open another. */
export default function ProjectTabs({ tabs, current, onSelect, onClose, onAdd }) {
  const here = useRef(null);

  useEffect(() => {
    here.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current, tabs.length]);

  return (
    <nav className="ptabs" aria-label="Open projects">
      <ul>
        {tabs.map(({ id, name }) => {
          const on = id === current;
          return (
            <li
              key={id}
              ref={on ? here : null}
              className={on ? 'is-on' : ''}
              // Middle-click closes, as it does on every other kind of tab.
              onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
              onAuxClick={(e) => { if (e.button === 1) onClose(id); }}
            >
              <button className="ptabs__name" aria-current={on ? 'page' : undefined} title={name} onClick={() => onSelect(id)}>
                {name || 'Untitled'}
              </button>
              {tabs.length > 1 && (
                <button
                  className="ptabs__close"
                  onClick={() => onClose(id)}
                  aria-label={`Close ${name || 'Untitled'}`}
                  title="Close this tab. The script stays in your portfolio."
                >
                  ✕
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button className="ptabs__add" onClick={onAdd} aria-label="Open another project" title="Open another project">
        +
      </button>
    </nav>
  );
}
