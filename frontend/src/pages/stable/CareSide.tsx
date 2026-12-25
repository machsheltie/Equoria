/**
 * CareSide — Tonight's Care and the Almanac beside the horses on the stable page
 * (Equoria-7ho8q.6.7), from Stacey's approved pictures (Q-DESK-1108 A): how many
 * horses are due each care, some of them by name with a link to where that care is
 * given, and the days ahead. It gives no care itself.
 *
 * It stands at the right of the screen from the top bar to the bottom menu,
 * beside the grid on screens of `careSideMedia` and never beside the list; the page
 * leaves it 320px. On anything narrower the same contents open as CareSheet.
 */
import React from 'react';
import { Link } from 'react-router';
import type { HorseListItemDto } from '@/lib/api-client';
import type { StableHomeEnteredShow } from '@/lib/api/stableHome';
import type { CareKind } from '@/lib/careMarks';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';
import { almanacLines, type AlmanacLine } from './almanac';
import { careCounts, careRows, type CareRow } from './careRows';
import { HorseArch } from './horseArch';
import './stableScene.css';
import './stableCard.css';
import './careSide.css';

/** The title's id, for the page's "Skip to Tonight's Care" link. */
export const careTitleId = 'tonights-care';

export interface CareSideProps {
  /** Every horse the player has. Undefined until they are read. */
  horses: HorseListItemDto[] | undefined;
  /** The page says it and offers Try Again; here the counts stay a dash. */
  horsesFailed?: boolean;
  /** The shows entered (useStableHome). Undefined until they are read. */
  shows: StableHomeEnteredShow[] | undefined;
  showsFailed?: boolean;
  onRetryShows: () => void;
  /** Turns on Needs Care among the horses. */
  onSeeAll: () => void;
  /** The moment to count days from: the same one the cards are given. */
  now: number;
}

const countLabels: [kind: CareKind, label: string][] = [
  ['fed', 'Unfed'],
  ['groomed', 'Grooming'],
  ['shod', 'Farrier'],
  ['vetted', 'Vet'],
];

/** Where each care is given: `rest` is only spoken, before the horse's name. */
const careLinks: Record<CareKind, { words: string; rest?: string; to: (_id: number) => string }> = {
  fed: { words: 'Feed', to: (id) => `/horses/${id}` },
  groomed: { words: 'Groom', to: (id) => `/horses/${id}#care` },
  shod: { words: 'Shoe', to: (id) => `/farrier?horseId=${id}` },
  vetted: { words: 'Vet', rest: 'for ', to: (id) => `/vet?horseId=${id}` },
};

function CareRowItem({ row: { horse, kind, reason } }: { row: CareRow }) {
  const { words, rest = '', to } = careLinks[kind];
  return (
    <li className="care-row">
      <HorseArch horse={horse} className="care-row__arch" />
      <span className="care-row__words">
        <span className="care-row__name" data-long={horse.name.length > 16 || undefined}>
          {horse.name}
        </span>
        <span className="care-row__reason">{reason}</span>
      </span>
      <Link to={to(horse.id)} className="care-row__link">
        {words}{' '}
        <span className="care-side__spoken">
          {rest}
          {horse.name}
        </span>
      </Link>
    </li>
  );
}

function DaysAhead({ days }: { days: number }) {
  if (days <= 0) return <b className="almanac__day">Today</b>;
  if (days === 1) return <b className="almanac__day">Tomorrow</b>;
  return (
    <b className="almanac__day">
      <span aria-hidden="true">{days}d</span>
      <span className="care-side__spoken">In {days} days</span>
    </b>
  );
}

function AlmanacItem({ line }: { line: AlmanacLine }) {
  return (
    <li className="almanac__line">
      <DaysAhead days={line.days} />{' '}
      <span>
        {line.what}
        {line.detail && <span className="almanac__detail"> · {line.detail}</span>}
      </span>
    </li>
  );
}

interface CareBoardProps extends CareSideProps {
  /** The heading "Tonight's Care", which the side and the sheet each give. */
  title: React.ReactNode;
  /** How many rows there is room for; every horse in Bad health is named even so. */
  rowCount: number;
}

/** What the side and the sheet both hold. */
export function CareBoard({
  title,
  rowCount,
  horses,
  horsesFailed = false,
  shows,
  showsFailed = false,
  onRetryShows,
  onSeeAll,
  now,
}: CareBoardProps) {
  const almanacId = React.useId();
  const almanacTitle = React.useRef<HTMLHeadingElement>(null);
  const care = React.useMemo(
    () =>
      horses && {
        counts: careCounts(horses, now),
        rows: careRows(horses, rowCount, now),
        needCare: horses.filter((horse) => horseNeedsCare(horse, now)).length,
      },
    [horses, rowCount, now]
  );
  const lines = React.useMemo(
    () => almanacLines(horses ?? [], shows ?? [], now),
    [horses, shows, now]
  );
  const showsAreMissing = !shows && showsFailed;

  return (
    <>
      {title}
      <dl className="care-counts">
        {countLabels.map(([kind, label]) => (
          <div key={kind} className="care-counts__box" data-kind={kind}>
            <dt>{label}</dt>
            <dd>
              {/* Apart from the icon beside it, so its contrast can be measured. */}
              <span>
                {care ? (
                  care.counts[kind].toLocaleString()
                ) : (
                  <>
                    – <span className="care-side__spoken">not known yet</span>
                  </>
                )}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      {care && care.needCare === 0 && (
        <p className="care-side__quiet">Everyone is cared for tonight.</p>
      )}
      {care && care.rows.length > 0 && (
        <>
          <h3 className="care-side__lead">Needs attention</h3>
          <ul className="care-rows">
            {care.rows.map((row) => (
              <CareRowItem key={row.horse.id} row={row} />
            ))}
          </ul>
        </>
      )}
      {care && care.needCare > care.rows.length && (
        <button type="button" className="care-side__all" onClick={onSeeAll}>
          See all {care.needCare.toLocaleString()}{' '}
          <span className="care-side__spoken">horses that need care</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20.8C5.8 16 2.5 12.8 2.5 8.7c0-3 2.2-5 4.8-5 1.9 0 3.7 1 4.7 2.9 1-1.9 2.8-2.9 4.7-2.9 2.6 0 4.8 2 4.8 5 0 4.1-3.3 7.3-9.5 12.1z" />
          </svg>
        </button>
      )}

      {!horses && !horsesFailed && (
        <div aria-hidden="true">
          {Array.from({ length: rowCount }, (_, i) => (
            <div key={i} className="care-row care-row--blank">
              <span className="stable-arch care-row__arch">
                <span className="stable-arch__night" />
              </span>
              <span className="care-row__words" />
            </div>
          ))}
        </div>
      )}

      {!horsesFailed && (
        <>
          <h2
            ref={almanacTitle}
            id={almanacId}
            className="care-title care-title--almanac"
            tabIndex={-1}
          >
            The Almanac
          </h2>
          {lines.length > 0 && (
            <ol className="almanac" aria-labelledby={almanacId}>
              {lines.map((line) => (
                <AlmanacItem key={line.key} line={line} />
              ))}
            </ol>
          )}
          {lines.length === 0 && horses && shows && (
            <p className="care-side__quiet">Nothing is coming up yet.</p>
          )}
          {showsAreMissing && (
            <div className="care-side__failed">
              <p>Shows could not be loaded</p>
              <button
                type="button"
                className="care-side__retry"
                onClick={() => {
                  // This button goes once the shows are read: keep focus beside it.
                  almanacTitle.current?.focus({ preventScroll: true });
                  onRetryShows();
                }}
              >
                Try Again
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

/**
 * How many rows fit above the Almanac: the drawn six at 900px, one more or fewer for
 * each row's height, and never fewer than one of each kind of care.
 */
const rowsForScreen = () =>
  Math.min(9, Math.max(4, 6 + Math.floor((window.innerHeight - 900) / 61)));

function watchScreen(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

export function CareSide({
  inert,
  ...care
}: CareSideProps & {
  /** While Refine lies over it: nothing under there can be reached. */
  inert?: boolean;
}) {
  const rowCount = React.useSyncExternalStore(watchScreen, rowsForScreen);
  if (care.horses?.length === 0) return null;
  return (
    <aside className="care-side" aria-labelledby={careTitleId} inert={inert}>
      <CareBoard
        {...care}
        rowCount={rowCount}
        title={
          <h2 id={careTitleId} className="care-title" tabIndex={-1}>
            Tonight&apos;s Care
          </h2>
        }
      />
    </aside>
  );
}
