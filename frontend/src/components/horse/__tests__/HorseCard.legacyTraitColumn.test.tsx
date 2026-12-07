/**
 * Stable horse card shows no legacy `trait` column (Equoria-icfnx).
 *
 * GET /api/v1/horses used to send the row's old single `trait` column (it no
 * longer does, Equoria-bi5p9; a stale row must still print nothing), which
 * nothing in the game writes any more; older rows carry migration-rewritten
 * stored ids such as 'brave'. Players never see a raw code name (owner ruling
 * 2026-10-23) and a trait is shown only once revealed (owner ruling
 * 2026-10-19), which the Genetics tab already owns. The card prints nothing
 * from that column.
 *
 * Real HorseCard; no mocks.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { HorseCard } from '../HorseCard';
import type { HorseCardData } from '@/lib/api-client';

function horseWithLegacyTrait(): HorseCardData {
  // A stale row: `trait` is no longer part of the horse type (Equoria-bi5p9).
  return {
    id: 7,
    name: 'Moonflower',
    breed: { id: 1, name: 'Thoroughbred' },
    age: 6,
    ageYears: 6,
    sex: 'Mare',
    healthStatus: 'Excellent',
    trait: 'brave',
  } as unknown as HorseCardData;
}

describe('HorseCard legacy trait column (Equoria-icfnx)', () => {
  it('prints no raw trait code name for a horse whose row carries trait: brave', () => {
    render(<HorseCard horse={horseWithLegacyTrait()} onClick={() => {}} />);

    const card = screen.getByTestId('horse-card');
    expect(card).toHaveTextContent('Moonflower');
    expect(card.textContent ?? '').not.toMatch(/brave/i);
  });
});
