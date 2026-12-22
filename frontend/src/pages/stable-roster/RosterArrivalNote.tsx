/**
 * The slate note on the Horse Roster when it was opened from a Stable Rounds
 * line (Equoria-7ho8q.4): which line, how many of the stable, and the way out.
 */
import '@/styles/horsePage.css';
import './rosterArrivalNote.css';

interface RosterArrivalNoteProps {
  /** The slate line's words. */
  name: string;
  /** Null while unknown: shown as a dash, never 0. */
  count: number | null;
  total: number | null;
  onShowAll: () => void;
}

export function RosterArrivalNote({ name, count, total, onShowAll }: RosterArrivalNoteProps) {
  return (
    <div className="roster-arrival" data-testid="roster-arrival">
      <p className="roster-arrival__line">
        From your Stable Rounds: <strong>{name}</strong>, {count ?? '—'} of {total ?? '—'}
      </p>
      <button type="button" className="horse-page-link roster-arrival__all" onClick={onShowAll}>
        Show All Horses
      </button>
    </div>
  );
}
