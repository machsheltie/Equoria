/**
 * FirstVisitCard — a player's first visits to the stable page (Equoria-7ho8q.6.13):
 * the welcome until the player has finished setting up, then on the first day three
 * things to do, until one is followed or they are dismissed. Horses that need the vet
 * are named above it (Equoria-iua97); for everyone else Tonight's Care does that.
 *
 * Give it only a player whose profile has been read, and a `key` of their own.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { NextActionsBar } from '@/components/hub/NextActionsBar';

/** Set as the wizard ends (OnboardingPage); forgotten with the player (lib/rosterPlace). */
const firstDayKey = 'equoria-day1';

function readFirstDay(): boolean {
  try {
    return window.sessionStorage.getItem(firstDayKey) === '1';
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no first-day mark.
    return false;
  }
}

function forgetFirstDay(): void {
  try {
    window.sessionStorage.removeItem(firstDayKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no mark to forget.
  }
}

const firstDayLinks = [
  {
    words: 'Train Your Horse',
    about: "Build your horse's score in a discipline of your choice",
    to: '/training',
  },
  {
    words: 'Enter a Competition',
    about: 'Test your horse against other riders',
    to: '/competitions',
  },
  {
    words: 'Hire a Groom',
    about: 'A groom cares for your horse each day you press Groom on its page',
    to: '/grooms',
  },
] as const;

export interface FirstVisitCardProps {
  isNewPlayer: boolean;
  firstHorse?: { id: number; name: string };
  /** Dismiss was pressed, and is gone: the page finds focus another place. */
  onDismissed: () => void;
}

export function FirstVisitCard({ isNewPlayer, firstHorse, onDismissed }: FirstVisitCardProps) {
  const [isFirstDay, setIsFirstDay] = useState(readFirstDay);
  if (!isNewPlayer && !isFirstDay) return null;
  const finish = () => {
    forgetFirstDay();
    setIsFirstDay(false);
  };

  return (
    <div className="first-visit">
      <NextActionsBar />
      <section className="first-visit__card" aria-labelledby="first-visit-title">
        <div className="first-visit__head">
          <h2
            className={
              isNewPlayer ? 'first-visit__title first-visit__title--begins' : 'first-visit__title'
            }
            id="first-visit-title"
          >
            {isNewPlayer ? 'Your Adventure Begins' : 'Getting Started'}
          </h2>
          {!isNewPlayer && (
            <button
              type="button"
              className="stable-pill stable-pill--press"
              onClick={() => {
                finish();
                onDismissed();
              }}
            >
              Dismiss
            </button>
          )}
        </div>
        {isNewPlayer ? (
          <>
            <p className="first-visit__words">
              Welcome to Equoria, rider. The stables are warm, the training grounds await, and the
              competition arena calls. Meet your first horse and begin forging a legacy among the
              stars.
            </p>
            <div className="first-visit__links">
              {firstHorse && (
                <Link
                  to={`/horses/${firstHorse.id}`}
                  className="stable-pill stable-pill--press first-visit__first"
                >
                  Meet {firstHorse.name}
                </Link>
              )}
              <Link to="/world" className="stable-pill stable-pill--press">
                Explore the World
              </Link>
            </div>
          </>
        ) : (
          <ul className="first-visit__steps">
            {firstDayLinks.map(({ words, about, to }) => (
              <li key={to}>
                <Link to={to} className="first-visit__step" onClick={finish}>
                  <b>{words}</b> <span>{about}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
