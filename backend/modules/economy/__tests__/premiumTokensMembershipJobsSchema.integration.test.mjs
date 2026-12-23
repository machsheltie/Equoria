/**
 * The Premium Token ledger, Premium membership and the premium job (Equoria-0p4lt, for
 * Equoria-li9s4.1, Equoria-hoawb.1 and Equoria-1q1bz.1): what the database itself refuses. Each
 * refusal is read from the real database and names the constraint that refused.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, foreignKeyRefusing, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltTokens');
afterAll(() => rows.cleanUp(), 60000);

const addEntry = (userId, extra = {}) =>
  prisma.premiumTokenEntry.create({
    data: {
      userId,
      entryNumber: 1,
      type: 'grant',
      source: 'schemaTest',
      change: 5,
      balanceAfter: 5,
      operationKey: `schemaTest/${tag()}`,
      ...extra,
    },
  });
const addMembership = (userId, extra = {}) =>
  prisma.premiumMembership.create({
    data: { userId, level: 1, startsAt: at, endsAt: at, monthsGiven: 1, ...extra },
  });

describe('the Premium Token ledger', () => {
  let player;
  let grant;
  const grantKey = `schemaTest/${tag()}`;

  beforeAll(async () => {
    player = await rows.player();
    grant = await addEntry(player.id, { operationKey: grantKey });
  });

  // Each row is a correct second entry but for the one thing its label says.
  const second = { entryNumber: 2 };
  const spend = { ...second, type: 'spend', change: -3, balanceAfter: 2 };
  const takeBack = { ...second, type: 'takeBack', change: -5, balanceAfter: 0 };

  it.each([
    ['a grant of nothing', { ...second, change: 0 }, 'change'],
    ['a grant that takes', { ...second, change: -1, balanceAfter: 4 }, 'change'],
    ['a spend of nothing', { ...spend, change: 0, balanceAfter: 5 }, 'change'],
    ['a spend that adds', { ...spend, change: 1, balanceAfter: 6 }, 'change'],
    ['a type it does not know', { ...second, type: 'gift', balanceAfter: 10 }, 'change'],
    ['a balance below 0', { ...spend, change: -6, balanceAfter: -1 }, 'balance'],
    ['a balance smaller than what was just granted', { ...second, balanceAfter: 3 }, 'balance'],
    ['a first entry that does not start from nothing', { balanceAfter: 8 }, 'number'],
    ['an entry number of 0', { entryNumber: 0 }, 'number'],
    ['a take-back that names no entry', takeBack, 'takeBack'],
  ])('refuses %s', async (_label, row, check) => {
    expect(await prismaRejectionOf(addEntry(player.id, row))).toBe(`23514 on PremiumTokenEntry_${check}_check`);
  });

  it('refuses a take-back that adds', async () => {
    const row = { ...takeBack, change: 1, balanceAfter: 6, takesBackEntryId: grant.id };
    expect(await prismaRejectionOf(addEntry(player.id, row))).toBe('23514 on PremiumTokenEntry_change_check');
  });

  it('refuses a take-back of an entry that does not exist', async () => {
    const row = { ...takeBack, takesBackEntryId: 2147483647 };
    expect(await foreignKeyRefusing(addEntry(player.id, row))).toBe('PremiumTokenEntry_takesBackEntryId_fkey');
  });

  it('refuses a grant that names an entry to take back', async () => {
    const row = { ...second, balanceAfter: 10, takesBackEntryId: grant.id };
    expect(await prismaRejectionOf(addEntry(player.id, row))).toBe('23514 on PremiumTokenEntry_takeBack_check');
  });

  it("refuses a player's entry number twice", async () => {
    expect(await prismaRejectionOf(addEntry(player.id))).toBe('P2002 on entryNumber+userId');
  });

  it('refuses a second entry for one action, so nothing is paid twice', async () => {
    const row = { ...second, balanceAfter: 10, operationKey: grantKey };
    expect(await prismaRejectionOf(addEntry(player.id, row))).toBe('P2002 on operationKey+userId');
  });

  it('takes a correct spend and one take-back of an entry, and refuses a second take-back', async () => {
    const other = await rows.player();
    // Another player may hold the same number and the same key.
    const first = await addEntry(other.id, { operationKey: grantKey });
    expect(first.details).toEqual({});
    expect(await prismaRejectionOf(addEntry(other.id, spend))).toBe(accepted);
    const back = { ...takeBack, entryNumber: 3, change: -2, takesBackEntryId: first.id };
    expect(await prismaRejectionOf(addEntry(other.id, back))).toBe(accepted);
    expect(await prismaRejectionOf(addEntry(other.id, { ...back, entryNumber: 4, change: 0 }))).toBe(
      'P2002 on takesBackEntryId',
    );
  });
});

describe('Premium membership', () => {
  let player;
  beforeAll(async () => {
    player = await rows.player();
  });

  it.each([
    ['level 0', { level: 0 }, 'level'],
    ['level 4', { level: 4 }, 'level'],
    ['an end before its start', { endsAt: new Date(at.getTime() - 1) }, 'ends'],
    ['no month given', { monthsGiven: 0 }, 'counts'],
    ['token payments below 0', { tokenPaymentsMade: -1 }, 'counts'],
  ])('refuses %s', async (_label, row, check) => {
    expect(await prismaRejectionOf(addMembership(player.id, row))).toBe(`23514 on premium_memberships_${check}_check`);
  });

  it('takes levels 1 to 3, one membership to a player, not ended and with no token payment yet', async () => {
    for (const level of [1, 2, 3]) {
      const { id } = await rows.player();
      expect(await addMembership(id, { level })).toMatchObject({ level, endedAt: null, tokenPaymentsMade: 0 });
      expect(await prismaRejectionOf(addMembership(id))).toBe('P2002 on userId');
    }
  });
});

describe('a deleted player', () => {
  it("takes their tokens, membership and job with them, and no other player's", async () => {
    const [gone, kept] = [await rows.player(), await rows.player()];
    for (const { id } of [gone, kept]) {
      const first = await addEntry(id);
      await addEntry(id, {
        entryNumber: 2,
        type: 'takeBack',
        change: -5,
        balanceAfter: 0,
        takesBackEntryId: first.id,
      });
      await addMembership(id);
      await prisma.playerJob.create({ data: { userId: id, job: 'schemaTestJob', pickedAt: at } });
    }
    expect(
      await prismaRejectionOf(prisma.playerJob.create({ data: { userId: kept.id, job: 'another', pickedAt: at } })),
    ).toBe('P2002 on userId');

    await prisma.user.delete({ where: { id: gone.id } });
    const heldBy = async ({ id: userId }) => ({
      entries: await prisma.premiumTokenEntry.count({ where: { userId } }),
      memberships: await prisma.premiumMembership.count({ where: { userId } }),
      jobs: await prisma.playerJob.count({ where: { userId } }),
    });
    expect(await heldBy(gone)).toEqual({ entries: 0, memberships: 0, jobs: 0 });
    expect(await heldBy(kept)).toEqual({ entries: 2, memberships: 1, jobs: 1 });
  });
});
