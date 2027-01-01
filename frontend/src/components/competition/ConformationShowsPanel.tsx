/**
 * ConformationShowsPanel (Equoria-8g4n, 31F-FE-3)
 *
 * The conformation-show entry surface, extracted from the former standalone
 * ConformationShowsPage so it can render as a tab inside
 * CompetitionBrowserPage. Reuses `useCompetitions`, asking the server for the
 * open Conformation shows only (Equoria-1zcp8).
 * Each selection opens `ConformationEntryModal` against the chosen horse.
 *
 * This is a pure presentational/data panel — no PageHero, no route concerns —
 * so it can be embedded under the unified competition browser tabs while the
 * standalone /conformation-shows route redirects here.
 */

import {
  type JSX,
  type MouseEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { formatDate } from '@/lib/formatDate';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import { onlineManager } from '@tanstack/react-query';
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
  show: { id: number; name: string; entryFee: number; requirement?: string; prizeNote?: string };
  horse: { id: number; name: string; sex?: string };
}

interface LoadFailureProps {
  /** What failed, or null while nothing has. */
  message: string | null;
  buttonName?: string;
  /** The query has answered with a list, and no error. */
  loaded: boolean;
  /** When it last failed: a second failure is announced again. */
  failedAt: number;
  fetching: boolean;
  retry: () => unknown;
  /** The lists to hand focus to once the load works, first usable one wins. */
  focusAfter: RefObject<HTMLSelectElement | null>[];
}

/**
 * A failed load and its Try again (Equoria-5p7ks). A refetch with nothing
 * loaded clears the query's error, so the words are held here until the list
 * arrives: the pressed button stays on the page and keeps a keyboard player's
 * focus.
 */
const LoadFailure = ({
  message,
  buttonName,
  loaded,
  failedAt,
  fetching,
  retry,
  focusAfter,
}: LoadFailureProps) => {
  const [held, setHeld] = useState<string | null>(null);
  // The player pressed this Try again, and whether focus is on it now (Equoria-1kzji).
  const pressed = useRef(false);
  const onButton = useRef(false);
  const words = message ?? (loaded ? null : held);

  useEffect(() => {
    if (!loaded) return;
    setHeld(null);
    const keepPlace = pressed.current && onButton.current;
    pressed.current = false;
    onButton.current = false;
    if (!keepPlace) return;
    // Only when the button took the focus with it, never from somewhere else.
    if (document.activeElement !== document.body) return;
    focusAfter
      .map((ref) => ref.current)
      .find((list) => list && !list.disabled)
      ?.focus();
  }, [loaded, focusAfter]);

  if (words === null) return null;

  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (fetching) return;
    // Some browsers do not focus a clicked button: then there is no place to keep.
    pressed.current = true;
    onButton.current = document.activeElement === event.currentTarget;
    setHeld(words);
    void retry();
  };

  return (
    <div className="conformation-tab__error">
      <InlineError key={failedAt} message={words} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={buttonName}
        aria-disabled={fetching}
        aria-busy={fetching}
        onClick={press}
        onFocus={() => {
          onButton.current = true;
        }}
        onBlur={(event) => {
          // A window switch also blurs, but leaves the button the active element.
          if (document.activeElement !== event.currentTarget) onButton.current = false;
        }}
      >
        Try again
      </Button>
    </div>
  );
};

const ConformationShowsPanel = (): JSX.Element => {
  const {
    data: competitions = [],
    isPending: showsPending,
    error,
    refetch: refetchCompetitions,
    isFetching,
    fetchStatus: showsFetchStatus,
    errorUpdatedAt: showsFailedAt,
  } = useCompetitions({ showType: 'conformation' });
  // isPending, not isLoading: a paused fetch (offline, hidden tab) has no list yet either.
  const {
    data: horses = [],
    isPending: horsesPending,
    error: horsesError,
    refetch: refetchHorses,
    isFetching: horsesFetching,
    errorUpdatedAt: horsesFailedAt,
  } = useHorses();
  const { data: customBarnRoster, isError: customBarnRosterFailed } = useCustomBarns();
  const entryHorses = useMemo(
    () => horsesForActiveBarn(horses, customBarnRoster, customBarnRosterFailed),
    [horses, customBarnRoster, customBarnRosterFailed]
  );
  const [selectedShowId, setSelectedShowId] = useState<number | ''>('');
  const [selectedHorseId, setSelectedHorseId] = useState<number | ''>('');
  const [entry, setEntry] = useState<SelectedEntry | null>(null);
  const horseSelect = useRef<HTMLSelectElement>(null);
  const showSelect = useRef<HTMLSelectElement>(null);
  // A short wait, so a screen reader meets the empty status region before its words arrive.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 100);
    return () => window.clearTimeout(timer);
  }, []);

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
      show: {
        id: show.id,
        name: show.name,
        entryFee: show.entryFee,
        requirement: show.requirement,
        prizeNote: show.prizeNote,
      },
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
            ref={horseSelect}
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
            ref={showSelect}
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

      <LoadFailure
        message={
          error ? `Couldn't load the conformation shows. ${userMessageFor(error).message}` : null
        }
        loaded={!showsPending && !error}
        failedAt={showsFailedAt}
        fetching={isFetching}
        retry={refetchCompetitions}
        focusAfter={[showSelect, horseSelect]}
      />

      <LoadFailure
        message={
          horsesError && entryHorses.length === 0
            ? `Couldn't load your horses. ${userMessageFor(horsesError).message}`
            : null
        }
        buttonName="Try again: horses"
        loaded={!horsesPending && !horsesError}
        failedAt={horsesFailedAt}
        fetching={horsesFetching}
        retry={refetchHorses}
        focusAfter={[horseSelect]}
      />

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
        {/* Always on the page, so a screen reader hears the line arrive. */}
        <div role="status">
          {mounted &&
            showsPending &&
            showsFetchStatus === 'paused' &&
            !onlineManager.isOnline() && (
              <p className="conformation-tab__quiet">
                No connection. The shows will load when it returns.
              </p>
            )}
        </div>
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
                  {s.requirement && <div>{s.requirement}</div>}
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
