/**
 * The training mark says what the server's train call would say (Equoria-k219j).
 *
 * Old contract (Equoria-c1pq1): the mark looked at the cooldown and health only,
 * so a foal, a retired horse and a horse with no trainer read "Can Train".
 * New contract: the mark is read from the horse's own row of
 * GET /training/trainable (age 3-20, health, a trainer, the weekly cooldown).
 * A horse too young or retired has no training mark; with no answer there is none.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { HorseCard } from '../HorseCard';
import type { HorseCardData } from '@/lib/api-client';
import type { TrainableHorse } from '@/lib/api/types';

function card(trainable: Partial<TrainableHorse> | undefined, extra: Partial<HorseCardData> = {}) {
  const horse = {
    id: 7,
    name: 'Blaze',
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Thoroughbred' },
    displayedHealth: 'Good',
    ...extra,
  } as HorseCardData;
  const row = trainable ? ({ id: 7, name: 'Blaze', ...trainable } as TrainableHorse) : undefined;
  return render(<HorseCard horse={horse} trainable={row} onClick={() => {}} />);
}

const trainingMark = () => screen.queryByText(/can train|can't train|no trainer|cooldown/i);

describe('HorseCard training mark (Equoria-k219j)', () => {
  it.each([
    ['a foal', { canTrain: false, age: 1, ineligibleReason: 'Horse is under age' }],
    ['a retired horse', { canTrain: false, age: 22, ineligibleReason: 'Horse is too old' }],
    ['a horse with no answer yet', undefined],
  ])('gives %s no training mark', (_who, row) => {
    card(row);
    expect(screen.getByText(/Vetted$/)).toBeInTheDocument();
    expect(trainingMark()).not.toBeInTheDocument();
  });

  // Q-DESK-1112 A holds while the answer is loading or failed too.
  it.each([
    ['a foal', { ageYears: 1, displayedHealth: 'Bad' } as const],
    ['a retired horse', { ageYears: 22, displayedHealth: 'Bad' } as const],
  ])('gives %s in Bad health no training mark before the answer', (_who, horse) => {
    card(undefined, horse);
    expect(screen.getByText(/Vetted$/)).toBeInTheDocument();
    expect(trainingMark()).not.toBeInTheDocument();
  });

  it('says No trainer on a horse with no trainer', () => {
    card({ canTrain: false, age: 6, ineligibleCode: 'trainerRequired' });
    expect(screen.getByText('✗ No trainer')).toBeInTheDocument();
    expect(screen.queryByText(/can train/i)).not.toBeInTheDocument();
  });

  it('says Can Train only when the server does', () => {
    card({ canTrain: true, age: 6 });
    expect(screen.getByText('✓ Can Train')).toBeInTheDocument();
  });

  it("says Can't Train for a refusal there is no shorter word for", () => {
    card({ canTrain: false, age: 6, ineligibleReason: 'A new kind of refusal' });
    expect(screen.getByText("✗ Can't Train")).toBeInTheDocument();
  });

  it('shows the cooldown the server reports', () => {
    const inThreeDays = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
    card({ canTrain: false, age: 6, nextEligibleAt: inThreeDays });
    expect(screen.getByText('⏰ Cooldown')).toBeInTheDocument();
  });
});
