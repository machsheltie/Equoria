/**
 * The Training Grounds (Equoria-dcpyc.12; Stacey's Q-DESK-1215 A): find the horse on one
 * side, train it on the other. A computer shows both; a phone shows one at a time.
 *
 * The chosen horse and the group are kept in the address (?horseId=&group=), so Back and a
 * reload keep the place. The horse is chosen once and never worked out from the list again:
 * one press pays, and a list read again must not put another horse's buttons under it.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { giveTourPlace } from '@/components/onboarding/tourPlace';
import { HorseFinder } from '@/components/training/grounds/HorseFinder';
import { TrainingSheet, type TrainedLine } from '@/components/training/grounds/TrainingSheet';
import { isEmptyStable } from '@/components/training/grounds/words';
import { SectionLoading } from '@/components/ui/state';
import { useAuth } from '@/contexts/AuthContext';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { TrainingGroup, TrainingListData, TrainingListHorse } from '@/lib/api/trainingGrounds';
import './trainingPage.css';

/** trainingPage.css changes to one side at the same width. */
const phoneMedia = '(max-width: 730px)';
const groups: TrainingGroup[] = ['ready', 'trained', 'noTrainer', 'ineligible'];

/** What the address names. `?horse=` is what older links send (Equoria-vlpz4). */
function namedIn(search: string) {
  const params = new URLSearchParams(search);
  const id = Number(params.get('horseId') ?? params.get('horse'));
  return {
    horseId: Number.isInteger(id) && id > 0 ? id : null,
    group: groups.find((group) => group === params.get('group')) ?? null,
  };
}

const openGroupIn = (page: HTMLElement | null) =>
  page?.querySelector<HTMLElement>('.tg-finder__group[aria-pressed="true"]');

/** A stable with no horses, in the stable page's own words (StablePage.tsx). */
function NoHorses() {
  return (
    <div className="tg-page__none">
      <p>Buy your first horse to get started.</p>
      <p className="tg-page__ways">
        <Link to="/marketplace/horse-trader">Horse Trader</Link>
        <Link to="/marketplace/horses">Horse Marketplace</Link>
      </p>
    </div>
  );
}

function TrainingGrounds() {
  const location = useLocation();
  const navigate = useNavigate();
  const isPhone = useMediaQuery(phoneMedia);
  const { horseId, group: namedGroup } = namedIn(location.search);
  const group = namedGroup ?? 'ready';
  const [note, setNote] = useState<string>();
  const [hasNoHorses, setHasNoHorses] = useState(false);
  /** The horse just picked, whose name takes keyboard focus. */
  const [focusFor, setFocusFor] = useState<number | null>(null);
  /** What the page was opened on, until its choice is made or the player makes one. */
  const arrival = useRef({ bare: horseId === null, settled: false });
  const page = useRef<HTMLDivElement>(null);
  /** Where in the list the open horse was picked, for the way back to it. */
  const pickedPlace = useRef(0);

  // Choosing Training in the menu with a horse or a group open comes to the bare address
  // again: a computer then arrives afresh. (A phone shows its list there.)
  const [visit, setVisit] = useState(0);
  const wasNamed = useRef(horseId !== null || namedGroup !== null);
  useLayoutEffect(() => {
    const named = horseId !== null || namedGroup !== null;
    const isBareAgain = wasNamed.current && !named;
    wasNamed.current = named;
    if (!isBareAgain || isPhone) return;
    arrival.current = { bare: true, settled: false };
    setNote(undefined);
    setVisit((count) => count + 1);
  }, [horseId, namedGroup, isPhone]);

  // A session's answer, and a read's, arrive in functions made before the page changed.
  const now = useRef({ location, navigate, isPhone, horseId, namedGroup });
  useLayoutEffect(() => {
    now.current = { location, navigate, isPhone, horseId, namedGroup };
  });
  // Off the page, no horse is open: a late answer must send the player nowhere.
  useLayoutEffect(
    () => () => {
      now.current.horseId = null;
    },
    []
  );

  const write = useCallback(
    (next: { horseId: number | null; group: TrainingGroup | null }, push = false) => {
      const { location: at, navigate: go } = now.current;
      const params = new URLSearchParams(at.search);
      ['horse', 'horseId', 'group'].forEach((key) => params.delete(key));
      if (next.horseId !== null) params.set('horseId', String(next.horseId));
      if (next.group) params.set('group', next.group);
      go(
        { search: params.toString() },
        push ? { state: { fromList: true } } : { replace: true, state: at.state }
      );
    },
    []
  );

  const isGoingBack = useRef(false);
  useLayoutEffect(() => {
    isGoingBack.current = false;
  }, [location]);
  /** A phone's way back: the step a pick added is taken back, a link's is rewritten. */
  const showList = useCallback(() => {
    const { location: at, navigate: go, namedGroup: kept } = now.current;
    if ((at.state as { fromList?: boolean } | null)?.fromList) {
      // The browser takes a moment: a second step back before then would leave the page.
      if (isGoingBack.current) return;
      isGoingBack.current = true;
      go(-1);
    } else write({ horseId: null, group: kept });
  }, [write]);

  const pick = (horse: TrainingListHorse) => {
    const rows = [...(page.current?.querySelectorAll<HTMLElement>('[data-horse]') ?? [])];
    const place = rows.findIndex((row) => row.dataset.horse === String(horse.id));
    pickedPlace.current = Math.max(0, place);
    arrival.current.settled = true;
    setNote('');
    setFocusFor(horse.id);
    if (horse.id !== horseId) write({ horseId: horse.id, group }, isPhone && horseId === null);
  };
  const changeGroup = (next: TrainingGroup) => {
    arrival.current.settled = true;
    if (next !== group) write({ horseId: null, group: next });
  };
  const search = () => {
    arrival.current.settled = true;
    if (horseId !== null) write({ horseId: null, group });
  };

  // The rest is for arrival only: a computer opens the first ready horse; with none ready, the
  // page opens the first group that has horses.
  const onRead = useCallback(
    (read: TrainingListData) => {
      setHasNoHorses(isEmptyStable(read.counts));
      const { namedGroup: kept, isPhone: narrow } = now.current;
      if (arrival.current.settled) return;
      arrival.current.settled = true;
      if (!arrival.current.bare || (kept ?? 'ready') !== 'ready') return;
      const first = read.horses[0];
      if (first) {
        if (!narrow) write({ horseId: first.id, group: 'ready' });
        return;
      }
      const other = groups.find((key) => read.counts[key] > 0);
      if (!kept && other) write({ horseId: null, group: other });
    },
    [write]
  );
  // A link names a horse and no group: the list opens on the group the horse is in.
  const onGroupRead = useCallback(
    (read: TrainingGroup) => {
      const { horseId: open, namedGroup: kept } = now.current;
      if (!kept) write({ horseId: open, group: read });
    },
    [write]
  );
  const onTrained = useCallback(
    (trained: TrainedLine) => {
      setNote(trained.line);
      // The player may have opened another horse, or left, while the session was sent.
      if (now.current.isPhone && now.current.horseId === trained.horseId) showList();
    },
    [showList]
  );
  const onNameFocused = useCallback(() => setFocusFor(null), []);

  // A computer's way from the sheet to the list without passing every row: to the open horse's
  // row, or, once a session has taken it from the group, to the horse now in its place.
  const toList = () => {
    const rows = page.current?.querySelectorAll<HTMLElement>('.tg-line');
    const target =
      page.current?.querySelector<HTMLElement>('.tg-line[aria-pressed="true"]') ??
      rows?.[Math.min(pickedPlace.current, rows.length - 1)] ??
      openGroupIn(page.current);
    target?.focus();
  };

  // Back on a phone's list, keyboard focus goes to the group, not to search, which would
  // bring the keyboard up.
  const openBefore = useRef(horseId);
  useLayoutEffect(() => {
    const was = openBefore.current;
    openBefore.current = horseId;
    if (!isPhone || was === null || horseId !== null) return;
    const at = document.activeElement;
    if (at && at !== document.body && !page.current?.contains(at)) return;
    openGroupIn(page.current)?.focus();
  }, [horseId, isPhone]);

  // On a phone the list stays, unseen, behind the horse: its search and its place in the
  // list are there on the way back.
  const listAway = isPhone && horseId !== null;

  return (
    <div ref={page} className="tg-page" data-testid="training-page">
      {/* The tour's card takes room here, and so covers no button and nothing said below. */}
      <div ref={giveTourPlace} className="tg-page__tour" />
      <div
        className={listAway ? 'tg-page__list tg-page__list--away' : 'tg-page__list'}
        style={listAway ? { visibility: 'hidden' } : undefined}
      >
        <HorseFinder
          key={visit}
          group={group}
          onGroupChange={changeGroup}
          selectedId={horseId}
          onPick={pick}
          note={note}
          onRead={onRead}
          onSearch={search}
          tourRow={isPhone}
          away={listAway}
          noHorses={isPhone && <NoHorses />}
        />
      </div>
      {listAway && <h1 className="tg-page__title">Training Grounds</h1>}
      {horseId !== null ? (
        <TrainingSheet
          horseId={horseId}
          onTrained={onTrained}
          onBack={isPhone ? showList : undefined}
          onToList={isPhone ? undefined : toList}
          focusName={focusFor === horseId}
          onNameFocused={onNameFocused}
          onGroupRead={onGroupRead}
          tourButton={!isPhone}
        />
      ) : (
        !isPhone &&
        (hasNoHorses ? (
          <NoHorses />
        ) : (
          <p className="tg-page__none">
            Select a name to see that horse’s show entries and discipline levels.
          </p>
        ))
      )}
    </div>
  );
}

const TrainingPage = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="tg-page tg-page--shut" data-testid="training-page">
        <SectionLoading label="Entering the Training Grounds…" minHeight="240px" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="tg-page tg-page--shut" data-testid="training-page">
        <p>Please log in to access the Training Grounds.</p>
      </div>
    );
  }

  return <TrainingGrounds />;
};

export default TrainingPage;
