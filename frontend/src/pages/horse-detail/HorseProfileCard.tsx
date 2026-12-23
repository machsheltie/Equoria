/**
 * HorseProfileCard — top-of-page profile card (portrait, name + inline
 * rename, badges/ribbons, in-foal panel, quick-stats summary).
 * Owner request 2026-10-28 (Equoria-2w4yo): the line under the name that
 * listed breed, color, age, gender, health, temperament and markings is gone;
 * those facts live in the Overview tab's Horse Details ledger. Owner ruling
 * q225 (2026-10-28): the show record line (Win/Place/Show, Winnings, Points)
 * sits right under the name, before the stats.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Design-system migration (Equoria-o5hub.20): the identity block (portrait,
 * h1 name, metadata, back link, edit action) renders through the canonical
 * EntityHeader (D-01 — identity detail page). The inline-rename form renders
 * through EntityHeader's titleSlot (Equoria-o5hub ratchet), so the portrait /
 * back link / metadata stay mounted while editing.
 */

import React from 'react';
import { Edit, ShoppingCart, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/IconButton';
import { EntityHeader } from '@/components/layout/EntityHeader';
import { Surface } from '@/components/ui/Surface';
import { GoldBorderFrame } from '@/components/ui/GoldBorderFrame';
import HealthBadge from '../../components/horse/HealthBadge';
import PregnancyFeedingPanel from '../../components/horse/PregnancyFeedingPanel';
import { getHorseImage, getHorseImageStyle } from '@/lib/breed-images';
import { findColorPicture } from '@/lib/horseStallImage';
import { cn } from '@/lib/utils';
import '@/components/horse/horsePicture.css';
import { InlineError } from '@/components/ui/state/InlineError';
import { horseNameMaxLength, isUnnamed } from '@/lib/horseNamePolicy';
import { rosterReturnPath, rosterReturnState } from '@/lib/rosterPlace';
import { getStatColor, getStatIcon } from './statHelpers';
import OwnShowRecord, { ShowRecordLine } from './ShowRecordLine';
import ActiveDisciplineTypes from '@/components/competition/ActiveDisciplineTypes';
import { useHorseRename } from './useHorseRename';
import { useHorseVisitData } from './horseVisitContext';
import type { Horse } from './HorseDetailPageTypes';

interface HorseProfileCardProps {
  horse: Horse;
  sireName: string | null;
  isEditing: boolean;
  editName: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onChangeEditName: (value: string) => void;
  refetch: () => void;
}

const HorseProfileCard: React.FC<HorseProfileCardProps> = ({
  horse,
  sireName,
  isEditing,
  editName,
  onStartEdit,
  onCancelEdit,
  onChangeEditName,
  refetch,
}) => {
  // Visitor mode (q205): the same card, read-only — no rename, and the show
  // record comes from the visit.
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
  const horseIsUnnamed = isUnnamed(horse.name);
  const picture = getHorseImage(horse.imageUrl, horse.breed);

  // Shared metadata block rendered inside the EntityHeader metadata slot.
  const identityMetadata = (
    <div className="min-w-0 space-y-1">
      {visit ? (
        <ShowRecordLine record={visit.showRecord ?? {}} />
      ) : (
        <>
          <OwnShowRecord horseId={horse.id} />
          <ActiveDisciplineTypes horseId={horse.id} />
        </>
      )}
      {visit?.owner && (
        <p className="fantasy-caption text-[var(--text-secondary)]" data-testid="horse-owner-line">
          Owned by {visit.owner.username}
        </p>
      )}
      {/* Badges row */}
      <div className="flex items-center gap-3 flex-wrap">
        {horse.displayedHealth && <HealthBadge band={horse.displayedHealth} showBadHealthWarning />}
        {/* Equoria-8xfo (31F-FE-2) — Conformation title ribbon.
            Hidden when never-shown (titlePoints === 0 || currentTitle === null).
            Tooltip surfaces breedingValueBoost as +X%. */}
        {horse.currentTitle && (horse.titlePoints ?? 0) > 0 ? (
          <span
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--gold-dim)] text-[var(--bg-midnight)]"
            title={
              horse.breedingValueBoost && horse.breedingValueBoost > 0
                ? `${horse.currentTitle} — Breeding value +${(
                    horse.breedingValueBoost * 100
                  ).toFixed(0)}%`
                : (horse.currentTitle ?? '')
            }
            data-testid="horse-detail-title-ribbon"
          >
            <span aria-hidden="true">🏆</span>
            {horse.currentTitle}
          </span>
        ) : null}
      </div>
      {horse.forSale && (
        <div className="flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-[var(--badge-success-bg)] border border-[var(--role-success-border)] text-[var(--status-success)] text-xs w-fit">
          <ShoppingCart className="w-3 h-3" />
          {/* A missing price is not "0 EQ" (Equoria-qqhwh): name no price. */}
          {typeof horse.salePrice === 'number'
            ? `For Sale — ${horse.salePrice.toLocaleString()} EQ`
            : 'For Sale'}
        </div>
      )}
    </div>
  );

  /* Inline rename form — rendered through EntityHeader's titleSlot so the
     rest of the header (portrait, back link, metadata) stays mounted while
     editing (Equoria-o5hub ratchet; previously the whole header was swapped
     out for the bare form). */
  const renameForm = (
    <form onSubmit={rename.submit} data-testid="horse-rename-form">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="text"
          value={editName}
          onChange={(e) => rename.change(e.target.value)}
          autoFocus
          /* The real limit, so the field stops where the game stops
             (Equoria-zalyb: 40 characters). It used to stop at 50 while the
             server accepted 100 — two numbers, neither of them the rule. */
          maxLength={horseNameMaxLength}
          aria-label="Horse name"
          aria-describedby="horse-rename-counter"
          aria-invalid={rename.error !== null}
          className="font-semibold text-2xl text-[var(--text-primary)] bg-[var(--glass-bg)] border border-[var(--alpha-gold-primary-40)] rounded-[var(--radius-md)] px-3 py-1 outline-none focus:border-[var(--alpha-gold-primary-70)] focus:shadow-[var(--glow-gold)]"
        />
        <Button type="submit" size="sm" disabled={rename.isSaving}>
          {rename.isSaving ? 'Saving...' : 'Save'}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={rename.cancel}>
          Cancel
        </Button>
        <IconButton
          type="button"
          aria-label="Cancel editing"
          onClick={rename.cancel}
          icon={<X className="w-5 h-5 text-[var(--text-secondary)]" />}
        />
      </div>
      {/* How much room is left, in the functional voice (Proda Sans) DESIGN.md
          assigns to editable horse-name fields. */}
      <p
        id="horse-rename-counter"
        className="mt-1 text-xs fantasy-body text-[var(--text-secondary)] tabular-nums"
        data-testid="horse-rename-counter"
      >
        {rename.charactersLeft} of {horseNameMaxLength} characters left
      </p>
      {rename.error && <InlineError message={rename.error} className="mt-1" />}
    </form>
  );

  /* An unnamed horse is an invitation, not an error — same h1, same type role
     (Basteleur Moonlight via .type-entity-title), held back in the secondary
     text color so the word reads as a blank waiting to be filled rather than a
     name someone chose. The line beneath says what to do; the pencil beside it
     does it. */
  const unnamedTitle = (
    <div className="min-w-0">
      <h1 className="type-entity-title break-words" data-testid="horse-unnamed-title">
        <span className="text-[var(--text-secondary)] italic">{horse.name}</span>
      </h1>
      <p className="mt-1 text-sm fantasy-body text-[var(--text-secondary)]">
        She is waiting for a name — the pencil is yours whenever you are ready.
      </p>
    </div>
  );

  return (
    <div data-testid="horse-profile-gold-frame">
      <GoldBorderFrame className="rounded-[var(--radius-lg)]">
        <Surface variant="panel" className="p-6">
          {/* EntityHeader (D-01) — canonical identity header: portrait, h1 name
          (wraps, no truncation), metadata badges, back link, edit action.
          While editing, titleSlot swaps the h1 for the inline rename form and
          the edit action is hidden (the form carries its own cancel/save). */}
          <EntityHeader
            name={horse.name}
            titleSlot={
              visit ? undefined : isEditing ? renameForm : horseIsUnnamed ? unnamedTitle : undefined
            }
            backLink={{
              to: rosterReturnPath(),
              state: rosterReturnState(),
              label: 'Back to Horse List',
            }}
            className="py-0"
            image={
              <div
                className={cn(
                  'w-32 md:w-64 rounded-[var(--radius-lg)] border border-[var(--glass-hover)] overflow-hidden',
                  // A color picture has no background: it stands against the same wall as in every small frame.
                  findColorPicture(picture) ? 'horse-picture--standing' : 'bg-[var(--glass-bg)]'
                )}
              >
                <img
                  src={picture}
                  alt={horseIsUnnamed ? 'A horse who has not been named yet' : horse.name}
                  /* No height on the frame: the picture sets it, so the whole horse
                     shows whatever the picture's shape. width and height only hold
                     a 4:3 space, the shape of the paintings, while it loads. */
                  width={1024}
                  height={768}
                  className="block w-full h-auto"
                  style={getHorseImageStyle(horse.imageUrl, horse.breed)}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/horse-placeholder.png';
                  }}
                />
              </div>
            }
            metadata={identityMetadata}
            actions={
              isEditing || visit ? undefined : (
                <IconButton
                  ref={rename.pencilRef}
                  type="button"
                  /* No age gate: the owner ruled a horse may be renamed at will.
                 The label changes for a horse who has never been named, because
                 for her this is naming, not editing. */
                  aria-label={horseIsUnnamed ? 'Name this horse' : 'Edit horse name'}
                  onClick={rename.start}
                  icon={<Edit className="w-5 h-5 text-[var(--text-secondary)]" />}
                />
              )
            }
          />

          {/* In-foal panel — feed-system redesign 2026-04-29 (B6, Equoria-ta4s). */}
          {horse.inFoalSinceDate && (
            <div className="mb-4">
              <PregnancyFeedingPanel
                inFoalSinceDate={horse.inFoalSinceDate}
                feedings={horse.pregnancyFeedingsByTier ?? {}}
                sireName={sireName}
                pregnancySireId={horse.pregnancySireId ?? null}
              />
            </div>
          )}

          {/* Quick Stats Summary */}
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {Object.entries(horse.stats).map(([statName, value]) => (
              <div
                key={statName}
                className="flex flex-col items-center p-3 bg-[var(--bg-midnight)] rounded-[var(--radius-sm)] border border-[var(--glass-border)]"
              >
                <div className={`mb-1 ${getStatColor(value)}`}>{getStatIcon(statName)}</div>
                <span className="text-xs fantasy-caption text-[var(--text-secondary)] capitalize">
                  {statName}
                </span>
                <span
                  className="text-lg font-semibold tabular-nums text-[var(--text-primary)]"
                  data-testid={`horse-quick-stat-${statName}`}
                >
                  {value}
                </span>
              </div>
            ))}
          </div>
        </Surface>
      </GoldBorderFrame>
    </div>
  );
};

export default HorseProfileCard;
