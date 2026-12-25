/**
 * The words the Horse Roster writes under a horse (Equoria-1sx3d.3; rebuild plan
 * section 4). Each comes from an answer the server already gives. Anything not
 * known is null, for the caller to draw as a dash; a code is never shown.
 */
import { describe, expect, it } from 'vitest';
import {
  rosterBreedingWords,
  rosterCareWord,
  rosterStateRanks,
  rosterStates,
  rosterTrainingWords,
} from '../rosterStates';
import type { RosterBreedingState } from '../api/horseList';
import { trainingMarks } from '../utils/training-marks';

// Noon Eastern on 22 December 2026.
const now = new Date('2026-12-22T17:00:00.000Z').getTime();
const hour = 3_600_000;
const day = 24 * hour;
const at = (ms: number) => new Date(now + ms).toISOString();

const caredFor = () => {
  const today = new Date().toISOString();
  return {
    ageYears: 7,
    lastFedDate: today,
    lastShod: today,
    lastGroomed: today,
    lastVettedDate: today,
  };
};

describe('rosterCareWord', () => {
  it('says Well or Needs Care by the shared care rule', () => {
    expect(rosterCareWord(caredFor())).toBe('Well');
    expect(rosterCareWord({ ageYears: 7 })).toBe('Needs Care');
    expect(rosterCareWord({ ageYears: 21 })).toBe('Well');
  });

  it('never says Well of a horse in Bad health, whatever its care dates', () => {
    const unwell = { ...caredFor(), displayedHealth: 'Bad' as const };
    expect(rosterCareWord(unwell)).toBe('Needs Care');
    // The order goes by the same answer as the word.
    expect(rosterStateRanks(unwell, undefined, now).care).toBe(
      rosterStateRanks({ ageYears: 7 }, undefined, now).care
    );
    expect(rosterCareWord({ ...caredFor(), displayedHealth: 'Fair' as const })).toBe('Well');
    expect(rosterCareWord({ ageYears: 21, displayedHealth: 'retired' as const })).toBe('Well');
  });
});

describe('rosterTrainingWords', () => {
  const ready = { age: 7, canTrain: true, nextEligibleAt: null, ineligibleReason: null };
  const refused = (age: number, ineligibleReason: string, ineligibleCode?: string) => ({
    age,
    canTrain: false,
    nextEligibleAt: null,
    ineligibleReason,
    ineligibleCode,
  });
  const waiting = (ms: number) => ({ ...ready, canTrain: false, nextEligibleAt: at(ms) });

  it('says Ready when the server says the horse can train', () => {
    expect(rosterTrainingWords(ready, now)).toBe('Ready');
  });

  it.each([
    [7 * day - 1000, '7 days'],
    [2 * day + hour, '3 days'],
    [day + 1000, '2 days'],
    [day, '24h 0m'],
    [18 * hour + 40 * 60_000, '18h 40m'],
    [18 * hour + 39 * 60_000 + 1, '18h 40m'],
    [40 * 60_000, '40m'],
    [1000, '1m'],
  ])('writes a wait of %i ms as %s', (ms, words) => {
    expect(rosterTrainingWords(waiting(ms), now)).toBe(words);
  });

  it('says Ready once the wait has run out', () => {
    expect(rosterTrainingWords(waiting(0), now)).toBe('Ready');
  });

  it.each([
    [refused(2, 'Horse is under age'), 'Too young'],
    [refused(21, 'Horse is too old to train'), 'Retired'],
    [refused(7, 'A horse in Bad health cannot train - visit the Vet'), 'Bad health'],
    [refused(7, 'Juniper is in Bad health and cannot train. Feed and vet.'), 'Bad health'],
    [refused(7, 'Juniper needs a trainer before training.', 'trainerRequired'), 'No trainer'],
  ])('writes the server refusal in our words: %o', (trainable, words) => {
    expect(rosterTrainingWords(trainable, now)).toBe(words);
  });

  it('writes nothing for a refusal it does not know, or with no answer', () => {
    expect(rosterTrainingWords(refused(7, 'someNewRefusal', 'someNewCode'), now)).toBeNull();
    expect(rosterTrainingWords(undefined, now)).toBeNull();
  });
});

describe('rosterBreedingWords', () => {
  it.each([
    ['tooYoung', 'Too young'],
    ['retired', 'Retired'],
    ['badHealth', 'Bad health'],
    ['requestWaiting', 'Request waiting'],
    ['atStud', 'At Stud'],
    ['breedable', 'Breedable'],
  ] as const)('writes %s as %s', (breedingState, words) => {
    expect(rosterBreedingWords({ breedingState }, now)).toBe(words);
  });

  it('counts the days of a mare in foal as her own page does', () => {
    const inFoal = (daysAgo: number) =>
      rosterBreedingWords({ breedingState: 'inFoal', inFoalSinceDate: at(-daysAgo * day) }, now);
    expect(inFoal(2)).toBe('In Foal, 5 days');
    expect(inFoal(6)).toBe('In Foal, 1 day');
    expect(inFoal(7)).toBe('In Foal, foaling imminent');
    expect(rosterBreedingWords({ breedingState: 'inFoal' }, now)).toBe('In Foal');
  });

  it('counts the game days left of a mare resting after a foal', () => {
    // 00:00 Eastern on 25 and on 23 December.
    const resting = (breedingCooldownEndsAt: string) =>
      rosterBreedingWords({ breedingState: 'resting', breedingCooldownEndsAt }, now);
    expect(resting('2026-12-25T05:00:00.000Z')).toBe('Resting, 3 days');
    expect(resting('2026-12-23T05:00:00.000Z')).toBe('Resting, 1 day');
    // The wait ended since the list was read: not known until it is read again.
    expect(resting('2026-12-22T05:00:00.000Z')).toBeNull();
    expect(rosterBreedingWords({ breedingState: 'resting' }, now)).toBeNull();
  });

  it('never shows a code it does not know', () => {
    const unknown = { breedingState: 'someNewState' as unknown as RosterBreedingState };
    expect(rosterBreedingWords(unknown, now)).toBeNull();
    const inherited = { breedingState: 'constructor' as unknown as RosterBreedingState };
    expect(rosterBreedingWords(inherited, now)).toBeNull();
    expect(rosterBreedingWords({ breedingState: null }, now)).toBeNull();
    expect(rosterBreedingWords({}, now)).toBeNull();
  });
});

describe('rosterStates', () => {
  it('gives the three words together, null where an answer is missing', () => {
    const horse = { ...caredFor(), breedingState: 'breedable' as const };
    expect(rosterStates(horse, { age: 7, canTrain: true }, now)).toEqual({
      care: 'Well',
      training: 'Ready',
      breeding: 'Breedable',
    });
    expect(rosterStates({ ageYears: 7 }, undefined, now)).toEqual({
      care: 'Needs Care',
      training: null,
      breeding: null,
    });
  });
});

describe('a horse in Bad health that is also resting from training', () => {
  // The server refuses it for its health and sends no wait (Equoria-c1pq1).
  const horse = {
    ...caredFor(),
    displayedHealth: 'Bad' as const,
    trainingCooldown: at(3 * day),
    breedingState: 'badHealth' as const,
  };
  const refused = {
    age: 7,
    canTrain: false,
    nextEligibleAt: null,
    ineligibleReason: 'Ember is in Bad health and cannot train. Feed and vet.',
  };

  it('still counts as Bad health, never as Well or as only waiting', () => {
    expect(rosterStates(horse, refused, now)).toEqual({
      care: 'Needs Care',
      training: 'Bad health',
      breeding: 'Bad health',
    });
  });

  it('is never marked ready, before the answer or after it', () => {
    for (const answer of [undefined, refused, { ...refused, canTrain: true }]) {
      expect(trainingMarks(horse, answer, now).chip.status).not.toBe('good');
      const rested = { ...horse, trainingCooldown: null };
      expect(trainingMarks(rested, answer, now).chip.status).not.toBe('good');
    }
  });
});

describe('rosterStateRanks', () => {
  const trainable = (changes: object) => ({
    age: 7,
    canTrain: false,
    nextEligibleAt: null,
    ineligibleReason: null,
    ...changes,
  });
  const breeding = (breedingState: RosterBreedingState, changes: object = {}) => ({
    ...caredFor(),
    breedingState,
    ...changes,
  });
  const expectInOrder = (ranks: (number | null)[]) => {
    expect(ranks).not.toContain(null);
    expect([...ranks].sort((a, b) => a! - b!)).toEqual(ranks);
    expect(new Set(ranks).size).toBe(ranks.length);
  };

  it('puts Needs Care before Well', () => {
    expectInOrder(
      [{ ageYears: 7 }, caredFor()].map((horse) => rosterStateRanks(horse, undefined, now).care)
    );
  });

  it('puts Ready first, then the shortest wait, then who cannot train', () => {
    expectInOrder(
      [
        trainable({ canTrain: true }),
        trainable({ nextEligibleAt: at(40 * 60_000) }),
        trainable({ nextEligibleAt: at(18 * hour) }),
        trainable({ nextEligibleAt: at(2 * day) }), // by time, not by the word "2 days"
        trainable({ nextEligibleAt: at(7 * day) }),
        trainable({ ineligibleCode: 'trainerRequired' }),
        trainable({ ineligibleReason: 'Bad health' }),
        trainable({ age: 2 }),
        trainable({ age: 21 }),
      ].map((row) => rosterStateRanks(caredFor(), row, now).training)
    );
  });

  it('puts Breedable first, and fewer days before more', () => {
    expectInOrder(
      [
        breeding('breedable'),
        breeding('atStud'),
        breeding('requestWaiting'),
        breeding('resting', { breedingCooldownEndsAt: at(2 * day) }),
        breeding('resting', { breedingCooldownEndsAt: at(10 * day) }),
        breeding('inFoal', { inFoalSinceDate: at(-6 * day) }),
        breeding('inFoal', { inFoalSinceDate: at(-day) }),
        breeding('badHealth'),
        breeding('tooYoung'),
        breeding('retired'),
      ].map((horse) => rosterStateRanks(horse, undefined, now).breeding)
    );
  });

  it('is not known exactly when the word is not', () => {
    for (const horse of [
      caredFor(),
      breeding('resting'),
      breeding('somethingNew' as RosterBreedingState),
    ]) {
      expect(rosterStates(horse, undefined, now)).toMatchObject({ training: null, breeding: null });
      expect(rosterStateRanks(horse, undefined, now)).toMatchObject({
        training: null,
        breeding: null,
      });
    }
    const odd = trainable({ ineligibleReason: 'Something new' });
    expect(rosterStates(caredFor(), odd, now).training).toBeNull();
    expect(rosterStateRanks(caredFor(), odd, now).training).toBeNull();
  });
});
