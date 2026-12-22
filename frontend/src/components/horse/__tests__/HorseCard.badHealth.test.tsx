/**
 * Roster card Bad health line (Equoria-7ho8q.4; owner ruling q28): her sentence
 * moves to the horse's card, with "and fed" when hunger is Fair or Bad, and the
 * card's button is described by it.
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

describe('HorseCard Bad health line (Equoria-7ho8q.4, q28)', () => {
  it('says the horse needs the vet and describes the card button with it', () => {
    card({});
    expect(screen.getByRole('button', { name: 'View Blaze' })).toHaveAccessibleDescription(
      'Blaze is in bad health and needs to be vetted.'
    );
  });

  it.each(['Fair', 'Bad'] as const)('adds "and fed" when hunger is %s', (feedHealth) => {
    card({ feedHealth });
    expect(
      screen.getByText('Blaze is in bad health and needs to be vetted and fed.')
    ).toBeInTheDocument();
  });

  it('says "This horse" for an unnamed one', () => {
    card({ name: 'unnamed' });
    expect(
      screen.getByText('This horse is in bad health and needs to be vetted.')
    ).toBeInTheDocument();
  });

  it.each(['Fair', 'retired'] as const)('says nothing when health is %s', (displayedHealth) => {
    card({ displayedHealth, feedHealth: 'Bad' });
    expect(screen.queryByText(/bad health/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View Blaze' })).not.toHaveAttribute(
      'aria-describedby'
    );
  });

  it('pairs the red words with a warning mark, not color alone (Equoria-f1gh2)', () => {
    card({});
    const mark = screen.getByText(/bad health/).parentElement?.querySelector('svg');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
  });
});
