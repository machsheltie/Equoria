/**
 * Owner ruling Q-DESK-1093 A (2026-12-23, Equoria-0jl62): a horse in bad health always
 * needs care, even with every care date up to date. The Requires Care count, the Needs
 * care filter and the Roster's word all follow the one rule.
 */
import { describe, expect, it } from 'vitest';
import { horseNeedsCare } from '../utils/care-status-utils';
import { horseMatchesRosterFilters, noRosterFilters } from '../rosterOrder';
import { rosterCareWord } from '../rosterStates';
import type { HorseCardData } from '../api/horseList.js';

const caredFor = (displayedHealth: 'Bad' | 'Fair' | 'retired', ageYears = 7) => {
  const now = new Date().toISOString();
  return {
    id: 1,
    name: 'Juniper',
    ageYears,
    lastFedDate: now,
    lastShod: now,
    lastGroomed: now,
    lastVettedDate: now,
    displayedHealth,
  } as unknown as HorseCardData & { displayedHealth: typeof displayedHealth };
};

const filtered = (horse: HorseCardData, health: 'needsCare' | 'cared') =>
  horseMatchesRosterFilters(horse, { ...noRosterFilters, health }, undefined, Date.now());

describe('a horse in bad health with its care up to date', () => {
  it('counts as needing care', () => {
    expect(horseNeedsCare(caredFor('Bad'))).toBe(true);
  });

  it('is in the Needs care filter and not among the well', () => {
    expect(filtered(caredFor('Bad'), 'needsCare')).toBe(true);
    expect(filtered(caredFor('Bad'), 'cared')).toBe(false);
  });

  it('reads Needs Care under the horse', () => {
    expect(rosterCareWord(caredFor('Bad'))).toBe('Needs Care');
  });

  it('a horse in Fair health with its care up to date does not need care', () => {
    expect(horseNeedsCare(caredFor('Fair'))).toBe(false);
    expect(filtered(caredFor('Fair'), 'needsCare')).toBe(false);
  });

  it('a retired horse, whose health reads retired, does not need care', () => {
    expect(horseNeedsCare(caredFor('retired', 21))).toBe(false);
  });
});
