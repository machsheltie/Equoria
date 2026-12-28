/**
 * What the database itself holds and refuses about a Breeding Specialist's price and the reports
 * they write (Equoria-omqzc.4; Q-DESK-631, 633, 636, 637), and what the shared client keeps back.
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, foreignKeyRefusing, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-omqzc4');
// A report goes with its mare, and a specialist with their account.
afterAll(() => rows.cleanUp(), 60000);

const snapshot = { version: 1, specialistName: 'Schema Tester' };
const hidden = ['clientId', 'mareId', 'stallionId', 'snapshot', 'requestKey', 'requestFingerprint'];
const named = Object.fromEntries(hidden.map(column => [column, true]));

const addSpecialist = (player, extra) => prisma.breedingSpecialist.create({ data: { userId: player.id, ...extra } });
const writeReport = ({ specialist, client, mare, stallion }, extra) =>
  prisma.specialistReport.create({
    data: {
      specialistId: specialist.id,
      clientId: client.id,
      mareId: mare.id,
      stallionId: stallion.id,
      snapshot,
      requestKey: `schemaTest/${tag()}`,
      requestFingerprint: 'schemaTest',
      ...extra,
    },
  });
const reportNow = ({ id }) =>
  prisma.specialistReport.findUnique({ where: { id }, select: { specialistId: true, ...named } });

/** A specialist, a client, and a mare and a stallion owned by neither of them. */
async function pairToCompare() {
  const [breeder, client, owner] = [await rows.player(), await rows.player(), await rows.player()];
  const mare = await rows.horse({ userId: owner.id });
  const stallion = await rows.horse({ userId: owner.id, sex: 'Stallion' });
  return { breeder, client, mare, stallion, specialist: await addSpecialist(breeder) };
}

describe('a breeding specialist', () => {
  it('starts closed and free, and has nothing beside a price and an open switch', async () => {
    const player = await rows.player();
    const made = await addSpecialist(player);
    expect(made).toEqual({ id: expect.any(Number), userId: player.id, price: 0, isOpen: false });
  });

  it('asks any whole price from free to the largest the game can hold', async () => {
    for (const price of [0, 2147483647]) {
      expect(await addSpecialist(await rows.player(), { price, isOpen: true })).toMatchObject({ price, isOpen: true });
    }
    expect(await prismaRejectionOf(addSpecialist(await rows.player(), { price: -1 }))).toBe(
      '23514 on breeding_specialists_price_check',
    );
  });

  it('must have a price', async () => {
    const insert = (player, price) => prisma.$executeRaw`
      INSERT INTO "breeding_specialists" ("userId", "price") VALUES (${player.id}, ${price}::int)`;
    expect(await prismaRejectionOf(insert(await rows.player(), 0))).toBe(accepted);
    expect(await prismaRejectionOf(insert(await rows.player(), null))).toBe('P2010 23502');
  });

  it('is one to a player, and a real player', async () => {
    const player = await rows.player();
    await addSpecialist(player);
    expect(await prismaRejectionOf(addSpecialist(player))).toBe('P2002 on userId');
    expect(await foreignKeyRefusing(addSpecialist({ id: 'noSuchPlayer' }))).toBe('breeding_specialists_userId_fkey');
  });
});

describe("a specialist's report", () => {
  let pair;
  beforeAll(async () => {
    pair = await pairToCompare();
  }, 60000);

  it('is written once for one press of the button', async () => {
    const press = { requestKey: `schemaTest/${tag()}` };
    expect(await prismaRejectionOf(writeReport(pair, press))).toBe(accepted);
    expect(await prismaRejectionOf(writeReport(pair, press))).toBe('P2002 on clientId+requestKey');
    // Another player's press may carry the same key, and the same client may order the pair again.
    const other = await rows.player();
    expect(await prismaRejectionOf(writeReport({ ...pair, client: other }, press))).toBe(accepted);
    expect(await prismaRejectionOf(writeReport(pair))).toBe(accepted);
  });

  it.each([
    ['an empty', ''],
    ['a blank', ' \t\n'],
  ])('refuses %s request key', async (_label, requestKey) => {
    expect(await prismaRejectionOf(writeReport(pair, { requestKey }))).toBe(
      '23514 on specialist_reports_requestKey_check',
    );
  });

  it.each(['snapshot', 'mareId', 'requestKey', 'requestFingerprint'])(
    'must hold what the client was shown: no row without its %s',
    async column => {
      const insert = change => {
        const row = {
          mareId: pair.mare.id,
          snapshot: '{}',
          requestKey: `schemaTest/${tag()}`,
          requestFingerprint: 'schemaTest',
          ...change,
        };
        return prisma.$executeRaw`
          INSERT INTO "specialist_reports" ("mareId", "snapshot", "requestKey", "requestFingerprint")
          VALUES (${row.mareId}::int, ${row.snapshot}::jsonb, ${row.requestKey}, ${row.requestFingerprint})`;
      };
      expect(await prismaRejectionOf(insert())).toBe(accepted);
      // 23502: a required column is empty. Only that column differs in kind from the row just accepted.
      expect(await prismaRejectionOf(insert({ [column]: null }))).toBe('P2010 23502');
    },
  );

  it('is by a real specialist, for a real client, about real horses', async () => {
    const refusedFor = extra => foreignKeyRefusing(writeReport(pair, extra));
    expect(await refusedFor({ specialistId: -1 })).toBe('specialist_reports_specialistId_fkey');
    expect(await refusedFor({ clientId: 'noSuchPlayer' })).toBe('specialist_reports_clientId_fkey');
    expect(await refusedFor({ mareId: -1 })).toBe('specialist_reports_mareId_fkey');
    expect(await refusedFor({ stallionId: -1 })).toBe('specialist_reports_stallionId_fkey');
  });

  it('has no letter, rating, blurb or fee', async () => {
    const columns = await prisma.$queryRaw`
      SELECT column_name AS "name" FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'specialist_reports'`;
    expect(columns.map(({ name }) => name).sort()).toEqual([...hidden, 'id', 'specialistId', 'createdAt'].sort());
  });
});

describe('what is left when a row goes', () => {
  it('keeps the report, without its specialist, when their account goes', async () => {
    const pair = await pairToCompare();
    const report = await writeReport(pair);
    await prisma.user.delete({ where: { id: pair.breeder.id } });
    expect(await prisma.breedingSpecialist.count({ where: { id: pair.specialist.id } })).toBe(0);
    expect(await reportNow(report)).toMatchObject({ specialistId: null, clientId: pair.client.id, snapshot });
  });

  it('keeps the report, without its client, when their account goes', async () => {
    const pair = await pairToCompare();
    const report = await writeReport(pair);
    await prisma.user.delete({ where: { id: pair.client.id } });
    expect(await reportNow(report)).toMatchObject({ specialistId: pair.specialist.id, clientId: null, snapshot });
  });

  it('keeps a report somebody wrote for themselves when their account goes', async () => {
    const pair = await pairToCompare();
    const report = await writeReport({ ...pair, client: pair.breeder });
    await prisma.user.delete({ where: { id: pair.breeder.id } });
    expect(await reportNow(report)).toMatchObject({
      specialistId: null,
      clientId: null,
      mareId: pair.mare.id,
      stallionId: pair.stallion.id,
      snapshot,
    });
  });

  it('keeps the report, without its stallion, when he goes', async () => {
    const pair = await pairToCompare();
    const report = await writeReport(pair);
    await prisma.horse.delete({ where: { id: pair.stallion.id } });
    expect(await reportNow(report)).toMatchObject({ mareId: pair.mare.id, stallionId: null, snapshot });
  });

  it('takes the report away with its mare, alone or together with the stallion', async () => {
    const pair = await pairToCompare();
    const [alone, together] = [await rows.horse(), pair.mare];
    const reports = [await writeReport({ ...pair, mare: alone }), await writeReport(pair)];
    await prisma.horse.delete({ where: { id: alone.id } });
    expect(await reportNow(reports[0])).toBeNull();
    expect(await reportNow(reports[1])).not.toBeNull();
    await prisma.horse.deleteMany({ where: { id: { in: [together.id, pair.stallion.id] } } });
    expect(await reportNow(reports[1])).toBeNull();
    expect(await prisma.breedingSpecialist.count({ where: { id: pair.specialist.id } })).toBe(1);
  });
});

describe('who ordered a report, about which horses and what it says', () => {
  let pair;
  let made;
  const shown = () => ({ id: made.id, specialistId: pair.specialist.id, createdAt: made.createdAt });

  beforeAll(async () => {
    pair = await pairToCompare();
    made = await writeReport(pair, { requestKey: 'schemaTest/hidden' });
  }, 60000);

  it('is not in a whole row', async () => {
    expect(made).toEqual(shown());
    expect(await prisma.specialistReport.findUnique({ where: { id: made.id } })).toEqual(made);
  });

  it.each([
    ['the mare', 'horse', 'mare', 'specialistReportsAsMare'],
    ['the stallion', 'horse', 'stallion', 'specialistReportsAsStallion'],
    ['the client', 'user', 'client', 'specialistReportsOrdered'],
    ['the specialist', 'breedingSpecialist', 'specialist', 'reports'],
  ])('is not in a read through %s', async (_label, model, part, relation) => {
    const row = await prisma[model].findUnique({ where: { id: pair[part].id }, include: { [relation]: true } });
    expect(row[relation]).toEqual([shown()]);
  });

  it.each([
    ['clientId', () => pair.client.id],
    ['mareId', () => pair.mare.id],
    ['stallionId', () => pair.stallion.id],
    ['snapshot', () => snapshot],
    ['requestKey', () => 'schemaTest/hidden'],
    ['requestFingerprint', () => 'schemaTest'],
  ])('gives %s only when named', async (column, value) => {
    expect(made).not.toHaveProperty(column);
    const read = await prisma.specialistReport.findUnique({ where: { id: made.id }, select: { [column]: true } });
    expect(read).toEqual({ [column]: value() });
  });
});
