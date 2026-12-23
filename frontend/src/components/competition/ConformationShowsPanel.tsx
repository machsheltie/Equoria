/**
 * ConformationShowsPanel (Equoria-8g4n, 31F-FE-3)
 *
 * The conformation-show entry surface, extracted from the former standalone
 * ConformationShowsPage so it can render as a tab inside
 * CompetitionBrowserPage. Reuses `useCompetitions` (returns all open shows
 * including ridden + conformation) and filters by `showType === 'conformation'`.
 * Each selection opens `ConformationEntryModal` against the chosen horse.
 *
 * This is a pure presentational/data panel — no PageHero, no route concerns —
 * so it can be embedded under the unified competition browser tabs while the
 * standalone /conformation-shows route redirects here.
 */

import { type JSX, useMemo, useState } from 'react';
import { formatDate } from '@/lib/formatDate';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import { useCompetitions } from '@/hooks/api/useCompetitions';
import { useHorses } from '@/hooks/api/useHorses';
import ConformationEntryModal from '@/components/competition/ConformationEntryModal';
import Currency from '@/components/ui/Currency';
import { Button } from '@/components/ui/button';
import { InlineError, SectionLoading } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { horsesForActiveBarn } from './activeBarnHorseFilter';
import '@/styles/conformationShows.css';

interface SelectedEntry {
  show: { id: number; name: string; entryFee: number };
  horse: { id: number; name: string; sex?: string };
}

const ConformationShowsPanel = (): JSX.Element => {
  const {
    data: competitions = [],
    isPending: showsPending,
    error,
    refetch: refetchCompetitions,
    isFetching,
  } = useCompetitions();
  // isPending, not isLoading: a paused fetch (offline, hidden tab) has no list yet either.
  const {
    data: horses = [],
    isPending: horsesPending,
    error: horsesError,
    refetch: refetchHorses,
    isFetching: horsesFetching,
  } = useHorses();
  const { data: customBarnRoster, isError: customBarnRosterFailed } = useCustomBarns();
  const entryHorses = useMemo(
    () => horsesForActiveBarn(horses, customBarnRoster, customBarnRosterFailed),
    [horses, customBarnRoster, customBarnRosterFailed]
  );
  const [selectedShowId, setSelectedShowId] = useState<number | ''>('');
  const [selectedHorseId, setSelectedHorseId] = useState<number | ''>('');
  const [entry, setEntry] = useState<SelectedEntry | null>(null);

  const conformationShows = useMemo(
    () => competitions.filter((c) => c.showType === 'conformation'),
    [competitions]
  );

  // What the two pickers hold now: a choice that has left its list is no longer a choice.
  const show = conformationShows.find((s) => s.id === selectedShowId);
  const horse = entryHorses.find((h) => h.id === selectedHorseId);

  // Why there is nothing to pick, if so (Equoria-wj2no).
  const noHorseReason = (): string | null => {
    if (entryHorses.length > 0) return null;
    if (horsesError) return 'Your horses did not load.';
    if (horsesPending) return 'Your horses are still loading.';
    if (horses.length === 0) return 'You have no horses to enter.';
    const activeBarn = customBarnRoster?.barns.find((barn) => barn.isActive);
    return activeBarn
      ? `Your Active barn, ${activeBarn.name}, has no horses to enter.`
      : 'Your horses are still loading.';
  };
  const noShowReason = (): string | null => {
    if (conformationShows.length > 0) return null;
    if (showsPending) return 'The shows are still loading.';
    return error ? 'The shows did not load.' : 'There is no open show to enter.';
  };
  // With nothing to pick from, say only that; otherwise name what is still to be chosen.
  const stillMissing = (): string | null => {
    if (show && horse) return null;
    const gaps = [noHorseReason(), noShowReason()].filter(Boolean);
    if (gaps.length > 0) return gaps.join(' ');
    if (!horse && !show) return 'Choose a horse and a show to enter.';
    return horse ? 'Choose a show to enter.' : 'Choose a horse to enter.';
  };
  const enterReason = stillMissing();

  const openEntryModal = () => {
    if (!show || !horse) return;
    setEntry({
      show: { id: show.id, name: show.name, entryFee: show.entryFee },
      horse: { id: horse.id, name: horse.name, sex: horse.sex },
    });
  };

  return (
    <div className="conformation-tab" data-testid="conformation-shows-panel">
      <p className="conformation-tab__intro">
        Compete on the conformation circuit — judges score type, balance, and movement regardless of
        training discipline. Title points earned here add a permanent breeding-value boost to your
        horse.
      </p>

      <div className="conformation-tab__choices">
        <label>
          <span className="conformation-tab__label">Horse</span>
          <select
            value={selectedHorseId === '' ? '' : String(selectedHorseId)}
            onChange={(e) =>
              setSelectedHorseId(e.target.value === '' ? '' : Number(e.target.value))
            }
            className="conformation-tab__select"
            data-testid="conformation-horse-select"
          >
            <option value="">Select a horse…</option>
            {entryHorses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span className="conformation-tab__label">Conformation Show</span>
          <select
            value={selectedShowId === '' ? '' : String(selectedShowId)}
            onChange={(e) => setSelectedShowId(e.target.value === '' ? '' : Number(e.target.value))}
            disabled={showsPending || conformationShows.length === 0}
            className="conformation-tab__select"
            data-testid="conformation-show-select"
          >
            <option value="">Select a show…</option>
            {conformationShows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — {competitionDisciplineLabel(s.discipline)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="conformation-tab__error">
          <InlineError
            message={`Couldn't load the conformation shows. ${userMessageFor(error).message}`}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetchCompetitions()}
            pending={isFetching}
          >
            Try again
          </Button>
        </div>
      )}

      {horsesError && entryHorses.length === 0 && (
        <div className="conformation-tab__error">
          <InlineError
            message={`Couldn't load your horses. ${userMessageFor(horsesError).message}`}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Try again: horses"
            onClick={() => void refetchHorses()}
            pending={horsesFetching}
          >
            Try again
          </Button>
        </div>
      )}

      <div className="conformation-tab__enter">
        <Button
          type="button"
          onClick={openEntryModal}
          disabled={!show || !horse}
          aria-describedby={enterReason ? 'conformation-enter-reason' : undefined}
          data-testid="conformation-open-entry"
        >
          Enter Show
        </Button>
        {/* Always on the page, so a screen reader hears the words change. */}
        <div role="status" className="conformation-tab__reason">
          {enterReason && (
            <p
              id="conformation-enter-reason"
              className="conformation-tab__quiet"
              data-testid="conformation-enter-reason"
            >
              {enterReason}
            </p>
          )}
        </div>
      </div>

      <section aria-label="Open conformation shows">
        <h2 className="conformation-tab__heading">Open Shows</h2>
        {showsPending && <SectionLoading label="Loading conformation shows" minHeight="80px" />}
        {/* EMPTY only via a successful fetch — never over a failed one. */}
        {!showsPending && !error && conformationShows.length === 0 && (
          <p className="conformation-tab__quiet" data-testid="conformation-empty-state">
            No open conformation shows. Check back later.
          </p>
        )}
        {!showsPending && conformationShows.length > 0 && (
          <ul className="conformation-tab__shows">
            {conformationShows.map((s) => (
              <li
                key={s.id}
                className="conformation-tab__show"
                data-testid={`conformation-show-row-${s.id}`}
              >
                <div className="conformation-tab__show-words">
                  <div className="conformation-tab__show-name">{s.name}</div>
                  <div className="conformation-tab__quiet">
                    {competitionDisciplineLabel(s.discipline)} · {formatDate(s.date)}
                  </div>
                </div>
                {/* Equoria-wgfbf: entry debits this fee (Equoria-mwjst). */}
                <span data-testid={`conformation-show-fee-${s.id}`}>
                  Entry: <Currency amount={s.entryFee} zeroLabel="Free" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {entry && (
        <ConformationEntryModal
          isOpen={true}
          onClose={() => setEntry(null)}
          show={entry.show}
          horse={entry.horse}
        />
      )}
    </div>
  );
};

export default ConformationShowsPanel;
