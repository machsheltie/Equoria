/**
 * The list side of the Training Grounds (Equoria-dcpyc.11, piece T2; Q-DESK-1215 A): the four
 * groups, search, "Entered in shows" and the horses, 50 at a time. The page owns the group and
 * the chosen horse; `note` is its line about the last session. `onRead` tells it what a read
 * of the whole group found, and `onSearch` that the player is searching. `away` says the list
 * is out of sight, behind a phone's open horse.
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { useTrainingHorses } from '@/hooks/api/useTrainingGrounds';
import type { TrainingGroup, TrainingListData, TrainingListHorse } from '@/lib/api/trainingGrounds';
import { userMessageFor } from '@/lib/http/userMessage';
import { ignoreHeldEnter } from './heldEnter';
import { HorseLine } from './HorseLine';
import { ReadAgain } from './ReadAgain';
import { useFocusAfterTryAgain } from './useFocusAfterTryAgain';
import { useReadWhenReady } from './useReadWhenReady';
import { isEmptyStable } from './words';
import './trainingGrounds.css';

const groups: [TrainingGroup, string][] = [
  ['ready', 'Ready'],
  ['trained', 'Trained'],
  ['noTrainer', 'No trainer'],
  ['ineligible', 'Ineligible'],
];

/** How long typing rests before the name is asked for. */
const typingRestMs = 300;

/** How long a list stands in sight before the line on it is written. */
const quietMs = 100;

/** Notes in `hadFocus`, just before it goes, whether keyboard focus was on it. */
function MoreButton({
  hadFocus,
  ...button
}: ComponentProps<'button'> & { hadFocus: RefObject<boolean> }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      hadFocus.current = element !== null && element === document.activeElement;
    };
  }, [hadFocus]);
  return (
    <button
      ref={ref}
      type="button"
      className="tg-finder__more"
      onKeyDown={ignoreHeldEnter}
      {...button}
    />
  );
}

interface HorseFinderProps {
  group: TrainingGroup;
  onGroupChange: (_group: TrainingGroup) => void;
  selectedId: number | null;
  onPick: (_horse: TrainingListHorse) => void;
  note?: string;
  onRead?: (_first: TrainingListData) => void;
  onSearch?: () => void;
  /** The first-visit tour rings the first horse. */
  tourRow?: boolean;
  away?: boolean;
  /** Said to a player with no horses, under the words that say so. */
  noHorses?: ReactNode;
}

export function HorseFinder({
  group,
  onGroupChange,
  selectedId,
  onPick,
  note,
  onRead,
  onSearch,
  tourRow,
  away = false,
  noHorses,
}: HorseFinderProps) {
  const [typed, setTyped] = useState('');
  const [find, setFind] = useState('');
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFind(typed.trim()), typingRestMs);
    return () => clearTimeout(timer);
  }, [typed]);

  const list = useTrainingHorses({ group, find, entered });
  const fresh = list.data?.pages[0]?.counts;
  // The counts are of the whole stable: they stay while another group is read.
  const [counts, setCounts] = useState<TrainingListData['counts']>();
  if (fresh && fresh !== counts) setCounts(fresh);

  // Not rows kept from an earlier visit or an earlier search: only what has just been read.
  const first = list.data?.pages[0];
  const isWholeGroup = !find && !entered && !list.isPlaceholderData;
  const isJustRead = isWholeGroup && list.isFetchedAfterMount && !list.isError;
  useEffect(() => {
    if (isJustRead && first) onRead?.(first);
  }, [isJustRead, first, onRead]);

  const horses = list.data?.pages.flatMap((page) => page.horses) ?? [];
  useReadWhenReady(horses.map((horse) => horse.nextEligibleAt));

  // A pick takes the last line's words away but not its room, or the list would jump under a
  // double click. trainingGrounds.css keeps the room with the words drawn unseen.
  // A change of group changes the whole list, and gives the room back.
  const [lastNote, setLastNote] = useState(note);
  const [noteGroup, setNoteGroup] = useState(group);
  if (group !== noteGroup) {
    setNoteGroup(group);
    setLastNote(note);
  } else if (note && note !== lastNote) setLastNote(note);

  // A screen reader hears only what is written on a list already in sight: a line that came
  // while the list was away is written again, in the room kept for it, once the list is back.
  const [wasAway, setWasAway] = useState(away);
  const [isQuiet, setIsQuiet] = useState(false);
  if (away !== wasAway) {
    setWasAway(away);
    setIsQuiet(!away);
  }
  useEffect(() => {
    if (!isQuiet) return undefined;
    const timer = setTimeout(() => setIsQuiet(false), quietMs);
    return () => clearTimeout(timer);
  }, [isQuiet]);

  // With the last page "Show more horses" goes. If keyboard focus was on it, the first new
  // horse takes it, or the last horse when there is no new one.
  const rows = useRef<HTMLUListElement>(null);
  const firstNew = useRef(-1);
  const moreHadFocus = useRef(false);
  useLayoutEffect(() => {
    if (!moreHadFocus.current) return;
    moreHadFocus.current = false;
    const items = [...(rows.current?.children ?? [])];
    (items[firstNew.current] ?? items.at(-1))?.querySelector('button')?.focus();
  });
  const showMore = () => {
    if (list.isFetchingNextPage) return;
    firstNew.current = horses.length;
    void list.fetchNextPage();
  };

  // After a Try Again that worked, the open group takes keyboard focus: on a phone, search
  // would bring the keyboard up.
  const openGroup = useRef<HTMLButtonElement>(null);
  const tryAgain = useFocusAfterTryAgain(() => (list.isPending ? null : openGroup.current));

  const groupName = groups.find(([key]) => key === group)![1];
  const isSearch = Boolean(find || entered);
  const hasNoHorses = !isSearch && counts !== undefined && isEmptyStable(counts);
  const emptyWords = () => {
    if (isSearch) return `No horses match this search in ${groupName}.`;
    return hasNoHorses ? 'You have no horses to train yet.' : `No horses in ${groupName}.`;
  };

  return (
    <div className="tg-finder">
      <header className="tg-finder__scene">
        <h1 className="tg-finder__title type-announcer-title">Training Grounds</h1>
      </header>
      <nav className="tg-finder__groups" aria-label="Training status">
        {groups.map(([key, label]) => (
          <button
            key={key}
            ref={group === key ? openGroup : undefined}
            type="button"
            className="tg-finder__group"
            aria-pressed={group === key}
            onClick={() => onGroupChange(key)}
          >
            {counts ? `${label} ${counts[key]}` : label}
          </button>
        ))}
      </nav>
      <div className="tg-finder__tools">
        <input
          type="search"
          className="tg-finder__find"
          placeholder="Find a horse"
          aria-label="Find a horse by name"
          maxLength={100}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            onSearch?.();
          }}
        />
        <label className="tg-finder__entered">
          <input
            type="checkbox"
            checked={entered}
            onChange={(event) => {
              setEntered(event.target.checked);
              onSearch?.();
            }}
          />
          Entered in shows
        </label>
      </div>
      {/* Always here, so a screen reader hears the line when it is written. */}
      <p className="tg-finder__note" role="status" data-last={lastNote || undefined}>
        {isQuiet ? '' : note}
      </p>
      {list.isRefetchError && horses.length > 0 && (
        <ReadAgain
          className="tg-finder__stale"
          words="We couldn’t read your horses again."
          failures={list.errorUpdateCount}
          reading={list.isFetching}
          onTryAgain={() => tryAgain(list.refetch)}
        />
      )}
      <div className="tg-finder__herd">
        {list.isPending ? (
          <SectionLoading />
        ) : list.isError && horses.length === 0 ? (
          <ErrorState
            title="Unable to load your horses"
            message={userMessageFor(list.error).message}
            retry={{ label: 'Try Again', onClick: () => tryAgain(list.refetch) }}
          />
        ) : horses.length === 0 ? (
          <>
            <p className="tg-finder__empty">{emptyWords()}</p>
            {hasNoHorses && noHorses}
          </>
        ) : (
          <>
            <ul ref={rows} className="tg-finder__list" aria-label="Horses">
              {horses.map((horse, index) => (
                <li key={horse.id}>
                  <HorseLine
                    horse={horse}
                    selected={horse.id === selectedId}
                    onPick={onPick}
                    tourTarget={tourRow && index === 0}
                  />
                </li>
              ))}
            </ul>
            {list.isFetchNextPageError && (
              <p className="tg-finder__empty" role="alert">
                {userMessageFor(list.error).message}
              </p>
            )}
            {list.hasNextPage && (
              <MoreButton
                hadFocus={moreHadFocus}
                aria-disabled={list.isFetchingNextPage || undefined}
                onClick={showMore}
              >
                Show more horses
              </MoreButton>
            )}
          </>
        )}
      </div>
    </div>
  );
}
