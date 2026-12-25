import { useMemo } from 'react';
import { Modal } from './Dialogs';
import { REVISIONS, countMarks, revisedPages } from '../screenplay/revisions';
import { paginate } from '../screenplay/paginate';
import '../styles/tools.css';

/**
 * Revisions and locked pages — what a script needs once a crew has it.
 *
 * Two switches, and they are deliberately separate. Marking records what
 * changed from now on. Locking freezes the page numbers, so that page 42
 * goes on meaning page 42 to everyone holding a schedule, and anything
 * written into it afterwards becomes 42A rather than pushing the rest of
 * the script down a page.
 *
 * Neither changes a word of the script, and both can be undone — which is
 * said on the page here, because a writer meeting this for the first time
 * is reasonably afraid of it.
 */
export default function RevisionsDialog({ doc, onChange, onClear, onLock, onClose }) {
  const marking = doc.revisions?.marking || false;
  const current = doc.revisions?.current || 'blue';
  const lock = doc.lock || null;

  const tally = useMemo(() => countMarks(doc.elements), [doc.elements]);
  const layout = useMemo(() => paginate(doc.elements, lock), [doc.elements, lock]);
  const pages = useMemo(
    () => revisedPages(doc.elements, layout.pageOf).map((n) => layout.labels[n - 1]),
    [doc.elements, layout],
  );
  const extras = layout.labels.filter((l) => /[A-Z]$/.test(l));

  return (
    <Modal title="Revisions" onClose={onClose}>
      <div className="rev">
        <label className="rev__switch">
          <input
            type="checkbox"
            checked={marking}
            onChange={(e) => onChange({ marking: e.target.checked, current })}
          />
          <span>Mark every line I change from now on</span>
        </label>

        <label className="rev__field">
          <span>Current revision</span>
          <select
            value={current}
            onChange={(e) => onChange({ marking, current: e.target.value })}
          >
            {REVISIONS.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>

        <p className="rev__hint">
          Lines you change are given an asterisk in the margin, in the colour of the
          current revision. The asterisk prints. Nothing else about the line changes.
        </p>

        {tally.length > 0 ? (
          <ul className="rev__tally">
            {tally.map((r) => (
              <li key={r.id}>
                <span className="rev__swatch" style={{ background: r.paper, borderColor: r.ink }} />
                <strong>{r.name}</strong>
                <span>{r.count} {r.count === 1 ? 'line' : 'lines'}</span>
                <button className="btn btn--small" onClick={() => onClear(r.id)}>Clear</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rev__hint">No lines are marked.</p>
        )}

        {pages.length > 0 && (
          <p className="rev__hint">
            Pages carrying a mark: {pages.join(', ')} — these are the pages a production
            would reissue.
          </p>
        )}

        <hr className="rev__rule" />

        <label className="rev__switch">
          <input type="checkbox" checked={Boolean(lock)} onChange={(e) => onLock(e.target.checked)} />
          <span>Lock the page numbers where they are</span>
        </label>
        <p className="rev__hint">
          {lock
            ? `Locked. Pages keep the numbers they had, and anything written into a full page
               continues onto an A-page.${extras.length ? ` So far: ${extras.join(', ')}.` : ''}`
            : `Once a script is out to a crew, a page number is an address. Lock it before you
               start rewriting and nobody has to re-mark a schedule.`}
        </p>

        {tally.length > 0 && (
          <button className="btn" onClick={() => onClear(null)}>Clear every mark</button>
        )}
      </div>
    </Modal>
  );
}
