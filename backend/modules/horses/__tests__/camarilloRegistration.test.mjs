/**
 * Pure unit tests for Camarillo White Horse automatic registration eligibility
 * (Equoria-5n9gq, owner ruling Q-DESK-753).
 */
import { describe, it, expect } from '@jest/globals';
import { camarilloRegistrationStatus, isCamarilloBreedName } from '../index.mjs';

describe('camarilloRegistrationStatus (Equoria-5n9gq, Q-DESK-753)', () => {
  it('recognizes both canonical Camarillo breed names', () => {
    expect(isCamarilloBreedName('Camarillo White Horse')).toBe(true);
    expect(isCamarilloBreedName('Camarillo White')).toBe(true);
    expect(isCamarilloBreedName('  camarillo white horse  ')).toBe(true);
    expect(isCamarilloBreedName('Thoroughbred')).toBe(false);
    expect(isCamarilloBreedName(null)).toBe(false);
    expect(isCamarilloBreedName(undefined)).toBe(false);
  });

  it('marks W4-carrying Camarillo White Horses eligible for automatic registration', () => {
    expect(
      camarilloRegistrationStatus({
        breedName: 'Camarillo White Horse',
        colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'W4/w' },
      }),
    ).toBe('eligible');

    expect(
      camarilloRegistrationStatus({
        breed: { name: 'Camarillo White' },
        colorGenotype: { W_DominantWhite: 'w/W4' },
      }),
    ).toBe('eligible');

    expect(
      camarilloRegistrationStatus({
        breed: 'Camarillo White Horse',
        colorGenotype: { W_DominantWhite: 'W4/W20' },
      }),
    ).toBe('eligible');
  });

  it('marks w/w and other non-W4 Camarillo descendants ineligible for automatic registration', () => {
    expect(
      camarilloRegistrationStatus({
        breedName: 'Camarillo White Horse',
        colorGenotype: { E_Extension: 'e/e', A_Agouti: 'a/a', W_DominantWhite: 'w/w' },
      }),
    ).toBe('ineligible');

    expect(
      camarilloRegistrationStatus({
        breed: { name: 'Camarillo White Horse' },
        colorGenotype: { W_DominantWhite: 'W20/w' },
      }),
    ).toBe('ineligible');

    expect(
      camarilloRegistrationStatus({
        breedName: 'Camarillo White Horse',
        colorGenotype: { E_Extension: 'E/e' },
      }),
    ).toBe('ineligible');
  });

  it('leaves non-Camarillo breeds unaffected (returns null)', () => {
    expect(
      camarilloRegistrationStatus({
        breedName: 'Thoroughbred',
        colorGenotype: { W_DominantWhite: 'w/w' },
      }),
    ).toBeNull();

    expect(
      camarilloRegistrationStatus({
        breedName: 'Thoroughbred',
        colorGenotype: { W_DominantWhite: 'W4/w' },
      }),
    ).toBeNull();

    expect(
      camarilloRegistrationStatus({
        breedName: null,
        colorGenotype: { W_DominantWhite: 'w/w' },
      }),
    ).toBeNull();
  });

  it('returns null when a Camarillo horse lacks a colorGenotype object and never exposes alleles', () => {
    expect(
      camarilloRegistrationStatus({
        breedName: 'Camarillo White Horse',
        colorGenotype: null,
      }),
    ).toBeNull();

    const eligible = camarilloRegistrationStatus({
      breedName: 'Camarillo White Horse',
      colorGenotype: { W_DominantWhite: 'W4/w' },
    });
    const ineligible = camarilloRegistrationStatus({
      breedName: 'Camarillo White Horse',
      colorGenotype: { W_DominantWhite: 'w/w' },
    });
    expect(eligible).toBe('eligible');
    expect(ineligible).toBe('ineligible');
    expect(String(eligible)).not.toMatch(/W4|w\/w|W_DominantWhite/);
    expect(String(ineligible)).not.toMatch(/W4|w\/w|W_DominantWhite/);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
