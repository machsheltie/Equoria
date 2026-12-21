/**
 * ParadeShowsPanel (Equoria-6y89o)
 *
 * The Parades tab of the Competition Arena: the open Parades as a parade
 * program, soonest night first. Parades are held only by the game's monthly
 * events and by clubs (P-22), so there is no host control here, and nothing
 * edits or cancels a Parade once it is listed (Q-DESK-801).
 *
 * Composition: the competition-program family (DESIGN.md). Each Parade is one
 * line of the program, led by its parade night, with the entry fee and a
 * quiet "Choose a horse" that opens ParadeEntryDialog. The one gold action of
 * the flow lives in that dialog (the fee on its Enter button). Authored CSS in
 * styles/paradeProgram.css on Celestial Night tokens; no utility classes.
 */

import { type JSX, useState } from 'react';
import { formatDate } from '@/lib/formatDate';
import { useCompetitionsPage } from '@/hooks/api/useCompetitions';
import Currency from '@/components/ui/Currency';
import { Button } from '@/components/ui/button';
import { InlineError, SectionLoading } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import ParadeEntryDialog from './ParadeEntryDialog';
import '@/styles/paradeProgram.css';

/** The list endpoint's largest page; far more Parades than the game holds open at once. */
const paradeListParams = { page: 1, limit: 100, showType: 'parade' as const };

const nightMonth: Intl.DateTimeFormatOptions = { month: 'short', timeZone: 'America/New_York' };
const nightDay: Intl.DateTimeFormatOptions = { day: 'numeric', timeZone: 'America/New_York' };

const ParadeShowsPanel = (): JSX.Element => {
  const { data, isLoading, error, refetch, isFetching } = useCompetitionsPage(paradeListParams);
  const [openShowId, setOpenShowId] = useState<number | null>(null);
  // A stub that ignores showType still never puts a ridden show in the program.
  const parades = (data?.competitions ?? []).filter((show) => show.showType === 'parade');

  return (
    <div className="parade-program" data-testid="parade-shows-panel">
      <header className="parade-program__intro">
        <h2 className="parade-program__title">Tonight&rsquo;s Parade Route</h2>
        <p className="parade-program__lede">
          A Parade is all turnout: a well-groomed horse, its rider in the saddle and up to four
          decorations. The game&rsquo;s monthly events and the clubs hold them; anyone may enter.
        </p>
      </header>

      {isLoading && <SectionLoading label="Loading Parades" minHeight="120px" />}

      {error && (
        <div className="parade-program__error">
          <InlineError message={`Couldn't load the Parades. ${userMessageFor(error).message}`} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            pending={isFetching}
          >
            Try again
          </Button>
        </div>
      )}

      {/* Empty only after a successful fetch, never over a failed one. */}
      {!isLoading && !error && parades.length === 0 && (
        <p className="parade-program__empty" data-testid="parade-empty-state">
          No Parades are open right now. The monthly events and the clubs announce new ones here.
        </p>
      )}

      {parades.length > 0 && (
        <ol className="parade-program__list" aria-label="Open Parades">
          {parades.map((show) => {
            const night = show.runDate ?? show.date;
            return (
              <li
                key={show.id}
                className="parade-program__line"
                data-testid={`parade-row-${show.id}`}
              >
                <p className="parade-program__night" aria-hidden="true">
                  <span className="parade-program__month">{formatDate(night, nightMonth, '')}</span>
                  <span className="parade-program__day">{formatDate(night, nightDay, '?')}</span>
                </p>
                <div className="parade-program__detail">
                  <h3 className="parade-program__name">{show.name}</h3>
                  <p className="parade-program__facts">
                    <span>Parade night {formatDate(night)}</span>
                    {show.closeDate && <span>Entries close {formatDate(show.closeDate)}</span>}
                    <span>
                      {show.currentEntries === 1
                        ? '1 horse entered'
                        : `${show.currentEntries ?? 0} horses entered`}
                    </span>
                  </p>
                </div>
                <p className="parade-program__fee" data-testid={`parade-fee-${show.id}`}>
                  <span className="parade-program__fee-label">Entry</span>{' '}
                  <Currency amount={show.entryFee} zeroLabel="Free" />
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="parade-program__choose"
                  onClick={() => setOpenShowId(show.id)}
                  data-testid={`parade-choose-${show.id}`}
                  aria-label={`Choose a horse for ${show.name}`}
                >
                  Choose a horse
                </Button>
              </li>
            );
          })}
        </ol>
      )}

      {openShowId !== null && (
        <ParadeEntryDialog showId={openShowId} onClose={() => setOpenShowId(null)} />
      )}
    </div>
  );
};

export default ParadeShowsPanel;
