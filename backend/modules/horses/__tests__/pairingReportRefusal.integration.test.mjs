/**
 * Which pairs a Breeding Specialist may compare (Equoria-omqzc.9; Q-DESK-634): two different
 * horses, a mare and a stallion, both 3 to 20, of one recorded breed. Nothing else refuses:
 * a report breeds nothing, so a mare in foal, resting or unwell may still be read about.
 * Whose horses they are, and whether he stands at stud, is the order's question.
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { pairingReportRefusal, validateBreedingPair } from '../index.mjs';

const rows = schemaRows('TestFixture-omqzc9r');
const now = new Date();
let stallion;

const horseOf = (ageYears, extra) =>
  rows.horse({ age: ageYears, dateOfBirth: birthDateForAge(ageYears, now), ...extra });

beforeAll(async () => {
  stallion = await horseOf(6, { sex: 'Stallion' });
}, 60_000);
afterAll(() => rows.cleanUp(), 60_000);

describe('a pair that may be compared', () => {
  it.each([3, 20])('is one of %i-year-olds', async ageYears => {
    const mare = await horseOf(ageYears);
    const sire = await horseOf(ageYears, { sex: 'Stallion' });
    expect(pairingReportRefusal(mare, sire, now)).toBeNull();
  });

  it('has turned 3 today, before the nightly pass has stored the new words', async () => {
    const born = { age: 2, dateOfBirth: birthDateForAge(3, now) };
    const filly = await rows.horse({ sex: 'Filly', ...born });
    const colt = await rows.horse({ sex: 'Colt', ...born });
    expect(pairingReportRefusal(filly, colt, now)).toBeNull();
  });

  it.each([
    ['in foal', 'is already in foal', () => ({ inFoalSinceDate: now, pregnancySireId: stallion.id })],
    ['resting after a foal', 'is on breeding cooldown', () => ({ lastBredDate: gameCalendarDate(now, 0) })],
    [
      'in Bad health',
      'is in Bad health',
      () => ({ healthStatus: 'Critical', lastFedDate: null, lastVettedDate: null }),
    ],
  ])('has a mare %s, whom breeding refuses', async (_label, words, extra) => {
    const mare = await horseOf(6, extra());
    const bred = await validateBreedingPair({ sire: stallion, dam: mare, client: prisma });
    expect(bred).toMatchObject({ ok: false, message: expect.stringContaining(words) });
    expect(pairingReportRefusal(mare, stallion, now)).toBeNull();
  });
});

describe('a pair that may not', () => {
  const refused = (kind, message) => ({ ok: false, status: 400, kind, message });

  it('is one horse twice', () => {
    expect(pairingReportRefusal(stallion, stallion, now)).toEqual(
      refused('pair', 'Choose two different horses to compare.'),
    );
  });

  it('is two mares, two stallions, or the two the wrong way round', async () => {
    const mare = await horseOf(6);
    const mare2 = await horseOf(6);
    const other = await horseOf(6, { sex: 'Stallion' });
    expect(pairingReportRefusal(mare, mare2, now)).toMatchObject({ status: 400, kind: 'sire' });
    expect(pairingReportRefusal(other, stallion, now)).toMatchObject({ status: 400, kind: 'mare' });
    expect(pairingReportRefusal(stallion, mare, now)).toMatchObject({ status: 400 });
  });

  it.each([
    [2, 'is too young to breed'],
    [21, 'is retired and can no longer breed'],
  ])('has a horse of %i on either side', async (ageYears, words) => {
    const mare = await horseOf(ageYears);
    const sire = await horseOf(ageYears, { sex: 'Stallion' });
    const goodMare = await horseOf(6);
    expect(pairingReportRefusal(mare, stallion, now)).toEqual(
      refused('mare', expect.stringContaining(`${mare.name} ${words}`)),
    );
    expect(pairingReportRefusal(goodMare, sire, now)).toEqual(
      refused('sire', expect.stringContaining(`${sire.name} ${words}`)),
    );
  });

  it('is of two breeds', async () => {
    const mare = await horseOf(6, { breedId: (await rows.breed()).id });
    expect(pairingReportRefusal(mare, stallion, now)).toEqual(
      refused(
        'pair',
        `${mare.name} and ${stallion.name} are not the same breed. Only a mare and a stallion of the same breed can be compared.`,
      ),
    );
  });

  it('has a horse with no breed on record, on one side or both', async () => {
    const mare = await horseOf(6, { breedId: null });
    const sire = await horseOf(6, { sex: 'Stallion', breedId: null });
    const goodMare = await horseOf(6);
    for (const [dam, his] of [
      [mare, stallion],
      [mare, sire],
    ]) {
      expect(pairingReportRefusal(dam, his, now)).toEqual(
        refused('mare', `${mare.name} has no breed on record, so there is nothing to compare.`),
      );
    }
    expect(pairingReportRefusal(goodMare, sire, now)).toEqual(
      refused('sire', `${sire.name} has no breed on record, so there is nothing to compare.`),
    );
  });
});
