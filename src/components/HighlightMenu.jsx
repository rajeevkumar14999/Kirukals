import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HIGHLIGHTS } from '../screenplay/markup';
import '../styles/highlight.css';

/**
 * What a right click on the page offers: a highlighter, and the clipboard.
 *
 * Drawn on the body rather than in the page, which is zoomed. Nothing in it
 * takes the focus, so what was selected stays selected until it is used.
 */
export default function HighlightMenu({ at, marked, onPick, onCopy, onCut, onClose }) {
  const ref = useRef(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });

  // Kept inside the window when it is opened near an edge.
  useLayoutEffect(() => {
    const { width, height } = ref.current.getBoundingClientRect();
    setPlace({
      left: Math.max(8, Math.min(at.x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(at.y, window.innerHeight - height - 8)),
    });
  }, [at.x, at.y]);

  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
      onClose();
    };
    document.addEventListener('mousedown', away, true);
    document.addEventListener('scroll', onClose, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('mousedown', away, true);
      document.removeEventListener('scroll', onClose, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="hlmenu"
      ref={ref}
      role="menu"
      aria-label="Highlight"
      style={place}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <p>Highlight</p>
      <div className="hlmenu__colours">
        {HIGHLIGHTS.map(({ kind, label }) => (
          <button key={kind} role="menuitem" className={kind} aria-label={label} title={label} onClick={() => onPick(kind)} />
        ))}
      </div>
      <button role="menuitem" disabled={!marked} onClick={() => onPick(null)}>Remove highlight</button>
      <hr />
      <button role="menuitem" onClick={onCut}><span>Cut</span><kbd>Ctrl+X</kbd></button>
      <button role="menuitem" onClick={onCopy}><span>Copy</span><kbd>Ctrl+C</kbd></button>
    </div>,
    document.body,
  );
}
