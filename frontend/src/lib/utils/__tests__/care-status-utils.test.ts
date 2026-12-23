/**
 * horseNeedsCare, the one rule behind Requires Care (the Rounds slate, the roster
 * filter and the roster's Care word). Equoria-1sx3d.3: a retired horse cannot be
 * fed and is not listed at the vet or farrier, so unless she is in foal she does
 * not need care.
 */
import { describe, expect, it } from 'vitest';
import { horseNeedsCare } from '../care-status-utils';

const neglected = {};
const today = new Date().toISOString();
const cared = {
  lastFedDate: today,
  lastShod: today,
  lastGroomed: today,
  lastVettedDate: today,
};

describe('horseNeedsCare', () => {
  it.each([2, 3, 20])('counts a neglected horse of %i', (ageYears) => {
    expect(horseNeedsCare({ ...neglected, ageYears })).toBe(true);
  });

  it('does not count a retired horse, however long ago it was cared for', () => {
    expect(horseNeedsCare({ ...neglected, ageYears: 21 })).toBe(false);
    expect(horseNeedsCare({ lastFedDate: '2020-01-01', ageYears: 30, inFoalSinceDate: null })).toBe(
      false
    );
  });

  it('still counts a retired mare who is in foal', () => {
    expect(horseNeedsCare({ ...neglected, ageYears: 21, inFoalSinceDate: today })).toBe(true);
    expect(horseNeedsCare({ ...cared, ageYears: 21, inFoalSinceDate: today })).toBe(false);
  });

  it('counts a horse whose age is not known as it did before', () => {
    expect(horseNeedsCare(neglected)).toBe(true);
    expect(horseNeedsCare(cared)).toBe(false);
  });

  it('counts the days from the moment it is given (Equoria-7ho8q.6.12)', () => {
    const lateEvening = Date.parse('2026-12-24T04:59:59Z'); // 11:59 PM Eastern on the 23rd
    const at = (moment: string) => ({
      lastFedDate: moment,
      lastGroomed: moment,
      lastShod: moment,
      lastVettedDate: '2026-12-23T00:00:00Z',
    });
    const horse = at('2026-12-23T15:00:00Z');
    expect(horseNeedsCare(horse, lateEvening)).toBe(false);
    expect(horseNeedsCare(horse, lateEvening + 1000)).toBe(true);
  });
});
