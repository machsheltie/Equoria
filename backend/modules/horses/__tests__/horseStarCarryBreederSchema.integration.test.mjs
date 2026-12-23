/**
 * A horse's part-point from trainer stars and who bred it (Equoria-0p4lt, for Equoria-p5mcw.1 and
 * Equoria-xx1rz), in the real database. Neither may reach a player through a whole horse row.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { foreignKeyRefusing, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltHorse');
afterAll(() => rows.cleanUp(), 60000);

const hidden = { trainerStarCarry: true, breederId: true };
const stored = id => prisma.horse.findUnique({ where: { id }, select: hidden });
const update = (id, data) => prisma.horse.update({ where: { id }, data });

describe("a horse's part-point from trainer stars", () => {
  it('starts at 0, holds up to 47, and refuses -1 and 48', async () => {
    const { id } = await rows.horse();
    expect(await stored(id)).toEqual({ trainerStarCarry: 0, breederId: null });
    await update(id, { trainerStarCarry: 47 });
    for (const trainerStarCarry of [-1, 48]) {
      expect(await prismaRejectionOf(update(id, { trainerStarCarry }))).toBe('23514 on horses_trainerStarCarry_check');
    }
    expect((await stored(id)).trainerStarCarry).toBe(47);
  });
});

describe("a horse's breeder", () => {
  it('refuses a player who does not exist', async () => {
    const { id } = await rows.horse();
    expect(await foreignKeyRefusing(update(id, { breederId: 'noSuchPlayer' }))).toBe('horses_breederId_fkey');
  });

  it('is emptied, and the horse kept, when that player is deleted', async () => {
    const [breeder, owner] = [await rows.player(), await rows.player()];
    const { id } = await rows.horse({ userId: owner.id, breederId: breeder.id });
    expect((await stored(id)).breederId).toBe(breeder.id);
    await prisma.user.delete({ where: { id: breeder.id } });
    expect(await prisma.horse.findUnique({ where: { id }, select: { userId: true, breederId: true } })).toEqual({
      userId: owner.id,
      breederId: null,
    });
  });
});

describe('what a whole horse row holds', () => {
  it('leaves both out of every read and write that does not name them', async () => {
    const breeder = await rows.player();
    const facts = { trainerStarCarry: 5, breederId: breeder.id };
    const created = await rows.horse({ userId: breeder.id, ...facts });
    const owner = await prisma.user.findUnique({ where: { id: breeder.id }, include: { horses: true } });
    const whole = [
      created,
      await prisma.horse.findUnique({ where: { id: created.id } }),
      await update(created.id, { age: 7 }),
      owner.horses[0],
    ];
    for (const horse of whole) {
      expect(horse.id).toBe(created.id);
      expect(Object.keys(horse)).not.toContain('trainerStarCarry');
      expect(Object.keys(horse)).not.toContain('breederId');
    }
    expect(await stored(created.id)).toEqual(facts);
  });

  it('the server before this change still adds a horse', async () => {
    const { id } = await rows.horse();
    // A row that names every column but the two, as the earlier code's insert does.
    const [{ columns }] = await prisma.$queryRaw`
      SELECT string_agg(quote_ident("column_name"), ', ') AS "columns" FROM information_schema."columns"
      WHERE "table_schema" = 'public' AND "table_name" = 'horses'
        AND "column_name" NOT IN ('id', 'trainerStarCarry', 'breederId')`;
    const [old] = await prisma.$queryRawUnsafe(
      `INSERT INTO "horses" (${columns}) SELECT ${columns} FROM "horses" WHERE "id" = $1
       RETURNING "id", "trainerStarCarry", "breederId"`,
      id,
    );
    rows.ids.horses.push(old.id);
    expect(old).toEqual({ id: old.id, trainerStarCarry: 0, breederId: null });
  });
});
