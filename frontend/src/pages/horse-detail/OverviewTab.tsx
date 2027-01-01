/**
 * OverviewTab — Horse Details ledger + trait chips.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Horse Details (Equoria-0l0tq; owner rulings q71 2026-10-26): Health and
 * Hunger bars and the Bond beside a care record of age, birth, sex and the Last
 * Shod / Last Trained / Last Groomed dates. Owner request 2026-10-28
 * (Equoria-2w4yo): the section is titled "Horse Details" and, since the line
 * under the horse's name is gone, carries Color, Breed (provisional, q206),
 * Markings and Temperament directly below Gender — the same values the line
 * showed: color from the visible phenotype, never the hidden genotype. A ledger, not a wall of tiles
 * (PRODUCT.md structural anti-SaaS rules). Bond shows at every age (owner ruling
 * 2026-10-26). The age reads in days while a horse is under 3 (Equoria-q4uzh).
 *
 * Owner ruling 2026-10-28 (Equoria-67yn9, supersedes q217): Last Trained and
 * Last Groomed moved out of Horse Details onto the Care Team's trainer and
 * groom lines; Last Shod stays here. It is marked when shod more than a week
 * ago, and never on a horse the card does not count for shoes (Equoria-56o3q).
 *
 * Care Team (owner request 2026-10-28, Equoria-a6t0u): the assigned trainer
 * that sat at the foot of Horse Details is now its own Care Team section with
 * the assigned trainer, groom and rider (CareTeamSection).
 *
 * The show record moved under the horse's name (owner ruling q225, 2026-10-28;
 * ShowRecordLine in HorseProfileCard). Breed sits above Age (q206) and the
 * Color row carries the coat's shade, "Dark Bay" (Q-DESK-814, was q214), and a white
 * pattern that shows, "Chestnut Sabino" (Q-DESK-1088 A).
 */

import React from 'react';
import { formatDate } from '@/lib/formatDate';
import { canBeShod } from '@/lib/careMarks';
import { gameDayIndex } from '@/lib/gameTime';
import { horseAgeDays, horseAgeWords, youngHorseDays } from '@/lib/horseAgeWords';
import CareTeamSection, { VisitorCareTeam } from './CareTeamSection';
import FoalDevelopmentSection from './FoalDevelopmentSection';
import FoalGroomingStrip from '@/components/horse/FoalGroomingStrip';
import { useHorseVisitData } from './horseVisitContext';
import { InlineError } from '@/components/ui/state';
import { HealthLevelBar } from '@/components/horse/HealthLevelBar';
import { useFoalDevelopment } from '@/hooks/api/useBreeding';
import { useHorseCareStatus } from '@/hooks/api/useHorseCareStatus';
import { userMessageFor } from '@/lib/http/userMessage';
import { getBreedName } from '@/lib/utils';
import { colorWithShade } from '@/lib/coatColor';
import MarkingsPanel from '@/components/horse/MarkingsPanel';
import type { Horse } from './HorseDetailPageTypes';
import '@/styles/horsePage.css';
import '@/styles/horseCare.css';

type Glow = 'ready' | 'overdue' | null;

/** One ledger row. */
const LedgerRow: React.FC<{ label: string; children: React.ReactNode; testId?: string }> = ({
  label,
  children,
  testId,
}) => (
  <div className="horse-page-ledger__row">
    <dt className="horse-page-ledger__label">{label}</dt>
    <dd className="horse-page-ledger__value" data-testid={testId}>
      {children}
    </dd>
  </div>
);

/** One care-date row. The glow is color plus a text note, never color alone. */
const CareDateRow: React.FC<{
  label: string;
  date: string | null | undefined;
  glow: Glow;
  testId: string;
}> = ({ label, date, glow, testId }) => (
  <div className="horse-page-ledger__row">
    <dt className="horse-page-ledger__label">{label}</dt>
    <dd className="horse-page-ledger__value" data-testid={testId} data-glow={glow ?? 'none'}>
      {formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' }, 'Never')}
      {glow === 'ready' && <span className="horse-status__spoken"> (ready now)</span>}
      {glow === 'overdue' && <span className="horse-status__spoken"> (more than a week ago)</span>}
    </dd>
  </div>
);

/**
 * Shod more than a week ago, or never (owner ruling 2026-10-23), on a horse that
 * is counted for shoes at all: never at 21 or over, as on its card.
 */
const isShoeOverdue = (horse: Horse, lastShod: string | null): boolean =>
  canBeShod({ ageYears: horse.ageYears }) &&
  (!lastShod || gameDayIndex(new Date()) - gameDayIndex(lastShod) > 7);

const OverviewTab: React.FC<{
  horse: Horse;
  onOpenTemperamentReference?: () => void;
  onAssignRider?: () => void;
}> = ({ horse, onOpenTemperamentReference, onAssignRider }) => {
  // Visitor mode (q205): the care dates are the owner's read; a visitor's page
  // shows the rest of Horse Details and the Care Team from the visit.
  const visit = useHorseVisitData();
  const horseId = Number(horse.id);
  const careStatus = useHorseCareStatus(visit ? 0 : horseId);
  const care = visit ? undefined : careStatus.data;
  const ageInDays = horseAgeDays(horse.dateOfBirth);
  const isOwnedFoal = !visit && ageInDays !== null && ageInDays < youngHorseDays;
  const development = useFoalDevelopment(isOwnedFoal ? horseId : 0);
  const foalBondScore = development.isSuccess ? development.data?.bondScore : undefined;
  const bondScore = isOwnedFoal ? foalBondScore : horse.bondScore;

  return (
    <div data-testid="horse-detail-overview">
      <section className="horse-page-section" aria-labelledby="horse-status-heading">
        <h3 id="horse-status-heading" className="horse-page-title">
          Horse Details
        </h3>
        <div className="horse-page-columns">
          <div className="horse-status__condition">
            <HealthLevelBar
              title="Health Status"
              level={horse.displayedHealth}
              testId="health-status-bar"
            />
            <HealthLevelBar
              title="Hunger Status"
              level={horse.feedHealth}
              testId="hunger-status-bar"
            />
            {typeof bondScore === 'number' && (
              <div data-testid="horse-bond">
                <div className="horse-status__bond-head">
                  <p className="horse-page-label">Bond</p>
                  <p className="horse-status__bond-value">{bondScore}</p>
                </div>
                <div
                  className="horse-page-meter"
                  role="meter"
                  aria-label="Bond"
                  aria-valuenow={bondScore}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="horse-page-meter__fill"
                    style={
                      {
                        '--horse-page-meter-value': Math.min(100, Math.max(0, bondScore)) / 100,
                      } as React.CSSProperties
                    }
                  />
                </div>
              </div>
            )}
          </div>

          <dl className="horse-page-ledger">
            <LedgerRow label="Breed" testId="horse-detail-breed">
              {getBreedName(horse.breed)}
            </LedgerRow>
            {horse.breedRegistrationStatus === 'ineligible' && (
              <LedgerRow label="Registration" testId="horse-breed-registration">
                <span className="horse-page-tone--warning">
                  Ineligible for automatic Camarillo White registration
                </span>
              </LedgerRow>
            )}
            <LedgerRow label="Age" testId="horse-age">
              {horseAgeWords(horse.age, horse.dateOfBirth)}
            </LedgerRow>
            <LedgerRow label="Date of Birth">
              {formatDate(
                horse.dateOfBirth,
                { month: 'long', day: 'numeric', year: 'numeric' },
                'Not recorded'
              )}
            </LedgerRow>
            <LedgerRow label="Gender">
              <span className="horse-status__gender">{horse.gender}</span>
            </LedgerRow>
            {/* Equoria-lsi5 + Equoria-iwy3 — phenotype.colorName is the visible
                color. Legacy horses (phenotype: null) never read 'Unknown';
                'not recorded' is the honest fallback. */}
            <LedgerRow label="Color" testId="horse-detail-color">
              {colorWithShade(
                horse.phenotype?.colorName,
                horse.phenotype?.shade,
                horse.whitePattern
              )}
            </LedgerRow>
            <LedgerRow label="Markings" testId="horse-detail-markings">
              <MarkingsPanel markings={horse.markings} inline />
            </LedgerRow>
            {/* Q-DESK-1012 A: the server picks and words the hair lines. */}
            {horse.hairLines?.map((line) => (
              <LedgerRow key={line.label} label={line.label}>
                {line.value}
              </LedgerRow>
            ))}
            {/* Equoria-8k7k + Equoria-876o — temperament with the reference
                trigger; Equoria-1k4n — 'not recorded' for legacy horses. */}
            <LedgerRow label="Temperament" testId="horse-temperament-line">
              <span data-testid="horse-temperament-value">
                {horse.temperament ?? 'not recorded'}
              </span>
              {onOpenTemperamentReference && (
                <button
                  type="button"
                  onClick={onOpenTemperamentReference}
                  className="horse-page-link horse-page-link--standalone horse-status__learn"
                  data-testid="temperament-reference-open"
                  aria-label="Open temperament reference"
                >
                  Learn more
                </button>
              )}
            </LedgerRow>
            {care && (
              <>
                <CareDateRow
                  label="Last Shod"
                  date={care.lastShod}
                  glow={isShoeOverdue(horse, care.lastShod) ? 'overdue' : null}
                  testId="last-shod"
                />
              </>
            )}
          </dl>
        </div>
        {!visit && careStatus.isPending && (
          <p className="horse-page-loading" role="status">
            Loading shoeing, training and grooming dates…
          </p>
        )}
        {!visit && careStatus.isError && (
          <div className="horse-status__failed" data-testid="care-status-error">
            <InlineError message={userMessageFor(careStatus.error).message} />
            <button
              type="button"
              className="horse-page-button horse-page-button--quiet"
              onClick={() => careStatus.refetch()}
            >
              Try Again
            </button>
          </div>
        )}
      </section>

      {visit ? (
        <VisitorCareTeam careTeam={visit.careTeam ?? null} />
      ) : (
        <CareTeamSection
          horseId={horseId}
          age={horse.age}
          onAssignRider={onAssignRider}
          careDates={care}
        />
      )}

      {isOwnedFoal && <FoalGroomingStrip horseId={horseId} />}

      {isOwnedFoal && <FoalDevelopmentSection development={development} />}
    </div>
  );
};

export default OverviewTab;
