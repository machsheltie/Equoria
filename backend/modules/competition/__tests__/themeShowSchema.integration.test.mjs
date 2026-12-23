/**
 * The shows and crafts a month's theme plans (Equoria-0p4lt, for Equoria-4m2ca.3): what the
 * database itself refuses, read from the real database by the name of the constraint that refused.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, foreignKeyRefusing, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltThemeShow');
let theme;
beforeAll(async () => {
  theme = await rows.theme();
});
afterAll(() => rows.cleanUp(), 60000);

/** A planned show in a slot of its own, unless `extra` says otherwise. */
const plan = (extra = {}) =>
  prisma.seasonalThemeShow.create({
    data: {
      themeId: theme.id,
      openingDay: 1,
      showType: 'ridden',
      discipline: `Discipline ${tag()}`,
      levelMin: 1,
      levelMax: 5,
      entryFee: 100,
      ...extra,
    },
  });

describe('a show a theme plans', () => {
  it.each([
    ['an opening on day 2', { openingDay: 2 }, 'openingDay'],
    ['a show type it does not know', { showType: 'jousting' }, 'showType'],
    ['position 0', { position: 0 }, 'position'],
    ['levels the wrong way round', { levelMin: 5, levelMax: 4 }, 'levels'],
    ['a fee of -1', { entryFee: -1 }, 'entryFee'],
    ['a fee of 100,001', { entryFee: 100001 }, 'entryFee'],
    ['a prize given without a piece', { winnerUserId: 'someone', prizeGivenAt: at }, 'prizeGivenAt'],
    ['a prize given without a winner', { prizeItemId: 'someTack', prizeGivenAt: at }, 'prizeGivenAt'],
    ['a token given without a winner', { tokenGivenAt: at }, 'tokenGivenAt'],
  ])('refuses %s', async (_label, row, check) => {
    expect(await prismaRejectionOf(plan(row))).toBe(`23514 on SeasonalThemeShow_${check}_check`);
  });

  it.each([
    ['a show of each type, on either day, at the lowest and the highest fee', null],
    ['a token given to a winner of no piece', { winnerUserId: 'someone', tokenGivenAt: at }],
    [
      'a piece and a token given to a winner no longer in the game',
      {
        prizeItemId: 'someTack',
        winnerUserId: 'noSuchPlayer',
        winnerHorseId: 2147483647,
        winnerHorseName: 'Juniper',
        prizeGivenAt: at,
        tokenGivenAt: at,
      },
    ],
  ])('takes %s', async (_label, row) => {
    const each = [
      { showType: 'ridden', openingDay: 1, entryFee: 0 },
      { showType: 'conformation', openingDay: 15, entryFee: 100000 },
      { showType: 'parade' },
      { showType: 'team', levelMin: 3, levelMax: 3 },
    ];
    for (const one of row ? [row] : each) {
      expect(await prismaRejectionOf(plan(one))).toBe(accepted);
    }
  });

  it('refuses one slot twice; a second position is a slot of its own', async () => {
    const slot = { showType: 'parade', discipline: 'Costume' };
    expect((await plan(slot)).position).toBe(1);
    // Prisma names the columns, not the index, whose name the schema sets.
    expect(await prismaRejectionOf(plan({ ...slot, levelMax: 9 }))).toBe(
      'P2002 on discipline+levelMin+openingDay+position+showType+themeId',
    );
    expect(await prismaRejectionOf(plan({ ...slot, position: 2 }))).toBe(accepted);
    for (const other of [{ openingDay: 15 }, { levelMin: 2 }, { showType: 'team' }]) {
      expect(await prismaRejectionOf(plan({ ...slot, ...other }))).toBe(accepted);
    }
  });

  it('refuses two plans for one opened show', async () => {
    const show = await rows.show();
    await plan({ showId: show.id });
    expect(await prismaRejectionOf(plan({ showId: show.id }))).toBe('P2002 on showId');
  });

  it('refuses a show that does not exist', async () => {
    expect(await foreignKeyRefusing(plan({ showId: 2147483647 }))).toBe('SeasonalThemeShow_showId_fkey');
  });

  it('stays when its show is deleted, with no show', async () => {
    const show = await rows.show();
    const { id } = await plan({ showId: show.id, winnerUserId: 'someone' });
    await prisma.show.delete({ where: { id: show.id } });
    expect(await prisma.seasonalThemeShow.findUnique({ where: { id } })).toMatchObject({
      showId: null,
      winnerUserId: 'someone',
    });
  });
});

describe('a craft a theme plans', () => {
  const craft = (extra = {}) =>
    prisma.seasonalCraft.create({
      data: {
        themeId: theme.id,
        name: 'Garland',
        details: 'A garland for the stable door.',
        startsOn: '2027-05-01',
        endsOn: '2027-05-31',
        ...extra,
      },
    });

  it.each([
    ['a start that is not a day', { startsOn: '2027-5-1' }, 'dates'],
    ['an end that is not a day', { endsOn: '2027-05-31T00:00' }, 'dates'],
    ['an end before its start', { endsOn: '2027-04-30' }, 'order'],
  ])('refuses %s', async (_label, row, check) => {
    expect(await prismaRejectionOf(craft(row))).toBe(`23514 on SeasonalCraft_${check}_check`);
  });

  it('takes a craft of a single day', async () => {
    expect(await prismaRejectionOf(craft({ endsOn: '2027-05-01' }))).toBe(accepted);
  });

  it('a theme with a planned craft cannot be deleted', async () => {
    const { id } = await rows.theme();
    await craft({ themeId: id });
    expect(await foreignKeyRefusing(prisma.seasonalTheme.delete({ where: { id } }))).toBe('SeasonalCraft_themeId_fkey');
  });

  it('a theme with a planned show cannot be deleted', async () => {
    const { id } = await rows.theme();
    await plan({ themeId: id });
    expect(await foreignKeyRefusing(prisma.seasonalTheme.delete({ where: { id } }))).toBe(
      'SeasonalThemeShow_themeId_fkey',
    );
  });
});
