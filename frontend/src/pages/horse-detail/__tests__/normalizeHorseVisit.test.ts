/**
 * normalizeHorseVisit (Equoria-5n9gq) — preserves breedRegistrationStatus
 * alongside Camarillo ancestry and inherited coat color on visitor views.
 */
import { describe, expect, it } from 'vitest';
import type { HorseVisit } from '@/lib/api/studs';
import type { HorseSummary } from '@/lib/api/types';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import { normalizeHorseVisit } from '../normalizeHorseVisit';

function visitFixture(overrides: Partial<HorseVisit> = {}): HorseVisit {
  return {
    id: 42,
    name: 'Sultan Echo',
    breed: 'Camarillo White Horse',
    breedId: 12,
    sex: 'Mare',
    age: 4,
    colorName: 'Bay',
    imageUrl: null,
    stats: {
      precision: 70,
      strength: 70,
      speed: 70,
      agility: 70,
      intelligence: 70,
      stamina: 70,
      balance: 70,
      flexibility: 70,
      obedience: 70,
      focus: 70,
    },
    revealedTraits: { positive: [], negative: [] },
    displayedHealth: 'Good',
    sire: null,
    dam: null,
    owner: { username: 'StableOwner' },
    isOwn: false,
    stud: null,
    forSale: false,
    salePrice: null,
    ...overrides,
  };
}

describe('normalizeHorseVisit', () => {
  it('passes on the word for a white pattern that shows, and only a word (Q-DESK-1088 A)', () => {
    expect(normalizeHorseVisit(visitFixture({ whitePattern: 'Tovero' })).whitePattern).toBe(
      'Tovero'
    );
    expect(normalizeHorseVisit(visitFixture({ whitePattern: null })).whitePattern).toBeNull();
    expect(normalizeHorseVisit(visitFixture()).whitePattern).toBeNull();
  });

  it("keeps the server's hair lines, and reads none as an empty list (Equoria-8xxnf.16.4)", () => {
    const hairLines = [{ label: 'Tail', value: 'Medium length, full' }];
    expect(normalizeHorseVisit(visitFixture({ hairLines })).hairLines).toEqual(hairLines);
    expect(normalizeHorseVisit(visitFixture()).hairLines).toEqual([]);
  });

  it('keeps a marking word on a horse with no face or leg marking (Equoria-bj9pb)', () => {
    const { markings } = normalizeHorseVisit(visitFixture({ modifiers: { isSooty: true } }));

    expect(markings?.modifiers?.isSooty).toBe(true);
    expect(markings?.faceMarking).toBeUndefined();
    expect(markings?.legMarkings).toBeUndefined();
  });

  it('reads an answer without the marking groups as face and legs alone', () => {
    const older = visitFixture({ faceMarking: 'blaze', legMarkings: { frontLeft: 'sock' } });
    const empty = visitFixture({ advancedMarkings: null, modifiers: null });

    expect(normalizeHorseVisit(older).markings).toEqual({
      faceMarking: 'blaze',
      legMarkings: { frontLeft: 'sock' },
    });
    expect(normalizeHorseVisit(empty).markings).toBeNull();
    expect(normalizeHorseVisit(visitFixture()).markings).toBeNull();
  });

  it("gives a visit the same markings as the owner's read of the same coat (Equoria-bj9pb)", () => {
    const coat = {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'sock', hindRight: 'stocking' },
      advancedMarkings: { frostPresent: true, sparseManeTailPresent: true },
      modifiers: { isFlaxen: true, isRabicano: true },
    };
    const own = normalizeHorseDetail({
      id: 42,
      name: 'Sultan Echo',
      phenotype: coat,
    } as unknown as HorseSummary);

    expect(normalizeHorseVisit(visitFixture(coat)).markings).toEqual(own.markings);
  });

  it('preserves breedRegistrationStatus and true inherited coat color', () => {
    const ineligible = normalizeHorseVisit(
      visitFixture({ breedRegistrationStatus: 'ineligible', colorName: 'Seal Brown' })
    );
    expect(ineligible.breed).toBe('Camarillo White Horse');
    expect(ineligible.phenotype?.colorName).toBe('Seal Brown');
    expect(ineligible.breedRegistrationStatus).toBe('ineligible');

    const eligible = normalizeHorseVisit(
      visitFixture({ breedRegistrationStatus: 'eligible', colorName: 'Dominant White' })
    );
    expect(eligible.breedRegistrationStatus).toBe('eligible');

    const unaffected = normalizeHorseVisit(
      visitFixture({ breed: 'Thoroughbred', breedRegistrationStatus: null })
    );
    expect(unaffected.breedRegistrationStatus).toBeNull();
    expect(normalizeHorseVisit(visitFixture()).breedRegistrationStatus).toBeNull();
  });
});
