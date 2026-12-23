/**
 * A one-time Prestige award says which title or record it is for (Equoria-0p4lt, for
 * Equoria-jyf8c.8): the real database refuses a blank key.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltAward');
let award;

beforeAll(async () => {
  const [horse, show] = [await rows.horse(), await rows.show()];
  const result = await prisma.horsePrestigeEvent.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      discipline: 'Dressage',
      showType: 'ridden',
      eventClass: 'regular',
      eventLevel: 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      placement: 1,
      prestigeValid: true,
      placementBase: 10,
      fieldWeight: 1,
      levelWeight: 1,
      eventClassWeight: 1,
      basePrestige: 10,
      repeatWinBonus: 0,
      streakBefore: 0,
      streakAfter: 1,
      prestigeAwarded: 10,
      rulesVersion: 'test',
      settledAt: at,
    },
    select: { id: true },
  });
  award = awardKey =>
    prisma.horsePrestigeAward.create({
      data: {
        horseId: horse.id,
        prestigeEventId: result.id,
        kind: 'title',
        awardKey,
        showType: 'ridden',
        discipline: 'Dressage',
        prestigeAwarded: 25,
        rulesVersion: 'test',
        awardedAt: at,
      },
    });
});
afterAll(() => rows.cleanUp(), 60000);

describe("a one-time award's key", () => {
  it.each([
    ['an empty', ''],
    ['a blank', ' \t\n'],
  ])('refuses %s key', async (_label, awardKey) => {
    expect(await prismaRejectionOf(award(awardKey))).toBe('23514 on horse_prestige_awards_awardKey_check');
  });

  it('takes a key with text in it', async () => {
    expect(await prismaRejectionOf(award('winterCourt 2027'))).toBe(accepted);
  });
});
