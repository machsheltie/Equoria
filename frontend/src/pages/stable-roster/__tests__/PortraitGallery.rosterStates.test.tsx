/**
 * The roster's words in the real bay (Equoria-1sx3d.3): what rosterStates gives
 * is what a bay takes, and an answer that is not known reaches it as null, so
 * the bay draws its dash and says "not known yet".
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { HorseListItemDto } from '@/lib/api-client';
import { rosterStates } from '@/lib/rosterStates';
import { PortraitGallery } from '../PortraitGallery';

const horse: HorseListItemDto = {
  id: 7,
  name: 'Emberdawn',
  breed: { id: 3, name: 'American Saddlebred' },
  age: 7,
  ageYears: 7,
  sex: 'Mare',
  dateOfBirth: '2026-11-03T05:00:00.000Z',
  healthStatus: 'Excellent',
  precision: 0,
  strength: 0,
  speed: 0,
  agility: 0,
  intelligence: 0,
  stamina: 0,
  balance: 0,
  flexibility: 0,
  obedience: 0,
  focus: 0,
  breedingState: 'breedable',
};

describe('a bay given the roster states', () => {
  it('writes the words, and a dash for the answer not yet read', () => {
    render(
      <MemoryRouter>
        <PortraitGallery horses={[horse]} statesOf={(row) => rosterStates(row, undefined)} />
      </MemoryRouter>
    );

    const bay = screen.getByTestId('horse-card');
    expect(bay).toHaveTextContent('Care: Needs Care');
    expect(bay).toHaveTextContent('Breeding: Breedable');
    expect(bay).toHaveTextContent('Training: —not known yet');
    expect(bay).not.toHaveTextContent('breedable');
  });
});
