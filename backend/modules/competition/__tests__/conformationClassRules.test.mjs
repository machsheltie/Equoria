/**
 * The age classes of a Conformation Show (Equoria-ywt9y.1; owner rulings Q-DESK-880 and
 * Q-DESK-991): Foals and Yearlings 0 and 1, Youngstock 2, Adults 3 to 14, Veterans 15 and
 * up, by the horse's age on the show's scheduled night, in Eastern game time. Pure rules.
 */

import { describe, it, expect } from '@jest/globals';

import { gameDateKey } from '../../../utils/gameTime.mjs';
import {
  conformationClasses,
  conformationClassOfAge,
  conformationClassOnShowNight,
} from '../rules/conformationClassRules.mjs';

const born = date => new Date(`${date}T00:00:00.000Z`);
const classOf = (horse, closeDate, now) => conformationClassOnShowNight(horse, closeDate, now).name;

describe('the four classes', () => {
  it('are the ones Stacey ruled, youngest first', () => {
    expect(conformationClasses.map(c => [c.key, c.name])).toEqual([
      ['foalsAndYearlings', 'Foals and Yearlings'],
      ['youngstock', 'Youngstock'],
      ['adults', 'Adults'],
      ['veterans', 'Veterans'],
    ]);
  });

  it.each([
    [0, 'Foals and Yearlings'],
    [1, 'Foals and Yearlings'],
    [2, 'Youngstock'],
    [3, 'Adults'],
    [14, 'Adults'],
    [15, 'Veterans'],
    [20, 'Veterans'],
    [21, 'Veterans'],
  ])('age %i shows in %s', (age, name) => {
    expect(conformationClassOfAge(age).name).toBe(name);
  });
});

describe('the class is the age on the show night', () => {
  // The show opens Monday 2026-12-28 at 00:12 Eastern, closes Monday 2027-01-04 at 00:12
  // and is judged at 3:00 that morning.
  const opens = new Date('2026-12-28T05:12:00.000Z');
  const closes = new Date('2027-01-04T05:12:00.000Z');
  const judged = new Date('2027-01-04T08:00:00.000Z');
  const table = [
    // [birth date, age on the day it opens, class]
    ['2026-12-28', 0, 'Foals and Yearlings'],
    ['2026-12-22', 0, 'Foals and Yearlings'],
    ['2026-12-21', 1, 'Youngstock'],
    ['2026-12-15', 1, 'Youngstock'],
    ['2026-12-14', 2, 'Adults'],
    ['2026-09-22', 13, 'Adults'],
    ['2026-09-21', 14, 'Veterans'],
    ['2026-08-11', 19, 'Veterans'],
    ['2026-08-10', 20, 'Veterans'],
  ];

  it.each(table)('born %s: the same class at entry, on the night and two days late', (birthday, age, name) => {
    const dateOfBirth = born(birthday);
    expect(classOf({ age, dateOfBirth }, closes, opens)).toBe(name);
    // By the night the nightly birthday job has moved the stored age on by the week.
    expect(classOf({ age: age + 1, dateOfBirth }, closes, judged)).toBe(name);
    const twoDaysLate = new Date('2027-01-06T08:00:00.000Z');
    const ageByThen = Math.floor((twoDaysLate - 8 * 3600000 - dateOfBirth) / (7 * 86400000));
    expect(classOf({ age: ageByThen, dateOfBirth }, closes, twoDaysLate)).toBe(name);
  });

  it('a birthday counts from midnight Eastern, before the birthday job has stored it', () => {
    // 15 on Jan 4; at 00:05 UTC that day it is still the evening of Jan 3 in the East.
    const horse = { age: 14, dateOfBirth: born('2026-09-21') };
    expect(classOf(horse, closes, new Date('2027-01-04T00:05:00.000Z'))).toBe('Veterans');
    expect(classOf(horse, closes, new Date('2027-01-04T05:01:00.000Z'))).toBe('Veterans');
  });

  it('a show closing after 3:00 am is judged the next night, so that day decides', () => {
    const noon = new Date('2027-01-04T17:00:00.000Z');
    // 13 days old on Jan 4, 14 on Jan 5.
    const horse = { age: 0, dateOfBirth: born('2026-12-22') };
    expect(classOf(horse, closes, opens)).toBe('Foals and Yearlings');
    expect(classOf(horse, noon, opens)).toBe('Youngstock');
  });

  it('counts calendar days across the spring clock change', () => {
    // Closes Monday 2027-03-15 at 00:12 EDT; the clocks went forward on March 14.
    const closeDate = new Date('2027-03-15T04:12:00.000Z');
    const now = new Date('2027-03-08T05:12:00.000Z');
    expect(gameDateKey(closeDate)).toBe('2027-03-15');
    expect(classOf({ age: 0, dateOfBirth: born('2027-03-02') }, closeDate, now)).toBe('Foals and Yearlings');
    expect(classOf({ age: 1, dateOfBirth: born('2027-03-01') }, closeDate, now)).toBe('Youngstock');
  });

  it('a stored age the birth date does not agree with stands, as everywhere in the game', () => {
    expect(classOf({ age: 16, dateOfBirth: born('2026-12-20') }, closes, opens)).toBe('Veterans');
    expect(classOf({ age: 4, dateOfBirth: born('2021-01-01') }, closes, opens)).toBe('Adults');
  });

  it('without a stored age, or without a show, uses what there is', () => {
    const horse = { age: null, dateOfBirth: born('2026-12-21') };
    expect(classOf(horse, closes, opens)).toBe('Youngstock');
    // No show named: today's age (7 days old when the show opens).
    expect(classOf(horse, null, opens)).toBe('Foals and Yearlings');
    expect(classOf({ age: 5 }, closes, opens)).toBe('Adults');
  });
});
