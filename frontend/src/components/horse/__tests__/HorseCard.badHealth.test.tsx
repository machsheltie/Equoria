/**
 * The Roster card does not spell out Bad health (Equoria-bp06u).
 *
 * Old contract (Equoria-7ho8q.4, q28): the card said "<name> is in bad health and
 * needs to be vetted (and fed)." and its button was described by that sentence.
 * New contract (Stacey, 2026-12-23): the sentence is off the card, because the
 * Fed, Shod, Groomed, Vetted and training marks at its foot already show it.
 *
 * So the marks must be true (Equoria-c1pq1): the server refuses to train a horse
 * in Bad health, and the training mark is a red Can't Train, not a green Can Train.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { HorseCard } from '../HorseCard';
import type { HorseCardData } from '@/lib/api-client';

// Setup (Equoria-k219j): Can Train is now the server's verdict, so the card is
// given its GET /training/trainable row where the test expects that mark.
function card(extra: Partial<HorseCardData>, trainable?: { canTrain: boolean; age: number }) {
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
  return render(<HorseCard horse={horse} trainable={trainable} onClick={() => {}} />);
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
    for (const label of ['Fed', 'Shod', 'Groomed', 'Vetted', "Can't Train"]) {
      expect(screen.getByRole('button', { name: 'View Blaze' })).toHaveTextContent(label);
    }
  });

  it.each([
    ['with no training cooldown', null],
    ['with a training cooldown that has passed', '2026-01-01T00:00:00.000Z'],
  ])('never says Can Train %s (Equoria-c1pq1)', (_when, trainingCooldown) => {
    card({ trainingCooldown } as Partial<HorseCardData>);
    expect(screen.queryByText(/can train/i)).not.toBeInTheDocument();
    expect(screen.getByText("✗ Can't Train")).toBeInTheDocument();
  });

  it('keeps Can Train on a horse in Fair health', () => {
    card({ displayedHealth: 'Fair', vetHealth: 'Fair' }, { canTrain: true, age: 6 });
    expect(screen.getByText('✓ Can Train')).toBeInTheDocument();
  });

  it('marks Vetted red when an old vet finding is all that is wrong', () => {
    card({ vetHealth: 'Bad', lastVettedDate: new Date().toISOString() });
    expect(screen.getByText('✗ Vetted')).toBeInTheDocument();
  });

  it('keeps Vetted green after a visit when hunger is what is wrong', () => {
    card({ vetHealth: 'Good', feedHealth: 'Bad', lastVettedDate: new Date().toISOString() });
    expect(screen.getByText('✓ Vetted')).toBeInTheDocument();
  });
});
