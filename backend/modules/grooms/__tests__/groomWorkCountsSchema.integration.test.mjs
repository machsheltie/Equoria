/** The work counts on a groom's growth profile (Equoria-0p4lt, for Equoria-ywieu.1), in the real database. */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const { name } = schemaRows('TestFixture-0p4ltGroom');
const groomIds = [];
afterAll(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 60000);

const makeGroom = async () => {
  const groom = await prisma.groom.create({ data: { name: name(), personality: 'gentle' }, select: { id: true } });
  groomIds.push(groom.id);
  return groom.id;
};
const untouched = {
  careDays: 0,
  bondingDays: 0,
  youngstockDays: 0,
  horsesPresented: 0,
  lastCareDay: null,
  lastBondingDay: null,
  lastYoungstockDay: null,
};

describe("a groom's work counts", () => {
  it('start at 0, with no last day', async () => {
    const profile = await prisma.groomGrowthProfile.create({ data: { groomId: await makeGroom() } });
    expect(profile).toMatchObject(untouched);
  });

  it.each([['careDays'], ['bondingDays'], ['youngstockDays'], ['horsesPresented']])(
    'refuses %s below 0',
    async count => {
      const groomId = await makeGroom();
      expect(await prismaRejectionOf(prisma.groomGrowthProfile.create({ data: { groomId, [count]: -1 } }))).toBe(
        `23514 on groom_growth_profiles_${count}_check`,
      );
    },
  );

  it('the server before this change still makes a profile', async () => {
    // Exactly the columns the earlier code names.
    const [profile] = await prisma.$queryRaw`
      INSERT INTO "groom_growth_profiles" ("groomId", "items", "showsAtLevel", "updatedAt")
      VALUES (${await makeGroom()}, '[]', 0, NOW()) RETURNING *`;
    expect(profile).toMatchObject(untouched);
  });
});
