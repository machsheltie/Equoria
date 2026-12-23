/**
 * The World shop shelves and the crafting material ledger (Equoria-0p4lt, for Equoria-8o83w.1 and
 * Equoria-hmm14.1): what the database itself refuses, read from the real database by the name of
 * the constraint that refused.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, foreignKeyRefusing, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltShelf');
const goodId = `schemaTest${tag()}`;
let player;

beforeAll(async () => {
  player = await rows.player();
  await prisma.shopShelf.create({ data: { goodId } });
});
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.shopShelfPiece.deleteMany({ where: { goodId } }), 'pieces');
cleanup.add(() => prisma.shopShelf.deleteMany({ where: { goodId } }), 'shelf');
cleanup.add(() => rows.cleanUp(), 'rows');
afterAll(() => cleanup.run(), 60000);

const addPiece = (extra = {}) =>
  prisma.shopShelfPiece.create({ data: { goodId, sellerId: player.id, price: 1, ...extra } });
const addMaterial = (extra = {}) =>
  prisma.craftingMaterialEntry.create({
    data: {
      userId: player.id,
      material: 'roseRibbon',
      quantity: 1,
      source: 'themeShow',
      sourceKey: `schemaTest/${tag()}`,
      ...extra,
    },
  });

describe('a World shop shelf', () => {
  it.each([[0], [-1]])('refuses a price of %i', async price => {
    expect(await prismaRejectionOf(addPiece({ price }))).toBe('23514 on shop_shelf_pieces_price_check');
  });

  it('refuses a piece of a good that has no shelf', async () => {
    expect(await foreignKeyRefusing(addPiece({ goodId: `noSuchGood${tag()}` }))).toBe('shop_shelf_pieces_goodId_fkey');
  });

  it('holds several pieces of one seller, each with its own id, and stays while it holds any', async () => {
    const [first, second] = [await addPiece(), await addPiece({ origin: 'crafted' })];
    expect(first.id).not.toBe(second.id);
    expect([first.origin, second.origin]).toEqual([null, 'crafted']);
    expect(await foreignKeyRefusing(prisma.shopShelf.delete({ where: { goodId } }))).toBe(
      'shop_shelf_pieces_goodId_fkey',
    );
  });

  it("deleting a seller removes their pieces and leaves the shelf and other sellers' pieces", async () => {
    const seller = await rows.player();
    const kept = await addPiece();
    await addPiece({ sellerId: seller.id });
    await prisma.user.delete({ where: { id: seller.id } });
    expect(await prisma.shopShelfPiece.count({ where: { sellerId: seller.id } })).toBe(0);
    expect(await prisma.shopShelfPiece.count({ where: { id: kept.id } })).toBe(1);
    expect(await prisma.shopShelf.count({ where: { goodId } })).toBe(1);
  });
});

describe('the crafting material ledger', () => {
  it.each([
    ['a quantity of 0', { quantity: 0 }, 'quantity'],
    ['a material it does not know', { material: 'plainString' }, 'material'],
    ['a source it does not know', { source: 'gift' }, 'source'],
  ])('refuses %s', async (_label, row, check) => {
    expect(await prismaRejectionOf(addMaterial(row))).toBe(`23514 on crafting_material_entries_${check}_check`);
  });

  it('refuses a second entry for one event, so nothing is awarded twice', async () => {
    const { sourceKey } = await addMaterial();
    const other = await rows.player();
    expect(await prismaRejectionOf(addMaterial({ sourceKey, userId: other.id }))).toBe('P2002 on sourceKey');
  });

  it('takes the thirteen materials, earned from each source and used', async () => {
    const materials = [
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
      'laurelGold',
    ];
    for (const material of materials) {
      expect(await prismaRejectionOf(addMaterial({ material }))).toBe(accepted);
    }
    expect(await prismaRejectionOf(addMaterial({ source: 'prestigeRank' }))).toBe(accepted);
    expect(await prismaRejectionOf(addMaterial({ source: 'craft', quantity: -1 }))).toBe(accepted);
  });

  it('keeps an entry whose show and horse are deleted, and removes it with its player', async () => {
    const owner = await rows.player();
    const [horse, show] = [await rows.horse(), await rows.show()];
    const from = { showId: show.id, horseId: horse.id, placement: 1 };
    const { id } = await addMaterial({ userId: owner.id, ...from });
    await prisma.show.delete({ where: { id: show.id } });
    await prisma.horse.delete({ where: { id: horse.id } });
    expect(await prisma.craftingMaterialEntry.findUnique({ where: { id } })).toMatchObject(from);
    await prisma.user.delete({ where: { id: owner.id } });
    expect(await prisma.craftingMaterialEntry.count({ where: { id } })).toBe(0);
  });
});
