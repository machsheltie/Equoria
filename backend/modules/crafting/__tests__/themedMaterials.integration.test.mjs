/**
 * The themed crafting materials (Equoria-hmm14.2, Q-DESK-981 A): the list the code reads is the
 * list the database accepts, and every month has the material Stacey ruled for it.
 */

import { describe, it, expect } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { materialByCode, materialOfMonth, themedMaterials } from '../../../constants/themedMaterials.mjs';

/** The quoted values a CHECK constraint names, as the database holds it. */
async function codesAcceptedBy(constraint) {
  const rows = await prisma.$queryRaw`
    SELECT pg_get_constraintdef("oid") AS "definition" FROM pg_constraint WHERE "conname" = ${constraint}`;
  expect(rows).toHaveLength(1);
  return [...rows[0].definition.matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
}

const codesOf = materials => materials.map(m => m.code).sort();

describe('the themed materials', () => {
  it('are the codes the database accepts: thirteen for a player, the twelve monthly ones for a theme', async () => {
    expect(codesOf(themedMaterials)).toEqual(await codesAcceptedBy('crafting_material_entries_material_check'));
    expect(codesOf(themedMaterials.filter(m => m.month !== null))).toEqual(
      await codesAcceptedBy('SeasonalTheme_craftingMaterial_check'),
    );
  });

  it.each([
    ['2071-01', 'Starlight Silver'],
    ['2071-02', 'Rose Ribbon'],
    ['2071-03', 'Emerald Braid'],
    ['2071-04', 'Pearl Thread'],
    ['2071-05', 'Garland Brocade'],
    ['2071-06', 'Golden Braid'],
    ['2071-07', 'Sapphire Silk'],
    ['2071-08', 'Copper Studs'],
    ['2071-09', 'Tapestry Cloth'],
    ['2071-10', 'Nightshade Velvet'],
    ['2071-11', 'Amber Beads'],
    ['2071-12', 'Snowflake Lace'],
  ])('%s gives %s', (monthKey, name) => {
    expect(materialOfMonth(monthKey).name).toBe(name);
  });

  it('refuse a month or a code that has none, instead of guessing one', () => {
    expect(() => materialOfMonth('2071-13')).toThrow(/2071-13/);
    expect(() => materialOfMonth('December')).toThrow(/December/);
    expect(() => materialByCode('leather')).toThrow(/leather/);
    expect(materialByCode('laurelGold')).toMatchObject({ name: 'Laurel Gold', month: null });
  });
});
