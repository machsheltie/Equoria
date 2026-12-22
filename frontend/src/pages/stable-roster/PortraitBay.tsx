/**
 * PortraitBay — one horse looking out of its bay (Equoria-1sx3d.6; wireframe F2).
 *
 * The whole bay is one link to the horse, with nothing else to press in it:
 * the horse, its name, then "Mare · 7y · Arabian", then Care, Training and
 * Breeding, always written out. No stat, price, color or genetics here; those
 * are in the Ledger and on the horse's page.
 */
import React from 'react';
import { Link } from 'react-router';
import { GoldBorderFrame } from '@/components/ui/GoldBorderFrame';
import { deriveHorseChip } from '@/components/hub/NarrativeChip';
import { getHorseStallImage, getStallStandIn } from '@/lib/horseStallImage';
import { isUnnamed } from '@/lib/horseNamePolicy';
import type { HorseListItemDto } from '@/lib/api-client';
import { RosterBay } from './RosterFrame';

/** The fields of a `GET /horses` row a bay reads. */
export type PortraitHorse = Pick<
  HorseListItemDto,
  | 'id'
  | 'name'
  | 'sex'
  | 'ageYears'
  | 'breed'
  | 'imageUrl'
  | 'displayedHealth'
  | 'feedHealth'
  | 'hasChampionship'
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

/** The first letter or number of the name, for the crest. */
function crestInitial(name: string): string {
  return (
    name
      .normalize('NFC')
      .match(/[\p{L}\p{N}]/u)?.[0]
      .toLocaleUpperCase() ?? ''
  );
}

/** The horse in its bay, or its crest when there is no picture or it cannot load. */
function BayPicture({ horse }: { horse: PortraitHorse }) {
  const [failed, setFailed] = React.useState<string[]>([]);
  const chosen = getHorseStallImage(horse.imageUrl, horse.breed);
  const shown = chosen.src && failed.includes(chosen.src) ? getStallStandIn(horse.breed) : chosen;
  const src = shown.src && !failed.includes(shown.src) ? shown.src : null;

  return (
    <div className="roster-bay__opening">
      {src && (
        <img
          key={src}
          className={
            shown.kind === 'cutOut'
              ? 'roster-portrait__horse'
              : 'roster-portrait__horse roster-portrait__horse--stand-in'
          }
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed((earlier) => [...earlier, src])}
        />
      )}
      {!(src && shown.kind === 'cutOut') && (
        <span className="roster-portrait__crest" aria-hidden="true">
          {crestInitial(horse.name)}
        </span>
      )}
    </div>
  );
}

export function PortraitBay({ horse, states }: { horse: PortraitHorse; states: PortraitStates }) {
  const unnamed = isUnnamed(horse.name);
  const breed = horse.breed?.name ?? 'breed not recorded';
  // Only the Bad health line is asked for; every other chip needs a field not passed here.
  const badHealth = deriveHorseChip({
    name: unnamed ? null : horse.name,
    health: horse.displayedHealth,
    feedHealth: horse.feedHealth,
  });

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
          {badHealth && <div className="roster-portrait__warning">{badHealth.text}</div>}
        </div>
      </Link>
    </RosterBay>
  );
}
