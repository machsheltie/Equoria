/**
 * StableYard — Stable Home's yard at night, Lantern Honors Yard (Equoria-7ho8q.5;
 * wireframes F1 and F7).
 *
 * The painting, the lit door to the Horse Roster, last night's three standouts
 * looking out of their stalls, and the Stable Rounds slate. The order here is
 * the order it is read and tabbed through. Everything arrives as props, from
 * useStableYard. Positions are in yardPlaces.css, paintings in yardPaintings.ts.
 *
 * Not used by the live page yet; Equoria-7ho8q.6 puts it on /.
 */
import { LoadingRegion } from '@/components/ui/state';
import type { YardState } from '@/hooks/useStableYard';
import { FirstVisitStrip, type FirstVisit } from './FirstVisitStrip';
import { HonorsOpening } from './HonorsOpening';
import { StableRounds } from './StableRounds';
import { YardDoorway } from './YardDoorway';
import { yardPaintings } from './yardPaintings';
import '@/styles/horsePage.css';
import './yardPlaces.css';
import './stableHome.css';

export interface StableYardProps {
  yard: YardState;
  visit?: FirstVisit | null;
  onVisitDone?: () => void;
}

function YardBackdrop() {
  const rest = yardPaintings[yardPaintings.length - 1];
  return (
    <div className="yard-backdrop" aria-hidden="true">
      <div className="yard-backdrop__scene">
        <picture>
          {yardPaintings.map(
            ({ view, media, src, width, height }) =>
              media && (
                <source key={view} media={media} srcSet={src} width={width} height={height} />
              )
          )}
          <img
            className="yard-backdrop__painting"
            src={rest.src}
            width={rest.width}
            height={rest.height}
            alt=""
            fetchPriority="high"
            decoding="async"
            draggable={false}
          />
        </picture>
      </div>
    </div>
  );
}

export function StableYard({ yard, visit, onVisitDone }: StableYardProps) {
  const openings = yard.openings ?? [];
  // Nobody showed last night: three residents look out instead.
  const residentsOnly = openings.length > 0 && openings.every((opening) => opening.rank === null);
  const lit = yard.openings === null && !yard.standoutsFailed && !yard.hasNoHorses;

  const stall = (place: 1 | 2 | 3) => (
    <HonorsOpening
      place={place}
      opening={openings[place - 1] ?? null}
      lit={lit}
      tonightLabel={place === 1 && residentsOnly}
      // When nothing at all loaded, the slate says so once for the whole yard.
      failed={
        place === 1 && yard.standoutsFailed && !yard.failure
          ? { onRetry: yard.retryStandouts }
          : undefined
      }
    />
  );

  return (
    <div className="stable-yard">
      <h1 className="horse-page-spoken">My Stable</h1>
      {yard.loading && (
        <LoadingRegion
          label="Loading your stable"
          announceText={false}
          className="horse-page-spoken"
        >
          Loading your stable
        </LoadingRegion>
      )}
      <div className="stable-yard__view">
        <YardBackdrop />
        <div className="yard-scene">
          {/* Beside the openings, so on a phone they move down together.
              Farthest first: the nearer stall stands in front. */}
          <span className="yard-front yard-place--third" aria-hidden="true" />
          <span className="yard-front yard-place--second" aria-hidden="true" />
          <span className="yard-front yard-place--first" aria-hidden="true" />
          <YardDoorway />
          <h2 className="horse-page-spoken">
            {residentsOnly ? 'In the stable tonight' : "Last Night's Standouts"}
          </h2>
          {stall(1)}
          <StableRounds
            counts={yard.counts}
            hasNoHorses={yard.hasNoHorses}
            failure={yard.failure}
            countsFailed={yard.countsFailed}
            onRetry={yard.retryFailed}
          />
          {stall(2)}
          {stall(3)}
        </div>
      </div>
      {visit && <FirstVisitStrip visit={visit} onDone={onVisitDone} />}
    </div>
  );
}
