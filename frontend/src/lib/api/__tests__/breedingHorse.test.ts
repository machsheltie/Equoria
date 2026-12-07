/**
 * toBreedingHorse — the one checked normalizer from the GET /api/v1/horses
 * list DTO (HorseSummary) to the breeding feature's BreedingHorse
 * (Equoria-q4uem.6).
 *
 * Observable behaviour it must preserve (BreedingPairSelection before this
 * change): a horse whose `sex` is missing or outside the canonical
 * Stallion/Mare/Colt/Filly vocabulary (case-insensitive) never appears
 * in either the sire or the dam selector, and `gender` was never read.
 */

import { describe, it, expect } from 'vitest';
import type { HorseSummary } from '../types';
import { parseHorseSex, toBreedingHorse, toBreedingHorses } from '../breedingHorse';

/** A list-endpoint horse as backend/modules/horses/routes/horseRoutes.mjs emits it. */
function listHorse(overrides: Partial<HorseSummary> = {}): HorseSummary {
  return {
    id: 7,
    name: 'TestFixture-Starlight',
    breed: { id: 3, name: 'Arabian' },
    age: 5,
    ageYears: 6,
    sex: 'Mare',
    dateOfBirth: '2020-01-01T00:00:00.000Z',
    healthStatus: 'Excellent',
    precision: 1,
    strength: 1,
    speed: 1,
    agility: 1,
    endurance: 1,
    intelligence: 1,
    stamina: 1,
    balance: 1,
    boldness: 1,
    flexibility: 1,
    obedience: 1,
    focus: 1,
    disciplineScores: {},
    ...overrides,
  };
}

describe('toBreedingHorse', () => {
  // Old contract: the view also carried `imageUrl` and `level`. Equoria-apik2
  // (HorseListItemDto): GET /horses sends neither, BreedingHorse is now picked from
  // the list DTO, and nothing in the breeding UI read them, so they are not carried.
  // Equoria-49ouo: no horse read sends a `level` (owner ruling q227), so the type no
  // longer has one; a real list field the view does not carry (studFee) stands in.
  it('projects a valid list horse into the breeding view', () => {
    expect(toBreedingHorse(listHorse({ imageUrl: '/img/a.jpg', studFee: 400 }))).toEqual({
      id: 7,
      name: 'TestFixture-Starlight',
      age: 6,
      sex: 'Mare',
      breedName: 'Arabian',
      healthStatus: 'Excellent',
      dateOfBirth: '2020-01-01T00:00:00.000Z',
    });
  });

  // Old contract: `ageYears || age` — `age` stood in when ageYears was absent
  // or 0. Owner ruling 2026-10-23 (Equoria-x49d): the fallback goes; the
  // backend serves ageYears on every list horse, so it is the only age read.
  it('reads ageYears alone: a horse in its first year is 0, never the legacy `age`', () => {
    expect(toBreedingHorse(listHorse({ ageYears: 0, age: 2 }))?.age).toBe(0);
    expect(toBreedingHorse(listHorse({ ageYears: 4, age: 9 }))?.age).toBe(4);
  });

  it('canonicalizes the sex case-insensitively, as the selector group checks did', () => {
    expect(toBreedingHorse(listHorse({ sex: 'stallion' }))?.sex).toBe('Stallion');
    expect(toBreedingHorse(listHorse({ sex: 'FILLY' }))?.sex).toBe('Filly');
  });

  it('rejects a horse with no sex', () => {
    expect(toBreedingHorse(listHorse({ sex: undefined }))).toBeNull();
  });

  it('rejects a horse whose sex is outside the canonical vocabulary', () => {
    expect(toBreedingHorse(listHorse({ sex: 'Male' }))).toBeNull();
    expect(toBreedingHorse(listHorse({ sex: 'Gelding' }))).toBeNull();
    // Owner ruling 2026-08-19 (Equoria-z92x3): no rigs and no geldings. Old contract: 'Rig' was canonical.
    expect(toBreedingHorse(listHorse({ sex: 'Rig' }))).toBeNull();
  });

  it('does not fall back to `gender` — the list endpoint never emits it', () => {
    // `gender` is not a HorseSummary field (Equoria-yzmos), so it rides on the object.
    const withGender = Object.assign(listHorse({ sex: undefined }), { gender: 'Stallion' });
    expect(toBreedingHorse(withGender)).toBeNull();
  });

  it("renders a missing breed as the honest 'not recorded' label", () => {
    // Old contract used breed ''; the list only sends the relation, null without a breedId (Equoria-yzmos).
    expect(toBreedingHorse(listHorse({ breed: null }))?.breedName).toBe('not recorded');
  });

  it("carries the server's breeding state: a mare's cooldown end and in-foal flag (Equoria-q4uem.9)", () => {
    const horse = toBreedingHorse(
      listHorse({ breedingCooldownEndsAt: '2026-10-30T04:00:00.000Z', inFoal: true })
    );
    expect(horse?.breedingCooldownEndsAt).toBe('2026-10-30T04:00:00.000Z');
    expect(horse?.inFoal).toBe(true);
  });

  // Equoria-u0jop / Equoria-26egc: the selector's health gate and label read the
  // server's care-derived displayedHealth, overriding stale raw healthStatus.
  it("carries the server's displayed health and routes healthStatus through it", () => {
    const horse = toBreedingHorse(
      listHorse({ healthStatus: 'Excellent', displayedHealth: 'Fair' })
    );
    expect(horse?.displayedHealth).toBe('Fair');
    expect(horse?.healthStatus).toBe('Fair');
  });

  it('toBreedingHorses drops rejected horses and keeps order', () => {
    const horses = toBreedingHorses([
      listHorse({ id: 1, sex: 'Stallion' }),
      listHorse({ id: 2, sex: undefined }),
      listHorse({ id: 3, sex: 'Mare' }),
    ]);
    expect(horses.map((h) => h.id)).toEqual([1, 3]);
  });
});

describe('parseHorseSex', () => {
  it('returns null for null/undefined/empty', () => {
    expect(parseHorseSex(undefined)).toBeNull();
    expect(parseHorseSex(null)).toBeNull();
    expect(parseHorseSex('')).toBeNull();
  });

  it('maps every canonical value in any casing', () => {
    expect(['stallion', 'MARE', 'Colt', 'filly', 'rig'].map(parseHorseSex)).toEqual([
      'Stallion',
      'Mare',
      'Colt',
      'Filly',
      null,
    ]);
  });
});
