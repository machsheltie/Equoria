/**
 * HorseCard — canonical horse card for grid views.
 *
 * Used by StableView only. Replaced the local StableHorseCard that lived in
 * StableView.
 *
 * Text scale matches ItemCard so item and horse grids feel like one system:
 *   name     → text-base font-semibold truncate    (was text-[1.1rem] — too wide for a 260px column)
 *   subtitle → text-xs text-[var(--text-secondary)] truncate
 *   stat lbl → text-2xs uppercase tracking-wider (micro-label role, Equoria-06t06)
 *   stat val → text-[0.75rem] font-semibold
 *   chips    → text-2xs
 */

import { useId } from 'react';
import { cn, getBreedName } from '@/lib/utils';
import { getHorseImage } from '@/lib/breed-images';
import { careChipStatus, trainingCooldownChip } from '@/lib/utils/care-status-utils';
import { getPregnancyProgress, gestationDays } from '@/lib/utils/pregnancyChances';
import { CareChip } from '@/components/common/CareChip';
import { deriveHorseChip } from '@/components/hub/NarrativeChip';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { GoldBorderFrame } from '@/components/ui/GoldBorderFrame';
import type { HorseCardData } from '@/lib/api-client';
import type { SimpleHorseStats } from '@/lib/api/types';
import './horseCard.css';

const statKeys: { label: string; key: keyof SimpleHorseStats }[] = [
  { label: 'PRC', key: 'precision' },
  { label: 'STR', key: 'strength' },
  { label: 'SPD', key: 'speed' },
  { label: 'AGI', key: 'agility' },
  { label: 'INT', key: 'intelligence' },
  { label: 'STA', key: 'stamina' },
  { label: 'BAL', key: 'balance' },
  { label: 'FLX', key: 'flexibility' },
  { label: 'OBD', key: 'obedience' },
  { label: 'FCS', key: 'focus' },
];

function getStat(horse: HorseCardData, stat: keyof SimpleHorseStats): number {
  return horse[stat] ?? 0;
}

interface HorseCardProps {
  horse: HorseCardData;
  onClick?: () => void;
  /** Hide the bottom care strip (e.g., when used in a horse picker modal). */
  hideCareStrip?: boolean;
  /** Hide the ten-stat grid (compact picker variant). */
  hideStats?: boolean;
  /** Selected/active state — gold accent border. */
  selected?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function HorseCard({
  horse,
  onClick,
  hideCareStrip = false,
  hideStats = false,
  selected = false,
  className,
  'data-testid': dataTestId = 'horse-card',
}: HorseCardProps) {
  const age = horse.ageYears;
  const sex = horse.sex ?? '';
  // No trait chip: the list's single `trait` column is a dead legacy value that
  // nothing writes and that ignores reveal state; revealed traits show on the
  // Genetics tab (Equoria-icfnx).
  const cooldown = trainingCooldownChip(horse.trainingCooldown);
  // Equoria-yyn7 — in-foal indicator so users can manage multiple pregnant
  // mares from list/grid views without drilling into each HorseDetailPage.
  // Reuses the same gestation math as PregnancyFeedingPanel (no new API call).
  const pregnancy = getPregnancyProgress(horse.inFoalSinceDate);
  const pregnancyTooltip = pregnancy
    ? pregnancy.isOverdue
      ? `In foal — foaling imminent (Day ${gestationDays}+ of ${gestationDays})`
      : `In foal — Day ${pregnancy.gestationDay} of ${gestationDays}, ${pregnancy.daysRemaining} ${pregnancy.daysRemaining === 1 ? 'day' : 'days'} remaining`
    : '';

  // Equoria-55bo.6 — championship frame. Spec 11.3.13 reserves the ornate
  // GoldBorderFrame for championship horses. `hasChampionship` is REAL
  // backend-derived data (the horse has >=1 actual 1st-place
  // CompetitionResult — see the GET /horses list serializer), NOT a
  // hardcoded "featured" flag. Cards for non-champion horses render bare.
  const isChampion = horse.hasChampionship === true;

  // Her Bad health sentence (ruling q28), as the Home card says it. Only that
  // line is asked for; every other chip needs a field not passed here.
  const badHealth = deriveHorseChip({
    name: isUnnamed(horse.name) ? null : horse.name,
    health: horse.displayedHealth,
    feedHealth: horse.feedHealth,
  });
  const badHealthId = useId();

  const card = (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={`View ${horse.name}`}
      aria-describedby={badHealth ? badHealthId : undefined}
      data-testid={dataTestId}
      className={cn(
        'horse-card w-full text-left bg-[var(--glass-bg)] border rounded-[var(--radius-lg)] overflow-hidden',
        'transition-all duration-[250ms]',
        'shadow-[var(--shadow-card)]',
        /* Equoria-o5hub.20 (D-05): hover lift/glow + focus-visible ring route
           through the canonical .glass-panel-interactive — allowed only
           because the card is clickable. The component-local backdrop-filter
           was removed (blur is owned by Surface panel/overlay — a grid of
           per-card blur layers violated the single-blur rule, §4). */
        onClick && [
          'glass-panel-interactive',
          'active:translate-y-0 active:shadow-[var(--glow-gold)] active:border-[var(--gold-primary)]',
        ],
        selected
          ? 'border-[var(--gold-primary)] shadow-[var(--glow-gold)]'
          : 'border-[var(--glass-border)]',
        className
      )}
    >
      {/* Top: portrait + identity */}
      <div className="flex gap-3 p-3 pb-0">
        <div className="w-16 h-16 rounded-[var(--radius-md)] flex items-center justify-center flex-shrink-0 relative bg-gradient-to-br from-[var(--bg-midnight)] to-[var(--bg-twilight)] overflow-hidden">
          <img
            src={getHorseImage(horse.imageUrl, horse.breed)}
            alt={horse.name}
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/images/horse-placeholder.png';
            }}
          />
          {/* No horse-wide level badge: a level exists only per discipline (owner
              ruling q227); the list never sent one (Equoria-49ouo). */}
        </div>

        <div className="flex-1 min-w-0">
          <p
            className="text-base font-semibold text-[var(--text-primary)] truncate mb-0.5"
            style={{ fontFamily: 'var(--font-body)' }}
            title={horse.name}
          >
            {horse.name}
          </p>
          <p className="text-xs text-[var(--text-secondary)] truncate">
            {getBreedName(horse.breed)}
          </p>
          <p className="text-xs text-[var(--text-secondary)] truncate">
            {[sex, age ? `${age} yrs` : null].filter(Boolean).join(' · ')}
          </p>
          {/* Equoria-92ss — phenotype coat color chip. Hidden entirely for
              legacy horses with no color recorded. */}
          <div className="mt-1 flex flex-wrap gap-1">
            {/* Equoria-yyn7 — in-foal badge. Hidden when not pregnant. */}
            {pregnancy ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-2xs font-semibold bg-[var(--gold-dim)] text-[var(--bg-midnight)] truncate max-w-full"
                title={pregnancyTooltip}
                aria-label={pregnancyTooltip}
                data-testid="horse-card-pregnancy-badge"
              >
                {pregnancy.isOverdue ? '🐴 Foaling' : `🐴 ${pregnancy.daysRemaining}d`}
              </span>
            ) : null}
            {(() => {
              const colorName = horse.phenotype?.colorName ?? null;
              if (!colorName) return null;
              return (
                <span
                  className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] text-2xs font-medium bg-[var(--glass-glow)] text-[var(--gold-light)] truncate max-w-full"
                  title={colorName}
                  data-testid="horse-card-color-chip"
                >
                  {colorName}
                </span>
              );
            })()}
            {/* Equoria-tjai — Epic 31D temperament chip. Hidden when null. */}
            {horse.temperament ? (
              <span
                className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] text-2xs font-medium bg-[var(--glass-glow)] text-[var(--gold-light)] truncate max-w-full"
                title={horse.temperament}
                data-testid="horse-card-temperament-chip"
              >
                {horse.temperament}
              </span>
            ) : null}
            {/* Equoria-u7e6 — Epic 31F conformation title chip. Hidden when null.
                Tooltip surfaces breedingValueBoost (decimal multiplier → percentage). */}
            {horse.currentTitle ? (
              <span
                className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] text-2xs font-semibold bg-[var(--gold-dim)] text-[var(--bg-midnight)] truncate max-w-full"
                title={
                  horse.breedingValueBoost && horse.breedingValueBoost > 0
                    ? `${horse.currentTitle} — Breeding value +${(horse.breedingValueBoost * 100).toFixed(0)}%`
                    : horse.currentTitle
                }
                data-testid="horse-card-title-chip"
              >
                {horse.currentTitle}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {badHealth && (
        <p id={badHealthId} className="horse-card__bad-health">
          {badHealth.text}
        </p>
      )}

      {/* Stats — compact 5×2 grid, the ten stats */}
      {!hideStats && (
        <div className="grid grid-cols-5 gap-x-2 gap-y-1 px-3 pt-3" data-horse-card-stats>
          {statKeys.map(({ label, key }) => (
            <div key={label} className="flex items-center justify-between min-w-0">
              <span className="text-2xs text-[var(--text-secondary)] uppercase tracking-wider font-medium">
                {label}
              </span>
              <span className="text-[0.75rem] font-semibold text-[var(--cream)] tabular-nums">
                {getStat(horse, key)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Care strip */}
      {!hideCareStrip && (
        <div className="flex gap-1 px-3 py-3 mt-2 border-t border-[var(--glass-border)] overflow-hidden">
          <CareChip label="Fed" status={careChipStatus(horse.lastFedDate, 1, 3)} />
          <CareChip label="Shod" status={careChipStatus(horse.lastShod, 7, 14)} />
          <CareChip label="Groomed" status={careChipStatus(horse.lastGroomed, 3, 7)} />
          <CareChip label="Vetted" status={careChipStatus(horse.lastVettedDate, 7, 14)} />
          <CareChip label={cooldown.label} status={cooldown.status} />
        </div>
      )}
    </button>
  );

  if (!isChampion) {
    return card;
  }

  // Champion (>=1 real 1st-place win): wrap in the ornate GoldBorderFrame so
  // the championship horse is visually highlighted per Spec 11.3.13.
  return (
    <div data-testid={`horse-card-champion-frame-${horse.id}`}>
      <GoldBorderFrame className="rounded-[var(--radius-lg)]">{card}</GoldBorderFrame>
    </div>
  );
}

export default HorseCard;
