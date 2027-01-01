import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, GitBranch } from 'lucide-react';
import { useHorseOffspring, useLaterFoalPages, useProgenyHonors } from '@/hooks/api/useHorses';
import { useProgenyPlace } from '@/hooks/useProgenyPlace';
import type { HorseFoalsPage, ProgenyHonor } from '@/lib/api/horses';
import { userMessageFor } from '@/lib/http/userMessage';
import { progenyHonorsLine, progenyResultLine } from '@/lib/utils/progenyWords';
import type { Horse } from './HorseDetailPageTypes';
import { useHorseVisitData } from './horseVisitContext';
import SlateLoading from './stud/SlateLoading';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

/** One foal: its name as the link, then what it is known for, read with the link. */
const Foal: React.FC<{
  id: number;
  name: string;
  honor?: ProgenyHonor;
  onOpen: () => void;
}> = ({ id, name, honor, onOpen }) => {
  const wordsId = useId();
  const honors = honor ? progenyHonorsLine(honor) : null;
  const result = honor?.result ? progenyResultLine(honor.result) : null;
  const hasWords = honors !== null || result !== null;
  return (
    <li>
      <Link
        to={`/horses/${id}`}
        className="horse-page-link horse-page-link--standalone tack-room__foal"
        aria-describedby={hasWords ? wordsId : undefined}
        data-foal-id={id}
        onClick={(event) => {
          // With one of these held the link opens elsewhere and the player stays.
          if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) onOpen();
        }}
      >
        <GitBranch aria-hidden="true" />
        {name}
      </Link>
      {hasWords && (
        <div id={wordsId} className="tack-room__foal-words">
          {honors && <p>{honors}</p>}
          {result && <p>{result}</p>}
        </div>
      )}
    </li>
  );
};

/** The names so far, what they went on to do, and the next 24 on request. */
const FoalList: React.FC<{ horse: Horse; first: HorseFoalsPage }> = ({ horse, first }) => {
  const { returned, keep } = useProgenyPlace(horse.id);
  const [cursors, setCursors] = useState(returned?.cursors ?? []);
  const later = useLaterFoalPages(horse.id, cursors);
  // Only as far as the first page not here: after Back several are asked for at once, and
  // one shown past a missing one would leave names out without a word.
  const gap = later.findIndex((query) => !query.data);
  const drawn = gap < 0 ? later : later.slice(0, gap);
  const pages = [first, ...drawn.flatMap((query) => (query.data ? [query.data] : []))];
  const foals = pages.flatMap((page) => page.foals);
  const { total, nextCursor } = pages[pages.length - 1];

  const asked = later[gap < 0 ? later.length - 1 : gap];
  const loading = Boolean(asked && !asked.data && asked.isFetching);
  const failed = Boolean(asked && !asked.data && asked.isError && !asked.isFetching);

  const honorReads = useProgenyHonors(
    horse.id,
    pages.map((page) => page.foals.map((foal) => foal.id))
  );
  const honors = new Map(
    honorReads.flatMap((read) => read.data?.foals ?? []).map((honor) => [honor.id, honor])
  );
  const lookingUp = honorReads.some((read) => read.isPending);
  const unread = honorReads.filter((read) => read.isError && !read.data);
  const unreadFoals = pages.flatMap((page, i) =>
    unread.includes(honorReads[i]) ? page.foals : []
  );

  // After "Show more foals" the keyboard goes to the first new name, or to Try Again, unless the
  // player has moved on elsewhere while waiting.
  const section = useRef<HTMLDivElement>(null);
  const awaitedPage = useRef<number | null>(null);
  const awaited = awaitedPage.current === null ? undefined : later[awaitedPage.current];
  const arrived = awaited?.data?.foals[0]?.id;
  useEffect(() => {
    if (awaitedPage.current === null || (arrived === undefined && !failed)) return;
    const focused = document.activeElement;
    const stayedPut =
      !focused || focused === document.body || focused.hasAttribute('data-more-foals');
    if (stayedPut) {
      const target = failed ? '[data-more-foals]' : `[data-foal-id="${arrived}"]`;
      section.current?.querySelector<HTMLElement>(target)?.focus();
    }
    if (arrived !== undefined) awaitedPage.current = null;
  }, [arrived, failed]);

  // After Back the keyboard, and with it the page, returns to the foal that was opened, once
  // it is drawn again, unless the player has moved on elsewhere.
  const returningTo = useRef(returned?.openedFoalId);
  const isBackInList = foals.some((foal) => foal.id === returningTo.current);
  useEffect(() => {
    if (returningTo.current === undefined || (!isBackInList && !failed)) return;
    const focused = document.activeElement;
    if (isBackInList && (!focused || focused === document.body)) {
      section.current
        ?.querySelector<HTMLElement>(`[data-foal-id="${returningTo.current}"]`)
        ?.focus();
    }
    returningTo.current = undefined;
  }, [isBackInList, failed]);

  // This Try Again leaves the page as soon as it is pressed, so the keyboard goes to the first
  // foal being asked about again.
  const lookUpAgain = () => {
    section.current?.querySelector<HTMLElement>(`[data-foal-id="${unreadFoals[0].id}"]`)?.focus();
    unread.forEach((read) => void read.refetch());
  };

  const showMore = () => {
    if (!nextCursor) return;
    awaitedPage.current = cursors.length;
    const asking = [...cursors, nextCursor];
    setCursors(asking);
    keep({ cursors: asking });
  };

  return (
    <div ref={section}>
      <ul className="tack-room__foals" aria-label={`${horse.name}'s offspring`}>
        {foals.map((foal) => (
          <Foal
            key={foal.id}
            id={foal.id}
            name={foal.name}
            honor={honors.get(foal.id)}
            onOpen={() => keep({ cursors, openedFoalId: foal.id })}
          />
        ))}
      </ul>

      {lookingUp && (
        <p className="horse-page-quiet tack-room__foals-note">Looking up what they went on to do</p>
      )}
      {/* Always on the page: words that arrive with their region may not be announced. */}
      <div role="status">
        {unread.length > 0 && (
          <div className="tack-room__foals-note">
            <p className="horse-page-quiet">
              We couldn&apos;t look up what {unreadFoals.length === 1 ? 'this foal' : 'these foals'}{' '}
              went on to do.
            </p>
            <div className="horse-page-actions">
              <button
                type="button"
                className="horse-page-button horse-page-button--quiet"
                onClick={lookUpAgain}
              >
                Try Again
              </button>
            </div>
          </div>
        )}
        {(cursors.length > 0 || total > first.foals.length) && (
          <p className="horse-page-quiet tack-room__foals-note">
            Showing {foals.length} of {total} foals
          </p>
        )}
      </div>
      {failed ? (
        <div
          className="horse-page-notice horse-page-notice--danger tack-room__foals-note"
          role="alert"
        >
          <AlertTriangle className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <p className="tack-room__words">More foals didn&apos;t load.</p>
            <div className="horse-page-actions">
              <button
                type="button"
                className="horse-page-button horse-page-button--quiet"
                data-more-foals
                onClick={() => {
                  // After Back this page was never awaited: the keyboard still goes to its first name.
                  awaitedPage.current = later.indexOf(asked);
                  void asked.refetch();
                }}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      ) : (
        (loading || nextCursor) && (
          <div className="horse-page-actions tack-room__foals-note">
            <button
              type="button"
              className="horse-page-button horse-page-button--quiet"
              data-more-foals
              disabled={loading}
              aria-busy={loading}
              onClick={showMore}
            >
              Show more foals
            </button>
          </div>
        )
      )}
    </div>
  );
};

/** The Offspring section's four states: loading, error with retry, empty, list. */
const HorseOffspringList: React.FC<{ horse: Horse }> = ({ horse }) => {
  // Visitor mode (q205): the first foals come from the visit.
  const visit = useHorseVisitData();
  const own = useHorseOffspring(visit ? 0 : horse.id);
  const visited: HorseFoalsPage | null = visit
    ? {
        foals: visit.offspring ?? [],
        total: visit.offspringTotal ?? visit.offspring?.length ?? 0,
        nextCursor: visit.offspringNextCursor ?? null,
      }
    : null;
  const first = visited ?? own.data;

  if (!first && own.isPending) {
    return <SlateLoading label={`Loading ${horse.name}'s offspring`} />;
  }
  if (!first) {
    return (
      <div className="horse-page-notice horse-page-notice--danger" role="alert">
        <AlertTriangle className="horse-page-notice__mark" aria-hidden="true" />
        <div className="horse-page-notice__body">
          <h3 className="horse-page-notice__title">Couldn&apos;t load the offspring</h3>
          <p className="tack-room__words">{userMessageFor(own.error).message}</p>
          <div className="horse-page-actions">
            <button
              type="button"
              className="horse-page-button horse-page-button--quiet"
              onClick={() => void own.refetch()}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (first.foals.length === 0) {
    return <p className="horse-page-quiet">{horse.name} has no foals yet.</p>;
  }
  // Keyed by horse, so another horse's page starts again at its own first 24.
  return <FoalList key={horse.id} horse={horse} first={first} />;
};

export default HorseOffspringList;
