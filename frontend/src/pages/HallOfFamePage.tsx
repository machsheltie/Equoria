/**
 * Hall of Fame (Equoria-vb1n0, owner rulings 2026-10-28, q257-q259), as a gallery at
 * night (Equoria-r7nhc; Q-DESK-1035 A).
 *
 * It is for the best of the best, not every retired horse. On one dark slate wall:
 *
 *   the archway  the newest horse to join, in the lantern light
 *   the board    this week's nominees and any run-off, one vote per round
 *   the wall     the eight horses before the newest, in frames
 *   the roll     every earlier horse, by the year it joined
 *
 * Each name opens that horse's page. Vote counts are not shown.
 */

import { useEffect, useRef } from 'react';
import { CrestBadge } from '@/components/crest/CrestBadge';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { useHallOfFameCrests } from '@/hooks/api/useCrestBadges';
import { useHallOfFame } from '@/hooks/api/useHallOfFame';
import type { HallOfFameHorse } from '@/lib/api/hallOfFame';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/horsePage.css';
import { HallArchway } from './hall-of-fame/HallArchway';
import { HallBallot } from './hall-of-fame/HallBallot';
import './hall-of-fame/hallPage.css';
import { splitHallRecord } from './hall-of-fame/hallRecord';
import { HallRoll } from './hall-of-fame/HallRoll';
import { HallWall } from './hall-of-fame/HallWall';

const HallOfFamePage = () => {
  const hall = useHallOfFame();
  const held = hall.data;
  const badges = useHallOfFameCrests(held !== undefined);
  const { newest, wall, roll } = splitHallRecord(held?.inductees ?? []);

  const title = useRef<HTMLHeadingElement>(null);
  const hasRetried = useRef(false);
  const tryAgain = () => {
    hasRetried.current = true;
    void hall.refetch();
  };
  useEffect(() => {
    // The pressed Try Again has left with its message: the title takes the focus.
    if (!hall.isSuccess || !hasRetried.current) return;
    hasRetried.current = false;
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, [hall.isSuccess]);

  /**
   * The owner's small crest. It shows only when the server's name for that crest is the
   * name on the line, so a horse sold between the two reads never wears the wrong one.
   */
  const crestFor = ({ horseId, ownerName }: HallOfFameHorse) => {
    const entry = badges.crests[horseId];
    if (!entry?.crest || !ownerName || entry.ownerName !== ownerName) return null;
    return <CrestBadge catalog={badges.catalog} crest={entry.crest} />;
  };

  const isClosed = hall.isError && !held;

  return (
    <div className={isClosed ? 'hall-page hall-page--closed' : 'hall-page'}>
      <header className="hall-page__head">
        <h1 ref={title} tabIndex={-1} className="hall-page__title">
          Hall of Fame
        </h1>
        <p className="hall-page__lede">
          The best of the best. Each week the players choose one retired horse to join the horses
          honored here.
        </p>
        {held && held.rounds.length > 0 && (
          <a
            className="horse-page-link horse-page-link--standalone hall-page__to-vote"
            href="#hof-nominees"
          >
            Go to this week&apos;s vote
          </a>
        )}
      </header>

      <div className="hall-page__stale" role="status">
        {held && hall.isError && (
          <div className="horse-page-notice horse-page-notice--warning">
            <p>The Hall of Fame may be out of date. {userMessageFor(hall.error).message}</p>
            <button
              type="button"
              className="horse-page-button"
              aria-busy={hall.isFetching || undefined}
              aria-disabled={hall.isFetching || undefined}
              onClick={() => {
                if (!hall.isFetching) tryAgain();
              }}
            >
              Try Again
            </button>
          </div>
        )}
      </div>

      <div className="hall-page__front">
        <HallArchway reading={!held} newest={newest} crest={newest && crestFor(newest)} />
        {!held && (
          <div className="hall-page__waiting">
            {hall.isError ? (
              <ErrorState
                title="The Hall of Fame could not be opened"
                message={userMessageFor(hall.error).message}
                retry={{ label: 'Try Again', onClick: tryAgain }}
              />
            ) : (
              <SectionLoading label="Opening the Hall of Fame" />
            )}
          </div>
        )}
        {/* Always here: it holds the player's vote, and what became of it. */}
        <HallBallot crestFor={crestFor} />
      </div>

      <HallWall horses={wall} crestFor={crestFor} />
      <HallRoll years={roll} crestFor={crestFor} />
    </div>
  );
};

export default HallOfFamePage;
