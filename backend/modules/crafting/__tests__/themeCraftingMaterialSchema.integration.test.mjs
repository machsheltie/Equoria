/**
 * The crafting material of a month's theme (Equoria-0p4lt, for Equoria-hmm14.1): one of the twelve
 * monthly materials or none. Laurel Gold belongs to no month.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltThemeMaterial');
afterAll(() => rows.cleanUp(), 60000);

const monthly = [
  'starlightSilver',
  'roseRibbon',
  'emeraldBraid',
  'pearlThread',
  'garlandBrocade',
  'goldenBraid',
  'sapphireSilk',
  'copperStuds',
  'tapestryCloth',
  'nightshadeVelvet',
  'amberBeads',
  'snowflakeLace',
];

describe("a theme's crafting material", () => {
  it.each([['laurelGold'], ['plainString'], ['']])('refuses "%s"', async craftingMaterial => {
    expect(await prismaRejectionOf(rows.theme({ craftingMaterial }))).toBe(
      '23514 on SeasonalTheme_craftingMaterial_check',
    );
  });

  it('starts as none, can be each of the twelve monthly materials, and can go back to none', async () => {
    const theme = await rows.theme();
    expect(theme.craftingMaterial).toBeNull();
    for (const craftingMaterial of [...monthly, null]) {
      const saved = await prisma.seasonalTheme.update({ where: { id: theme.id }, data: { craftingMaterial } });
      expect(saved.craftingMaterial).toBe(craftingMaterial);
    }
  });

  it('the server before this change still makes a theme', async () => {
    const { monthKey, id } = await rows.theme();
    await prisma.seasonalTheme.delete({ where: { id } });
    // Exactly the columns the earlier code names.
    const [theme] = await prisma.$queryRaw`
      INSERT INTO "SeasonalTheme" ("monthKey", "name", "status", "paradeDisciplines", "updatedAt")
      VALUES (${monthKey}, ${rows.name()}, 'draft', '{}', NOW()) RETURNING "id", "craftingMaterial"`;
    rows.ids.themes.push(theme.id);
    expect(theme.craftingMaterial).toBeNull();
  });
});
