/**
 * normalizeHorseDetail (Equoria-q4uem.12) — the GET /horses/:id payload to the
 * detail page's Horse, with no casts: JSONB columns are read through guards.
 */
import { describe, expect, it } from 'vitest';
import type { HorseSummary } from '@/lib/api/types';
import { normalizeHorseDetail } from '../normalizeHorseDetail';

const stats = {
  precision: 1,
  strength: 2,
  speed: 3,
  agility: 4,
  intelligence: 6,
  stamina: 7,
  balance: 8,
  flexibility: 10,
  obedience: 11,
  focus: 12,
};

function detail(overrides: Partial<HorseSummary> = {}): HorseSummary {
  return {
    id: 7,
    name: 'Moonflower',
    breed: { id: 3, name: 'Arabian' },
    age: 5,
    ageYears: 5,
    sex: 'Mare',
    dateOfBirth: '2021-01-01T00:00:00.000Z',
    healthStatus: 'Good',
    ...stats,
    disciplineScores: {},
    ...overrides,
  };
}

describe('normalizeHorseDetail', () => {
  // Old contract: a plain string breed was kept as is. Equoria-yzmos: the detail
  // read only ever sends the Breed relation object, null for a row without a breedId.
  it('reads the breed name off the relation object; a row without a breed has none', () => {
    expect(normalizeHorseDetail(detail()).breed).toBe('Arabian');
    expect(normalizeHorseDetail(detail({ breed: null })).breed).toBe('');
  });

  it('passes on the word for a white pattern that shows, and only a word (Q-DESK-1088 A)', () => {
    expect(normalizeHorseDetail(detail({ whitePattern: 'Sabino' })).whitePattern).toBe('Sabino');
    expect(normalizeHorseDetail(detail({ whitePattern: null })).whitePattern).toBeNull();
    // The game admin's record holds the raw flags: they never become a word here.
    const flags = { colorName: 'Bay', hasTobiano: true };
    expect(normalizeHorseDetail(detail({ phenotype: flags })).whitePattern).toBeNull();
  });

  // Equoria-u0jop: the detail page dropped displayedHealth, so its health badge
  // never showed. The server's displayed health is what every gate checks.
  it('keeps the server-derived feed, vet and displayed health', () => {
    const horse = normalizeHorseDetail(
      detail({ feedHealth: 'Fair', vetHealth: 'Excellent', displayedHealth: 'Fair' })
    );
    expect([horse.feedHealth, horse.vetHealth, horse.displayedHealth]).toEqual([
      'Fair',
      'Excellent',
      'Fair',
    ]);
  });

  // Old contract: a `gender` on the payload won over `sex`. Equoria-yzmos: the
  // detail read sends `sex` only; the page's `gender` is the row's sex.
  it("gives the page's gender from the row's sex", () => {
    expect(normalizeHorseDetail(detail()).gender).toBe('Mare');
    expect(normalizeHorseDetail(detail({ sex: 'Stallion' })).gender).toBe('Stallion');
  });

  // Old contract: a nested `stats` object won over the flat columns. Equoria-yzmos:
  // the detail read sends the ten stats as flat columns only.
  it("groups the row's flat stat columns into the page's stats", () => {
    const horse = normalizeHorseDetail(detail({ speed: 40 }));
    expect(horse.stats.speed).toBe(40);
    expect(horse.stats.focus).toBe(12);
  });

  it('keeps a legitimate zero count and defaults the missing ones', () => {
    const horse = normalizeHorseDetail(detail({ titlePoints: 0 }));
    expect(horse.titlePoints).toBe(0);
    expect(horse.breedingValueBoost).toBe(0);
    expect(horse.currentTitle).toBeNull();
    expect(horse.pregnancyFeedingsByTier).toEqual({});
    expect(horse.inFoalSinceDate).toBeNull();
    expect(horse.temperament).toBeNull();
  });

  it('plucks markings from the phenotype and keeps only well-typed fields', () => {
    const horse = normalizeHorseDetail(
      detail({
        phenotype: {
          colorName: 'Bay',
          faceMarking: 'star',
          legMarkings: { frontLeft: 'sock', hindRight: 7 },
          modifiers: { isSooty: true, isFlaxen: 'yes' },
        },
      })
    );
    expect(horse.phenotype?.colorName).toBe('Bay');
    expect(horse.markings).toEqual({
      faceMarking: 'star',
      legMarkings: {
        frontLeft: 'sock',
        frontRight: undefined,
        hindLeft: undefined,
        hindRight: undefined,
      },
      advancedMarkings: undefined,
      modifiers: {
        isSooty: true,
        isFlaxen: undefined,
        hasPangare: undefined,
        isRabicano: undefined,
      },
    });
  });

  // Equoria-a5x2w (owner Q-DESK-534 A): W20/W20 body white reaches the page.
  it('keeps the body-white marking with the other advanced markings', () => {
    const horse = normalizeHorseDetail(
      detail({
        phenotype: {
          colorName: 'Standard Bay',
          faceMarking: 'none',
          advancedMarkings: {
            bloodyShoulderPresent: false,
            snowflakePresent: false,
            frostPresent: false,
            bodyWhitePresent: true,
          },
        },
      })
    );
    expect(horse.markings?.advancedMarkings).toEqual({
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: true,
    });
  });

  it('carries the sparse mane and tail flag into the horse markings (Equoria-41k97)', () => {
    const horse = normalizeHorseDetail(
      detail({
        phenotype: {
          colorName: 'Standard Bay',
          faceMarking: 'none',
          advancedMarkings: { sparseManeTailPresent: true },
        },
      })
    );
    expect(horse.markings?.advancedMarkings?.sparseManeTailPresent).toBe(true);
  });

  // Equoria-k02ad: the server sends the appearance fields of a phenotype, not the
  // whole stored record. The page must read the same coat and picture from both.
  it('reads the same coat from the appearance fields as from the whole record', () => {
    const seen = {
      colorName: 'Rose Grey',
      shade: 'dark',
      faceMarking: 'blaze',
      legMarkings: {
        frontLeft: 'sock',
        frontRight: 'none',
        hindLeft: 'stocking',
        hindRight: 'none',
      },
      advancedMarkings: {
        bloodyShoulderPresent: true,
        snowflakePresent: true,
        frostPresent: false,
        bodyWhitePresent: false,
        sparseManeTailPresent: true,
      },
      modifiers: { isSooty: true, isFlaxen: false, hasPangare: true, isRabicano: false },
    };
    const wholeRecord = { ...seen, isGrey: true, isAppaloosa: true, hasTobiano: true };
    const imageUrl = '/images/breeds/fixture/rosegrey1.png';
    const fromSeen = normalizeHorseDetail(detail({ phenotype: seen, imageUrl }));
    const fromWhole = normalizeHorseDetail(detail({ phenotype: wholeRecord, imageUrl }));
    expect(fromSeen.markings).toEqual(fromWhole.markings);
    expect(fromSeen.markings?.advancedMarkings?.snowflakePresent).toBe(true);
    expect(fromSeen.imageUrl).toBe(imageUrl);
    expect(fromWhole.imageUrl).toBe(imageUrl);
    expect(fromSeen.phenotype).toEqual(seen);
    expect([fromWhole.phenotype?.colorName, fromWhole.phenotype?.shade]).toEqual([
      'Rose Grey',
      'dark',
    ]);
  });

  it('returns no markings for a phenotype without marking fields', () => {
    expect(normalizeHorseDetail(detail({ phenotype: { colorName: 'Bay' } })).markings).toBeNull();
  });

  it.each([null, undefined])('treats a %s phenotype as none', (phenotype) => {
    const horse = normalizeHorseDetail(detail({ phenotype }));
    expect(horse.phenotype).toBeNull();
    expect(horse.markings).toBeNull();
  });

  it('treats a phenotype that is not an object as none', () => {
    // JSONB can hold a string or an array; the declared type cannot say so.
    const asString = Object.assign(detail(), { phenotype: 'bay' });
    const asArray = Object.assign(detail(), { phenotype: ['bay'] });
    expect(normalizeHorseDetail(asString).phenotype).toBeNull();
    expect(normalizeHorseDetail(asArray).phenotype).toBeNull();
    expect(normalizeHorseDetail(asArray).markings).toBeNull();
  });

  // Equoria-qi7rm: a bred horse's parents come from the row's sireId / damId.
  it("links a bred horse's sire and dam from the row's parent columns", () => {
    expect(normalizeHorseDetail(detail({ sireId: 11, damId: 12 })).parentIds).toEqual({
      sireId: 11,
      damId: 12,
    });
  });

  it('leaves a store horse with no parents', () => {
    const parents = normalizeHorseDetail(detail({ sireId: null, damId: null })).parentIds;
    expect(parents?.sireId).toBeUndefined();
    expect(parents?.damId).toBeUndefined();
  });

  // Equoria-zd12a: a stallion at stud keeps its standing and fee.
  it("keeps a stallion's stud standing and the fee its owner set", () => {
    const horse = normalizeHorseDetail(detail({ studStatus: 'At Public Stud', studFee: 750 }));
    expect(horse.studStatus).toBe('At Public Stud');
    expect(horse.studFee).toBe(750);
  });

  // Equoria-55soj: the live age, not the stored column.
  it('shows the live age from the birth date, not the stale stored age', () => {
    expect(normalizeHorseDetail(detail({ age: 5, ageYears: 8 })).age).toBe(8);
  });

  // Equoria-26egc: healthStatus follows canonical care-derived displayedHealth.
  it('prefers server displayedHealth over stale raw healthStatus', () => {
    const normalized = normalizeHorseDetail(
      detail({ healthStatus: 'Excellent', displayedHealth: 'Bad' })
    );
    expect(normalized.displayedHealth).toBe('Bad');
    expect(normalized.healthStatus).toBe('Bad');
  });

  it("keeps the server's hair lines, and reads none as an empty list (Equoria-8xxnf.16.4)", () => {
    const hairLines = [{ label: 'Mane', value: 'Long, thick' }];
    expect(normalizeHorseDetail(detail({ hairLines })).hairLines).toEqual(hairLines);
    expect(normalizeHorseDetail(detail()).hairLines).toEqual([]);
  });

  it('does not mutate the cached payload', () => {
    const raw = detail({ phenotype: { colorName: 'Bay', faceMarking: 'star' } });
    const before = JSON.stringify(raw);
    normalizeHorseDetail(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it('preserves breedRegistrationStatus for Camarillo eligibility and defaults missing to null', () => {
    expect(normalizeHorseDetail(detail()).breedRegistrationStatus).toBeNull();
    expect(
      normalizeHorseDetail(detail({ breedRegistrationStatus: 'eligible' })).breedRegistrationStatus
    ).toBe('eligible');
    expect(
      normalizeHorseDetail(detail({ breedRegistrationStatus: 'ineligible' }))
        .breedRegistrationStatus
    ).toBe('ineligible');
    expect(
      normalizeHorseDetail(detail({ breedRegistrationStatus: null })).breedRegistrationStatus
    ).toBeNull();
  });
});
