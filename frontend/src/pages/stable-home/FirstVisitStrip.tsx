/**
 * The strip of words under the yard on a player's first visits
 * (Equoria-7ho8q.5). When to show it, and remembering that it was put away,
 * belong to the page.
 */
import { Link } from 'react-router';

export type FirstVisit = 'welcome' | 'firstDay';

export interface FirstVisitStripProps {
  visit: FirstVisit;
  /** The first-day strip is finished with: a link was followed, or Dismiss. */
  onDone?: () => void;
}

const firstDayLinks = [
  { words: 'Train Your Horse', to: '/training' },
  { words: 'Enter a Competition', to: '/competitions' },
  { words: 'Hire a Groom', to: '/grooms' },
] as const;

const linkClass = 'horse-page-link horse-page-link--standalone';

export function FirstVisitStrip({ visit, onDone }: FirstVisitStripProps) {
  return (
    <section className="yard-strip" aria-labelledby="yard-strip-title">
      <h2 className="yard-strip__title" id="yard-strip-title">
        {visit === 'welcome' ? 'Your Adventure Begins' : 'Getting Started'}
      </h2>
      {visit === 'welcome' ? (
        <>
          <p className="horse-page-text">
            Welcome to Equoria, rider. The stables are warm, the training grounds await, and the
            competition arena calls. Meet your first horse and begin forging a legacy among the
            stars.
          </p>
          <Link to="/world" className={linkClass}>
            Explore the World
          </Link>
        </>
      ) : (
        <div className="yard-strip__links">
          {firstDayLinks.map(({ words, to }) => (
            <Link key={to} to={to} className={linkClass} onClick={onDone}>
              {words}
            </Link>
          ))}
          <button
            type="button"
            className="horse-page-button horse-page-button--quiet"
            onClick={onDone}
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
