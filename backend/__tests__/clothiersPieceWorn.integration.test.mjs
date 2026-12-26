/**
 * From the shop to the dressing room (Equoria-e31ko.7; owner ruling Q-DESK-467; avatar
 * design draft D-08, D-09). Real database, real purchase, real wardrobe read, real save.
 *
 * A piece bought at Bridleway Clothiers is in the buyer's own wardrobe read at once: that
 * is the read the shop page repeats after a purchase whose answer was lost, so it must
 * already show the piece. The buyer can wear it; another player naming the same entry
 * cannot. No art exists yet, so the sale switch and the release flags are fixtures; ids,
 * colors, price and the starter look are the real ones.
 *
 * Contract changed by Equoria-dhwh1 (a button charges only the price it shows). Old: a purchase
 * sent no price. New: it sends the price shown, or it is refused. Only that input was added here.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { buyClothiersPiece } from '../modules/economy/clothiers/controllers/clothiersPurchase.mjs';
import { clothiersStorefront } from '../modules/economy/clothiers/services/clothiersStorefront.mjs';
import { avatarCatalog } from '../modules/users/rules/avatarCatalog.mjs';
import { getOwnAvatar, saveAvatar } from '../modules/users/services/avatarSaveService.mjs';
// Fills the shop's grant port, as the running app does.
import '../app.mjs';

const cleanup = createCleanupTracker();
const navy = 'c1b7gv';
const [jacket] = clothiersStorefront.pieces;
const onSale = {
  ...clothiersStorefront,
  pieces: clothiersStorefront.pieces.map(piece => ({ ...piece, onSale: true })),
};

const releaseAll = options => options.map(option => ({ ...option, released: true }));
const openCatalog = {
  ...avatarCatalog,
  ready: true,
  bases: releaseAll(avatarCatalog.bases),
  skinTones: releaseAll(avatarCatalog.skinTones),
  eyeColors: releaseAll(avatarCatalog.eyeColors),
  hairStyles: releaseAll(avatarCatalog.hairStyles),
  hairLengths: releaseAll(avatarCatalog.hairLengths),
  hairColors: releaseAll(avatarCatalog.hairColors),
  garmentColors: releaseAll(avatarCatalog.garmentColors),
  items: releaseAll(avatarCatalog.items),
};

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-pieceworn-${label}-${suffix}@test.com`,
      username: `TestFixture-pieceworn-${label}-${suffix}`,
      password: 'irrelevant-hash',
      firstName: 'Clothiers',
      lastName: label,
      emailVerified: true,
      money: 500,
    },
  });
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { userId: user.id } });
    await prisma.userTransaction.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }, `fixture user ${label}`);
  return user.id;
}

const avatarOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } })).avatar;

let buyer;
let other;

beforeAll(async () => {
  buyer = await makePlayer('buyer');
  other = await makePlayer('other');
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('a piece bought at Bridleway Clothiers, in the dressing room', () => {
  it("is in the buyer's wardrobe read at once, and only the buyer can wear it", async () => {
    const outcome = await buyClothiersPiece(
      { userId: buyer, item: jacket.item, color: navy, price: 500 },
      { storefront: onSale },
    );
    expect(outcome.ok).toBe(true);

    const { entries } = await getOwnAvatar(buyer, openCatalog);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ itemId: jacket.item, color: navy });

    const worn = { item: jacket.item, color: navy, entry: entries[0].id };
    const look = {
      ...avatarCatalog.defaultLook,
      outfit: { ...avatarCatalog.defaultLook.outfit, jacket: worn },
    };

    expect((await saveAvatar(other, look, openCatalog)).ok).toBe(false);
    expect(await avatarOf(other)).toBeNull();

    expect((await saveAvatar(buyer, look, openCatalog)).ok).toBe(true);
    expect((await avatarOf(buyer)).outfit.jacket).toEqual(worn);
  });
});
