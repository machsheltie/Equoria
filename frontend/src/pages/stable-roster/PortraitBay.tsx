/**
 * PortraitBay — one horse looking out of its bay (Equoria-1sx3d.6; wireframe F2).
 *
 * The whole bay is one link to the horse, with nothing else to press in it:
 * the horse, its name, then "Mare · 7y · Arabian", then Care, Training and
 * Breeding, always written out. No stat, price, color or genetics here; those
 * are in the Ledger and on the horse's page.
 */
import { memo } from 'react';
import { Link } from 'react-router';
import { GoldBorderFrame } from '@/components/ui/GoldBorderFrame';
import { isUnnamed } from '@/lib/horseNamePolicy';
import type { HorseListItemDto } from '@/lib/api-client';
import { RosterBay } from './RosterFrame';
import { crestInitial, useStallPicture } from './stallPicture';

/** The fields of a `GET /horses` row a bay reads. */
export type PortraitHorse = Pick<
  HorseListItemDto,
  'id' | 'name' | 'sex' | 'ageYears' | 'breed' | 'imageUrl' | 'hasChampionship'
>;

/** The words under a horse. Null while loading or when it could not be read. */
export interface PortraitStates {
  care: string | null;
  training: string | null;
  breeding: string | null;
}

const stateLabels: { key: keyof PortraitStates; label: string }[] = [
  { key: 'care', label: 'Care' },
  { key: 'training', label: 'Training' },
  { key: 'breeding', label: 'Breeding' },
];

/** The horse in its bay, or its crest when there is no picture or it cannot load. */
function BayPicture({ horse }: { horse: PortraitHorse }) {
  const { src, isCutOut, handleError } = useStallPicture(horse);

  return (
    <div className="roster-bay__opening">
      {src && (
        <img
          key={src}
          className={
            isCutOut
              ? 'roster-portrait__horse'
              : 'roster-portrait__horse roster-portrait__horse--stand-in'
          }
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={handleError}
        />
      )}
      {!isCutOut && (
        <span className="roster-portrait__crest" aria-hidden="true">
          {crestInitial(horse.name)}
        </span>
      )}
    </div>
  );
}

interface PortraitBayProps {
  horse: PortraitHorse;
  states: PortraitStates;
}

/** The same horse under the same three words: the page makes the words anew each time. */
const isSameBay = (before: PortraitBayProps, after: PortraitBayProps) =>
  before.horse === after.horse &&
  stateLabels.every(({ key }) => before.states[key] === after.states[key]);

/**
 * Drawn again only when it would look different. Every bay is in the page, and a
 * press on the rail or on Refine waited for all 300 of them (Equoria-ky6lx).
 */
export const PortraitBay = memo(function PortraitBay({ horse, states }: PortraitBayProps) {
  const unnamed = isUnnamed(horse.name);
  const breed = horse.breed?.name ?? 'breed not recorded';

  return (
    <RosterBay>
      <Link to={`/horses/${horse.id}`} className="roster-portrait" data-testid="horse-card">
        {horse.hasChampionship ? (
          <div data-testid={`horse-card-champion-frame-${horse.id}`}>
            <GoldBorderFrame
              className="roster-portrait__winner"
              cornerSize={22}
              thickness={7}
              animated={false}
            >
              <BayPicture horse={horse} />
            </GoldBorderFrame>
          </div>
        ) : (
          <BayPicture horse={horse} />
        )}
        <div className="roster-bay__sill">
          <div
            className={
              unnamed
                ? 'roster-portrait__name roster-portrait__name--unnamed'
                : 'roster-portrait__name'
            }
          >
            {horse.name}
          </div>
          {horse.hasChampionship && <div className="roster-spoken">Show winner</div>}
          <div className="roster-portrait__facts">
            <span aria-hidden="true">
              {horse.sex}&nbsp;· {horse.ageYears}y&nbsp;· {breed}
            </span>
            <span className="roster-spoken">
              {`${horse.sex}, ${horse.ageYears} ${horse.ageYears === 1 ? 'year' : 'years'} old, ${breed}`}
            </span>
          </div>
          <div className="roster-portrait__states">
            {stateLabels.map(({ key, label }) => (
              <div key={key} className="roster-portrait__state">
                <span
                  className={`roster-portrait__mark roster-portrait__mark--${key}`}
                  aria-hidden="true"
                />
                <div>
                  <span className="roster-spoken">{label}:</span>{' '}
                  {states[key] ?? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="roster-spoken">not known yet</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Link>
    </RosterBay>
  );
}, isSameBay);
