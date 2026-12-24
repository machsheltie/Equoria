/**
 * PregnancyFeedingPanel — feed-system redesign 2026-04-29
 * (Equoria-ta4s, parent: Equoria-3gqg).
 *
 * Renders the in-foal status panel on the HorseDetailPage when a mare has
 * `inFoalSinceDate` set. Shows:
 *   1. Gestation day X of 7 + days remaining countdown.
 *   2. Per-tier feeding counters accrued during the gestation window.
 *   3. No trait-chance numbers: feeding still counts toward the foal's traits,
 *      but the odds stay secret (owner ruling 2026-10-29 q293, Equoria-9kakx).
 *   4. Sire name (when supplied by the parent page after a useHorse lookup).
 *   5. "Foaling imminent" banner once 7+ days have elapsed but the foaling
 *      job hasn't materialised the foal yet.
 *
 * Pure component: takes the in-foal fields as props. The parent
 * (HorseDetailPage) is responsible for fetching the sire and passing the
 * `sireName` if it wants to display it.
 *
 * Time zones: countdown is computed from `Date.now()` minus the parsed
 * ISO timestamp. ISO timestamps are absolute (UTC), so the comparison is
 * UTC-safe regardless of the browser's local tz.
 */

import React from 'react';
import { getPregnancyProgress, gestationDays } from '@/lib/utils/pregnancyChances';
import '@/styles/horsePage.css';
import '@/styles/horseCare.css';

const tierLabels: Record<string, string> = {
  basic: 'Basic',
  performance: 'Performance',
  performancePlus: 'Performance Plus',
  highPerformance: 'High Performance',
  elite: 'Elite',
};

// Stable display order — drives the rendered list independent of object-key insertion order.
const tierOrder: Array<keyof typeof tierLabels> = [
  'elite',
  'highPerformance',
  'performancePlus',
  'performance',
  'basic',
];

export interface PregnancyFeedingPanelProps {
  /** ISO timestamp when the mare was bred. Null/undefined = not pregnant → renders nothing. */
  inFoalSinceDate?: string | null;
  /** Per-tier feeding counters from `Horse.pregnancyFeedingsByTier`. */
  feedings: Record<string, number>;
  /** Display name of the sire, looked up by the parent via pregnancySireId. */
  sireName?: string | null;
  /** Says that there is a sire while his name is missing; never shown. */
  pregnancySireId?: number | null;
}

export const PregnancyFeedingPanel: React.FC<PregnancyFeedingPanelProps> = ({
  inFoalSinceDate,
  feedings,
  sireName,
  pregnancySireId,
}) => {
  const progress = getPregnancyProgress(inFoalSinceDate);
  if (!progress) return null;
  const { gestationDay, daysRemaining, isOverdue } = progress;

  // Sire row: render only when we have something meaningful to show.
  const hasSireInfo = Boolean(sireName) || pregnancySireId != null;
  // True while his name is read, when that fails, and when he has left the game.
  const sireDisplay = sireName || 'A stallion whose name is not at hand';

  return (
    <div className="horse-in-foal" data-testid="pregnancy-feeding-panel">
      <div className="horse-in-foal__heading">
        <h3 className="horse-page-subtitle">
          In foal — Day {gestationDay} of {gestationDays}
        </h3>
        <span
          className={isOverdue ? 'horse-page-quiet horse-page-tone--warning' : 'horse-page-quiet'}
          data-testid="pregnancy-days-remaining"
        >
          {isOverdue
            ? 'Foaling imminent'
            : `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} remaining`}
        </span>
      </div>

      {hasSireInfo && (
        <p className="horse-page-quiet">
          Sire:{' '}
          <span className="horse-in-foal__sire" data-testid="pregnancy-sire-name">
            {sireDisplay}
          </span>
        </p>
      )}

      <div>
        <p className="horse-page-label">Feedings so far:</p>
        <ul className="horse-page-ledger horse-page-ledger--paired">
          {tierOrder
            .filter((tier) => (feedings?.[tier] ?? 0) > 0)
            .map((tier) => (
              <li
                key={tier}
                className="horse-page-ledger__row"
                data-testid={`pregnancy-counter-${tier}`}
              >
                {feedings[tier]}× {tierLabels[tier]}
              </li>
            ))}
          {Object.values(feedings ?? {}).every((n) => !n) && (
            <li className="horse-page-quiet">No feedings recorded yet.</li>
          )}
        </ul>
      </div>
    </div>
  );
};

export default PregnancyFeedingPanel;
