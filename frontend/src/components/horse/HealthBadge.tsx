/**
 * HealthBadge — feed-system redesign 2026-04-29 (Equoria-6i0m, parent: Equoria-3gqg).
 *
 * Renders a horse's health as one of the five health words (owner ruling
 * 2026-10-23, Equoria-u0jop): Excellent, Very Good, Good, Fair, Bad — or
 * Retired for a retired horse. Any value is worded through lib/healthWords
 * formatHealth, so a stored Poor or Critical shows as Bad.
 *
 * Bad also has a line saying the horse cannot breed, train or show until Fair
 * or better: with the tag (`showBadHealthWarning`), or on its own wherever the
 * page wants it (`BadHealthWarning`). The word carries the meaning; the color
 * only repeats it, and nothing moves.
 *
 * The server sends displayedHealth (backend/utils/horseHealth.mjs: worse of
 * feed and vet health). The tag is the horse page's slate plate.
 */

import React from 'react';
import { formatHealth, type HealthWord } from '@/lib/healthWords';
import '@/styles/horsePage.css';

const classByWord: Record<HealthWord | 'Retired', string> = {
  Excellent: 'horse-page-tag--excellent',
  'Very Good': 'horse-page-tag--very-good',
  Good: 'horse-page-tag--good',
  Fair: 'horse-page-tag--fair',
  Bad: 'horse-page-tag--bad',
  Retired: 'horse-page-tag--retired',
};

function wordFor(band: string): HealthWord | 'Retired' | null {
  return band.trim().toLowerCase() === 'retired' ? 'Retired' : formatHealth(band);
}

/** What Bad health stops the horse doing. Nothing at all for any other health. */
export const BadHealthWarning: React.FC<{ band: string }> = ({ band }) =>
  wordFor(band) === 'Bad' ? (
    <p className="horse-page-quiet horse-page-tone--danger" data-testid="bad-health-warning">
      Cannot breed, train or show until Fair or better. Feed and vet to restore health.
    </p>
  ) : null;

interface HealthBadgeProps {
  /** A health value from the server (displayedHealth), or 'retired'. */
  band: string;
  label?: string;
  showBadHealthWarning?: boolean;
}

export const HealthBadge: React.FC<HealthBadgeProps> = ({
  band,
  label,
  showBadHealthWarning = false,
}) => {
  const word = wordFor(band);
  return (
    <div className="horse-page-tagged">
      <span
        className={word ? `horse-page-tag ${classByWord[word]}` : 'horse-page-tag'}
        data-testid="health-badge"
      >
        {label ?? word ?? '—'}
      </span>
      {showBadHealthWarning && <BadHealthWarning band={band} />}
    </div>
  );
};

export default HealthBadge;
