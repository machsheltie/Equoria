/**
 * The ages the page puts into words are the ages the server enforces (Equoria-sriba):
 * a refusal such as "Horses are ridden from age 3" must not outlive a changed rule.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  isTooOldToTrain,
  isTooYoungToTrain,
  minActiveAgeYears,
  retirementAgeYears,
} from '../horseAgePolicy';

const serverRules = readFileSync(
  path.resolve(__dirname, '../../../../backend/constants/horseAgePolicy.mjs'),
  'utf8'
);
const serverValue = (name: string) =>
  Number(new RegExp(`export const ${name} = (\\d+);`).exec(serverRules)?.[1]);

describe('horse age rules, page and server', () => {
  it('start riding and training at the same age', () => {
    expect(minActiveAgeYears).toBe(serverValue('minActiveAgeYears'));
  });

  it('retire at the same age', () => {
    expect(retirementAgeYears).toBe(serverValue('retirementAgeYears'));
  });

  it('marks ages under 3 as too young to train and keeps unknown ages open', () => {
    expect(isTooYoungToTrain(0)).toBe(true);
    expect(isTooYoungToTrain(1)).toBe(true);
    expect(isTooYoungToTrain(2)).toBe(true);
    expect(isTooYoungToTrain(3)).toBe(false);
    expect(isTooYoungToTrain(20)).toBe(false);
    expect(isTooYoungToTrain(21)).toBe(false);
    expect(isTooYoungToTrain(null)).toBe(false);
    expect(isTooYoungToTrain(undefined)).toBe(false);
    expect(isTooYoungToTrain(Number.NaN)).toBe(false);
    expect(isTooOldToTrain(21)).toBe(true);
    expect(isTooOldToTrain(20)).toBe(false);
  });
});
