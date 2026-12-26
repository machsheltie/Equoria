/**
 * StableTools — the row that stays with the horses on the stable page
 * (Equoria-7ho8q.6.6), from Stacey's approved pictures (Q-DESK-1108 A): the
 * tabs, Find a horse, Sort, Needs Care, and grid or list, with Refine (the five
 * filters of Q-DESK-849) in the drawn style.
 *
 * On a phone, Find a horse and Refine have a thin row of their own above the
 * pinned one, which scrolls away, and Sort is two pills that turn their own
 * order round.
 *
 * The choices live in the page link (useRosterView); nothing is decided here.
 * Renders inside <Tabs>, beside the horses, and returns its rows side by side so
 * that the pinned one can stay as long as the page does.
 */
import React from 'react';
import { Heart, LayoutGrid, List, Search } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { useRosterView } from '@/hooks/useRosterView';
import type { HorseCardData } from '@/lib/api-client';
import {
  ledgerColumnNames,
  ledgerSortWords,
  rosterFilterKeys,
  type LedgerOrder,
  type RosterChoices,
} from '@/lib/rosterOrder';
import {
  clearRosterChoices,
  narrowRoster,
  rosterBarnWords,
  rosterIsNarrowed,
  rosterSummaryWords,
} from '@/lib/rosterRefine';
import {
  RefineRoster,
  refineBoardMedia,
  useRefineIsBoard,
} from '@/pages/stable-roster/RefineRoster';
import { careSideMedia, phoneSceneMedia } from './stableArt';
import { StableTabs } from './StableTabs';
import './stableScene.css';
import './stableTools.css';

/**
 * The order the cards stand in. The stable page starts with the youngest first,
 * so that retired horses do not lead; the link's own word for "not chosen" is
 * `roster`.
 */
export function stableCardOrder(order: string): string {
  return order === 'roster' ? 'youngest' : order;
}

/**
 * Refine is a panel only where Tonight's Care stands for it to lie over: beside
 * the grid on a wide screen. On anything narrower, and in the list view, which has
 * the whole width, it would lie over the tools. Very large text gets the view.
 */
const refinePanelMedia = `${careSideMedia} and ${refineBoardMedia}`;

const sortChoices: { value: string; words: string; list: LedgerOrder }[] = [
  { value: 'youngest', words: 'Sort: Age', list: { column: 'age', direction: 'ascending' } },
  {
    value: 'oldest',
    words: 'Sort: Age, oldest first',
    list: { column: 'age', direction: 'descending' },
  },
  { value: 'name-asc', words: 'Sort: Name', list: { column: 'horse', direction: 'ascending' } },
  {
    value: 'name-desc',
    words: 'Sort: Name, Z–A',
    list: { column: 'horse', direction: 'descending' },
  },
];

type View = Pick<
  ReturnType<typeof useRosterView>,
  | 'barn'
  | 'dropUnopenedBarn'
  | 'isLoading'
  | 'mode'
  | 'setMode'
  | 'portraitOrder'
  | 'setPortraitOrder'
  | 'ledgerOrder'
  | 'setLedgerOrder'
  | 'filters'
  | 'search'
  | 'setSearch'
  | 'setChoices'
  | 'refineOpen'
  | 'setRefineOpen'
  | 'riderAssignments'
>;

export interface StableToolsProps {
  view: View;
  /** Every horse the player has. Undefined until they are read. */
  stable: HorseCardData[] | undefined;
  /** The horses of the open tab or barn, before the filters and search. */
  horses: HorseCardData[] | undefined;
  /** The name of the player's own barn when one is open. */
  barnName?: string;
  ridersFailed?: boolean;
  onRetryRiders?: () => void;
  /** The moment the page counts its days from. */
  now: number;
}

interface SortProps {
  /** One of the four, or a list column the pills do not offer. */
  current: string;
  onSort: (value: string) => void;
}

/**
 * A computer's one pill: the words are drawn, the native list lies over them. As
 * on a phone, the point turns with the order, so the pill stays one width and the
 * row one line; the list says each order in full.
 */
function SortList({ current, onSort }: SortProps) {
  const chosen = sortChoices.find(({ value }) => value === current);
  const words = `Sort: ${ledgerColumnNames[current as LedgerOrder['column']]}`;
  const seen = chosen ? (chosen.list.column === 'age' ? 'Sort: Age' : 'Sort: Name') : words;
  const isTurned = chosen?.list.direction === 'descending';
  return (
    <span className="stable-pill stable-sort">
      <span aria-hidden="true">{seen}</span>
      <span className="stable-sort__point" data-turned={isTurned || undefined} aria-hidden="true" />
      <select
        className="stable-sort__list"
        aria-label="Sort horses"
        value={current}
        onChange={(event) => onSort(event.target.value)}
      >
        {!chosen && <option value={current}>{words}</option>}
        {sortChoices.map(({ value, words: each }) => (
          <option key={value} value={value}>
            {each}
          </option>
        ))}
      </select>
    </span>
  );
}

const phoneSorts = [
  {
    word: 'Age',
    first: 'youngest',
    turned: 'oldest',
    firstWords: 'youngest first',
    turnedWords: 'oldest first',
  },
  {
    word: 'Name',
    first: 'name-asc',
    turned: 'name-desc',
    firstWords: 'A to Z',
    turnedWords: 'Z to A',
  },
];

/** A phone's two pills, as drawn: each turns its own order round. */
function SortPills({ current, onSort }: SortProps) {
  return phoneSorts.map(({ word, first, turned, firstWords, turnedWords }) => {
    const isTurned = current === turned;
    return (
      <button
        key={word}
        type="button"
        className="stable-pill stable-pill--press"
        aria-label={`Sort: ${word}, ${isTurned ? turnedWords : firstWords}`}
        aria-pressed={isTurned || current === first}
        onClick={() => onSort(current === first ? turned : first)}
      >
        Sort: {word}
        <span
          className="stable-sort__point"
          data-turned={isTurned || undefined}
          aria-hidden="true"
        />
      </button>
    );
  });
}

/** What is narrowing the horses, in words; null when nothing is. */
function summaryWords(
  view: View,
  choices: RosterChoices,
  horses: HorseCardData[],
  barnName: string | undefined,
  now: number
): React.ReactNode {
  if (!rosterIsNarrowed(choices)) return null;
  const on = rosterFilterKeys.filter((key) => choices.filters[key]);
  const onlyCare =
    view.barn === 'all' &&
    on.length === 1 &&
    choices.filters.health === 'needsCare' &&
    !choices.search.trim();
  if (!onlyCare) {
    const barn = rosterBarnWords(view.barn, barnName);
    return rosterSummaryWords(barn, horses, choices, view.riderAssignments, now);
  }
  const left = narrowRoster(horses, choices, view.riderAssignments, now).length;
  return (
    <>
      Needs care: <b>{left.toLocaleString()}</b> of {horses.length.toLocaleString()}
    </>
  );
}

/**
 * While Refine is a view of its own, nothing under it can be reached: everything
 * beside this piece, up to the page's main part, is made inert.
 */
function useCovered(isCovered: boolean) {
  const own = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!isCovered) return undefined;
    const made: Element[] = [];
    for (
      let part: Element | null = own.current;
      part?.parentElement && !part.matches('main, body > *');
      part = part.parentElement
    ) {
      for (const beside of part.parentElement.children) {
        if (beside === part || beside.hasAttribute('inert')) continue;
        beside.setAttribute('inert', '');
        made.push(beside);
      }
    }
    return () => made.forEach((element) => element.removeAttribute('inert'));
  }, [isCovered]);
  return own;
}

/**
 * Keeps the pinned row's measured height for stableTools.css: it takes one line
 * or more with the width, the counts and the player's text size, and a horse
 * reached with the keyboard must stop clear of all of it.
 */
function useBarHeight() {
  const bar = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!bar.current || typeof ResizeObserver === 'undefined') return undefined;
    const { style } = document.documentElement;
    const observer = new ResizeObserver(([{ target }]) => {
      const { height } = target.getBoundingClientRect();
      style.setProperty('--stable-bar-height', `${Math.ceil(height)}px`);
    });
    observer.observe(bar.current);
    return () => {
      observer.disconnect();
      style.removeProperty('--stable-bar-height');
    };
  }, []);
  return bar;
}

/**
 * List view pressed beside the open panel: the list has no room for the panel, and
 * the player asked for the list, so Refine closes instead of covering it. It closes
 * once the list is drawn, since both write the page's address.
 */
function usePanelLeaves(view: View, isList: boolean) {
  const [isLeaving, setIsLeaving] = React.useState(false);
  const isOpen = view.refineOpen;
  const { setRefineOpen } = view;
  const close = React.useRef(setRefineOpen);
  React.useLayoutEffect(() => {
    close.current = setRefineOpen;
  });
  React.useEffect(() => {
    if (!isLeaving) return;
    if (!isOpen) setIsLeaving(false);
    else if (isList) close.current(false);
  }, [isLeaving, isOpen, isList]);
  return { refineOpen: isOpen && !isLeaving, leavePanel: () => setIsLeaving(true) };
}

export function StableTools({
  view,
  stable,
  horses: inBarn,
  barnName,
  ridersFailed,
  onRetryRiders,
  now,
}: StableToolsProps) {
  // While what the link chose is still being read, nothing is counted as 0.
  const horses = view.isLoading ? undefined : inBarn;
  const isPhone = useMediaQuery(phoneSceneMedia);
  const isList = view.mode === 'ledger';
  const hasPanelWidth = useRefineIsBoard(refinePanelMedia);
  const isPanel = hasPanelWidth && !isList;
  const { refineOpen, leavePanel } = usePanelLeaves(view, isList);
  const bar = useBarHeight();
  const refineButton = React.useRef<HTMLButtonElement>(null);
  const refineId = React.useId();
  const refineWrapper = useCovered(refineOpen && !isPanel);

  const choices: RosterChoices = {
    filters: view.filters,
    search: view.search,
    order: view.portraitOrder,
  };
  const filtersOn = rosterFilterKeys.filter((key) => view.filters[key]).length;
  const needsCare = view.filters.health === 'needsCare';

  const listOrder = view.ledgerOrder;
  const current = !isList
    ? stableCardOrder(view.portraitOrder)
    : (sortChoices.find(
        ({ list }) => list.column === listOrder.column && list.direction === listOrder.direction
      )?.value ?? listOrder.column);
  const sort = (value: string) => {
    const chosen = sortChoices.find((each) => each.value === value);
    if (!chosen) return;
    if (isList) view.setLedgerOrder(chosen.list);
    else view.setPortraitOrder(value);
  };

  const words = horses ? summaryWords(view, choices, horses, barnName, now) : null;
  const found =
    horses && rosterIsNarrowed(choices)
      ? narrowRoster(horses, choices, view.riderAssignments, now).length
      : null;

  const find = (
    <label className="stable-pill stable-search stable-pill--press">
      <Search className="stable-search__glass" aria-hidden="true" />
      <span className="stable-spoken">Find a horse</span>
      <input
        type="search"
        className="stable-search__field"
        placeholder="Find a horse"
        value={view.search}
        onChange={(event) => view.setSearch(event.target.value)}
      />
    </label>
  );

  const refine = (
    <button
      ref={refineButton}
      type="button"
      className="stable-pill stable-pill--press stable-refine-pill"
      data-on={filtersOn > 0 || undefined}
      aria-label={
        filtersOn ? `Refine, ${filtersOn} ${filtersOn === 1 ? 'filter' : 'filters'} on` : 'Refine'
      }
      aria-expanded={refineOpen}
      aria-controls={refineOpen ? refineId : undefined}
      onClick={() => view.setRefineOpen(!refineOpen)}
    >
      Refine
      {filtersOn > 0 && <span className="stable-refine-pill__count">{filtersOn}</span>}
    </button>
  );

  return (
    <>
      {isPhone && (
        <div className="stable-find">
          {find}
          {refine}
        </div>
      )}

      <div ref={bar} className="stable-bar">
        <StableTabs barn={view.barn} stable={stable} onPressAll={view.dropUnopenedBarn} />
        <div className="stable-tools">
          {!isPhone && find}
          {!isPhone && refine}
          {isPhone ? (
            <SortPills current={current} onSort={sort} />
          ) : (
            <SortList current={current} onSort={sort} />
          )}
          <button
            type="button"
            className="stable-pill stable-pill--press stable-care"
            aria-pressed={needsCare}
            onClick={() =>
              view.setChoices({
                ...choices,
                filters: { ...view.filters, health: needsCare ? '' : 'needsCare' },
              })
            }
          >
            <Heart className="stable-care__heart" aria-hidden="true" />
            Needs Care
          </button>
          <div className="stable-switch" role="group" aria-label="Stable view">
            {(
              [
                ['portrait', 'Grid view', LayoutGrid],
                ['ledger', 'List view', List],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                className="stable-switch__side stable-pill--press"
                aria-label={label}
                aria-pressed={view.mode === mode}
                onClick={() => {
                  if (view.mode === mode) return;
                  if (refineOpen) leavePanel();
                  view.setMode(mode);
                }}
              >
                <Icon aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {(words !== null || isList) && (
        <div className="stable-summary">
          {words !== null && (
            <>
              <p className="stable-summary__words">{words}</p>
              <button
                type="button"
                className="stable-summary__clear"
                onClick={() => {
                  // This button leaves with the line: hand focus to Refine.
                  refineButton.current?.focus({ preventScroll: true });
                  view.setChoices(clearRosterChoices(choices));
                }}
              >
                Clear All
              </button>
            </>
          )}
          {isList && (
            <>
              <p className="stable-summary__sort" aria-live="polite">
                {ledgerSortWords(listOrder)}
              </p>
              <p className="stable-summary__hint">Tap a heading to sort</p>
            </>
          )}
        </div>
      )}
      <p className="stable-spoken" role="status">
        {found === null
          ? ''
          : `${found.toLocaleString()} ${found === 1 ? 'horse' : 'horses'} found`}
      </p>

      <div ref={refineWrapper} className="stable-refine">
        <RefineRoster
          id={refineId}
          open={refineOpen}
          onClose={() => view.setRefineOpen(false)}
          refineButton={refineButton}
          barn={rosterBarnWords(view.barn, barnName)}
          horses={horses}
          stable={stable}
          hasBoardRoom={isPanel}
          choices={choices}
          onChange={view.setChoices}
          assignments={view.riderAssignments}
          ridersFailed={ridersFailed}
          onRetryRiders={onRetryRiders}
          now={now}
        />
      </div>
    </>
  );
}
