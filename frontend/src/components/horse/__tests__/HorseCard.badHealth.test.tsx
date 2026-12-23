/**
 * The Roster card does not spell out Bad health (Equoria-bp06u).
 *
 * Old contract (Equoria-7ho8q.4, q28): the card said "<name> is in bad health and
 * needs to be vetted (and fed)." and its button was described by that sentence.
 * New contract (Stacey, 2026-12-23): the sentence is off the card, because the
 * Fed, Shod, Groomed, Vetted and Can Train marks at its foot already show it.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { HorseCard } from '../HorseCard';
import type { HorseCardData } from '@/lib/api-client';

function card(extra: Partial<HorseCardData>) {
  const horse = {
    id: 7,
    name: 'Blaze',
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Thoroughbred' },
    displayedHealth: 'Bad',
    feedHealth: 'Good',
    ...extra,
  } as HorseCardData;
  return render(<HorseCard horse={horse} onClick={() => {}} />);
}

describe('HorseCard in Bad health (Equoria-bp06u)', () => {
  it.each(['Good', 'Fair', 'Bad'] as const)(
    'neither shows nor announces the sentence when hunger is %s',
    (feedHealth) => {
      card({ feedHealth });
      expect(screen.queryByText(/bad health/i)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'View Blaze' })).not.toHaveAttribute(
        'aria-describedby'
      );
    }
  );

  it('keeps every care mark at the foot of the card', () => {
    card({ feedHealth: 'Bad' });
    for (const label of ['Fed', 'Shod', 'Groomed', 'Vetted', 'Can Train']) {
      expect(screen.getByRole('button', { name: 'View Blaze' })).toHaveTextContent(label);
    }
  });
});
