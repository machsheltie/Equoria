/**
 * A saved show ranking is read back only when it is whole (Equoria-wsopa).
 *
 * The scorer (scoreOrdering: applyPercentTerms then rankScoredEntries) always
 * writes one row per horse, placements 1..n with no ties (owner ruling
 * 2026-10-22, Equoria-bvddn.22) and scores that are whole numbers of 0 or more
 * (owner ruling C2). Crash recovery replays a saved ranking verbatim, so a
 * ranking that breaks that contract (a horse twice, a placement twice or
 * missing, a score the scorer cannot produce) must be refused before it is
 * paid. Both readers apply the same rule:
 *   - readStagedOrdering: a show nobody has been paid for yet; its roster must
 *     also match, and a refused ranking is scored afresh by the caller;
 *   - readRecoverableOrdering: a show already partly paid; never re-scored, so
 *     its original ranking is kept even when its roster has since shrunk, and a
 *     refused ranking is a failed settlement try (three quarantine the show).
 * The recovery paths themselves are proven in
 * stagedRankingRecovery.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { readStagedOrdering } from '../services/competitionScoring.mjs';
import { readRecoverableOrdering } from '../shows/showSettlementRecovery.mjs';
import { planQuarantinedSettlement } from '../shows/showQuarantineResolution.mjs';

const nova = 101;
const dart = 102;
const ashen = 103;

const row = (horseId, placement, score) => ({
  horseId,
  userId: `owner${horseId}`,
  horseName: `Horse ${horseId}`,
  score,
  placement,
  riderId: null,
});

/** The three-horse ranking the scorer would write: best first, placements 1..3. */
const validRanking = () => [row(nova, 1, 91), row(dart, 2, 88), row(ashen, 3, 80)];
const roster = [{ horseId: nova }, { horseId: dart }, { horseId: ashen }];

const unpaid = ranking => readStagedOrdering({ id: 1, stagedOrdering: ranking }, roster);
const partlyPaid = ranking => readRecoverableOrdering({ stagedOrdering: ranking });
const readers = [
  ['an unpaid show (readStagedOrdering)', unpaid],
  ['a partly paid show (readRecoverableOrdering)', partlyPaid],
];

/** A whole ranking with one row changed. */
function withRow(index, change) {
  const ranking = validRanking();
  ranking[index] = { ...ranking[index], ...change };
  return ranking;
}

const brokenRankings = [
  ['the same horse twice (Nova 1st and 2nd, Ashen missing)', [row(nova, 1, 91), row(nova, 2, 88), row(dart, 3, 80)]],
  ['the same placement twice', withRow(1, { placement: 1 })],
  ['placements 1, 2, 4 for three horses', withRow(2, { placement: 4 })],
  ['no first place (2, 3, 4)', [row(nova, 2, 91), row(dart, 3, 88), row(ashen, 4, 80)]],
  ['a placement of 0', withRow(2, { placement: 0 })],
  ['a score of -1', withRow(2, { score: -1 })],
  ['a score of 87.5', withRow(1, { score: 87.5 })],
  ["a score of '87' (text)", withRow(1, { score: '87' })],
  ['a score of NaN', withRow(1, { score: Number.NaN })],
  ['a score of Infinity', withRow(0, { score: Number.POSITIVE_INFINITY })],
  ['a missing score', withRow(0, { score: null })],
];

describe.each(readers)('the saved ranking of %s', (_name, read) => {
  it('is returned unchanged when it is whole', () => {
    const ranking = validRanking();
    expect(read(ranking)).toBe(ranking);
    expect(ranking).toEqual(validRanking());
  });

  it('accepts a score of 0', () => {
    const ranking = withRow(2, { score: 0 });
    expect(read(ranking)).toBe(ranking);
  });

  it('accepts tied scores on distinct placements (the luck re-roll split the tie)', () => {
    const ranking = [row(nova, 1, 88), row(dart, 2, 88), row(ashen, 3, 80)];
    expect(read(ranking)).toBe(ranking);
  });

  it.each(brokenRankings)('refuses %s', (_case, ranking) => {
    expect(read(ranking)).toBeNull();
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an object', {}],
    ['text', 'invalid'],
    ['a row that is not an object', [row(nova, 1, 91), 'dart', row(ashen, 3, 80)]],
  ])('returns null for malformed staging: %s', (_case, staging) => {
    expect(read(staging)).toBeNull();
  });
});

describe('only an unpaid show checks its roster', () => {
  it('refuses a horse that is not entered', () => {
    expect(unpaid(withRow(2, { horseId: 999 }))).toBeNull();
  });

  it('refuses a ranking whose roster has changed', () => {
    expect(readStagedOrdering({ id: 1, stagedOrdering: validRanking() }, roster.slice(0, 2))).toBeNull();
  });

  it('a partly paid show keeps its original whole ranking though an entrant has since been erased', () => {
    // readRecoverableOrdering never sees the roster: the caller skips the erased placing.
    const ranking = validRanking();
    expect(partlyPaid(ranking)).toBe(ranking);
  });
});

describe('the quarantine plan reads through the same rule (Run Show refuses an unreadable ranking)', () => {
  const quarantined = (ranking, paidHorseIds) => ({
    id: 1,
    prize: 1000,
    prizeEscrow: 1000,
    feeEscrow: 300,
    executedAt: paidHorseIds.length > 0 ? new Date() : null,
    stagedOrdering: ranking,
    entries: roster,
    competitionResults: paidHorseIds.map(horseId => ({ horseId })),
  });

  it('a partly paid show with a broken ranking has no ordering to settle', () => {
    const plan = planQuarantinedSettlement(quarantined(withRow(2, { placement: 2 }), [nova]));
    expect(plan.kind).toBe('halfSettled');
    expect(plan.ordering).toBeNull();
    expect(plan.pending).toEqual([]);
  });

  it('an unpaid show with a broken ranking has no ordering either, so Run Show scores it afresh', () => {
    const plan = planQuarantinedSettlement(quarantined(withRow(1, { score: 87.5 }), []));
    expect(plan.kind).toBe('unexecuted');
    expect(plan.ordering).toBeNull();
  });

  it('a whole ranking still plans its payouts', () => {
    const plan = planQuarantinedSettlement(quarantined(validRanking(), [nova]));
    expect(plan.ordering).toEqual(validRanking());
    expect(plan.pending.map(p => p.staged.horseId)).toEqual([dart, ashen]);
  });
});
