/**
 * StallFront: the top of the horse page (Equoria-mz0at.3; Q-DESK-922,
 * horsepage.jpg). The horse in its stall with its nameplate, tags and rosettes,
 * then the slate strip: show record, anything that needs saying, ten stats.
 *
 * No page uses it yet. It takes HorseProfileCard's props, so Equoria-mz0at.5 can
 * put it in that card's place once the paintings are in (Q-DESK-1114 B).
 *
 * The horse record holds things the player has not found out. Hand the pieces
 * below named values only, never the horse, its phenotype or the visit.
 */

import React from 'react';
import ActiveDisciplineTypes from '@/components/competition/ActiveDisciplineTypes';
import HealthBadge, { BadHealthWarning } from '@/components/horse/HealthBadge';
import PregnancyFeedingPanel from '@/components/horse/PregnancyFeedingPanel';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import { isBadHealth } from '@/lib/healthWords';
import { horseAgeDays, youngHorseDays } from '@/lib/horseAgeWords';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { rosterReturnPath, rosterReturnState } from '@/lib/rosterPlace';
import '@/styles/horsePage.css';
import type { Horse } from './HorseDetailPageTypes';
import { HorseStall, StallPictureNote } from './HorseStall';
import './HorseStall.css';
import { useHorseVisitData } from './horseVisitContext';
import OwnShowRecord, { ShowRecordLine } from './ShowRecordLine';
import { StallNameplate } from './StallNameplate';
import { OwnStallRosettes, StallRosettes } from './StallRosettes';
import { useHorseRename } from './useHorseRename';

interface StallFrontProps {
  horse: Horse;
  sireName: string | null;
  isEditing: boolean;
  editName: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onChangeEditName: (value: string) => void;
  refetch: () => void;
  /** The five buttons and three tags (Equoria-mz0at.4). */
  actions?: React.ReactNode;
  /** `horse-stall__layer` elements that lie exactly over the horse. */
  horseLayers?: React.ReactNode;
  /** The page's own links and buttons, on a row of the strip. */
  stripExtras?: React.ReactNode;
}

/** Read afresh on every render: the place in the roster changes. */
const backToRoster = () => ({
  to: rosterReturnPath(),
  state: rosterReturnState(),
  label: 'Back to Horse List',
});

function StripRow({ children }: { children: React.ReactNode }) {
  return <div className="horse-page-strip__row">{children}</div>;
}

function titleHint(title: string, breedingValueBoost: number | undefined) {
  return breedingValueBoost && breedingValueBoost > 0
    ? `${title} — Breeding value +${(breedingValueBoost * 100).toFixed(0)}%`
    : title;
}

export default function StallFront({
  horse,
  sireName,
  isEditing,
  editName,
  onStartEdit,
  onCancelEdit,
  onChangeEditName,
  refetch,
  actions,
  horseLayers,
  stripExtras,
}: StallFrontProps) {
  const visit = useHorseVisitData();
  const rename = useHorseRename({
    horseId: horse.id,
    currentName: horse.name,
    isEditing,
    editName,
    onStartEdit,
    onCancelEdit,
    onChangeEditName,
    refetch,
  });
  const picture = useHorseStallPicture(horse.imageUrl, horse.breed);
  const noteId = React.useId();

  const title = horse.currentTitle && (horse.titlePoints ?? 0) > 0 ? horse.currentTitle : null;
  const stats = Object.entries(horse.stats ?? {});
  const hasTags = Boolean(horse.displayedHealth || title || horse.forSale);

  return (
    <div className="stall-front">
      <HorseStall
        horse={{
          name: horse.name,
          unnamed: isUnnamed(horse.name),
          young: (horseAgeDays(horse.dateOfBirth) ?? Infinity) < youngHorseDays,
          picture,
          noteId,
        }}
        backLink={backToRoster()}
        rosettes={
          visit ? (
            <StallRosettes record={visit.showRecord ?? {}} hasTitle={title !== null} />
          ) : (
            <OwnStallRosettes horseId={horse.id} hasTitle={title !== null} />
          )
        }
        door={
          <StallNameplate
            name={horse.name}
            breed={horse.breed}
            sex={horse.gender}
            ageYears={horse.ageYears}
            dateOfBirth={horse.dateOfBirth}
            ownerName={visit?.owner?.username}
            rename={visit ? null : rename}
          >
            {hasTags && (
              <>
                {horse.displayedHealth && <HealthBadge band={horse.displayedHealth} />}
                {title && (
                  <span
                    className="horse-page-tag horse-page-tag--title"
                    title={titleHint(title, horse.breedingValueBoost)}
                    data-testid="horse-detail-title-ribbon"
                  >
                    {title}
                  </span>
                )}
                {horse.forSale && (
                  <span className="horse-page-tag horse-page-tag--sale">
                    {typeof horse.salePrice === 'number'
                      ? `For Sale — ${horse.salePrice.toLocaleString()} EQ`
                      : 'For Sale'}
                  </span>
                )}
              </>
            )}
          </StallNameplate>
        }
        actions={actions}
        horseLayers={horseLayers}
      />
      <div className="horse-page-strip">
        <StripRow>
          {visit ? (
            <ShowRecordLine record={visit.showRecord ?? {}} />
          ) : (
            <>
              <OwnShowRecord horseId={horse.id} />
              <ActiveDisciplineTypes horseId={horse.id} />
            </>
          )}
        </StripRow>
        {horse.displayedHealth && isBadHealth(horse.displayedHealth) && (
          <StripRow>
            <BadHealthWarning band={horse.displayedHealth} />
          </StripRow>
        )}
        {horse.inFoalSinceDate && (
          <StripRow>
            <PregnancyFeedingPanel
              inFoalSinceDate={horse.inFoalSinceDate}
              feedings={horse.pregnancyFeedingsByTier ?? {}}
              sireName={sireName}
              pregnancySireId={horse.pregnancySireId ?? null}
            />
          </StripRow>
        )}
        {/* With no picture the empty stall says it (HorseStall). */}
        {picture.src && picture.note && (
          <StripRow>
            <StallPictureNote id={noteId} picture={picture} />
          </StripRow>
        )}
        {stripExtras && <StripRow>{stripExtras}</StripRow>}
        {stats.length > 0 && (
          <StripRow>
            <dl className="horse-page-engraved stall-front__stats" aria-label="Stats">
              {stats.map(([stat, value]) => (
                <div key={stat} className="horse-page-engraved__entry">
                  <dt className="horse-page-engraved__label">{stat}</dt>
                  <dd
                    className="horse-page-engraved__value"
                    data-testid={`horse-quick-stat-${stat}`}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </StripRow>
        )}
      </div>
    </div>
  );
}

interface EmptyStallProps {
  /** What the page has to say, where the buttons stand: always in the first view. */
  board?: React.ReactNode;
  /** Lines in the strip under the stall. */
  children?: React.ReactNode;
}

/** The stall while a horse is read, or when there is none. */
export function EmptyStall({ board, children }: EmptyStallProps) {
  return (
    <div className="stall-front">
      <HorseStall
        horse={null}
        backLink={backToRoster()}
        door={
          <div className="stall-door" aria-hidden="true">
            <div className="stall-nameplate stall-nameplate--blank" />
          </div>
        }
        actions={board && <div className="stall-board">{board}</div>}
      />
      {children && (
        <div className="horse-page-strip">
          <StripRow>{children}</StripRow>
        </div>
      )}
    </div>
  );
}
