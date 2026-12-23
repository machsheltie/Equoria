/**
 * The farrier never lists a horse of 21 or over, so her card has no Shod mark
 * (Equoria-7ho8q.6.1), even while she is in foal and still needs the other care.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HorseCardData } from '@/lib/api-client';
import { HorseCard } from '../HorseCard';

const card = (ageYears: number) =>
  render(
    <HorseCard
      horse={
        {
          id: 7,
          name: 'Blaze',
          sex: 'Mare',
          ageYears,
          breed: { id: 1, name: 'Thoroughbred' },
          inFoalSinceDate: new Date().toISOString(),
          lastShod: null,
        } as HorseCardData
      }
      onClick={() => {}}
    />
  );

describe('HorseCard shoe mark', () => {
  it('is on the card of a mare of 20', () => {
    card(20);
    expect(screen.getByText('✗ Shod')).toBeInTheDocument();
  });

  it('is not on the card of a mare of 21, whose other marks stay', () => {
    card(21);
    expect(screen.queryByText(/Shod/)).not.toBeInTheDocument();
    expect(screen.getByText('✗ Fed')).toBeInTheDocument();
    expect(screen.getByText('✗ Vetted')).toBeInTheDocument();
  });
});
