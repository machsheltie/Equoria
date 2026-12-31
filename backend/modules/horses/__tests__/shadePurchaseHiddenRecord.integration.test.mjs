/**
 * What buying a shade does to the horse's hidden record (Equoria-li9s4.5, Q-DESK-1213): foals
 * take after the bought shade, and a record that cannot be read is never overwritten.
 *
 * Real database and the real purchase service. The random source is handed in where the test is
 * about one that fails, and seeded where foals are counted: an honest draw can fit the bought shade
 * in a way that its foals hardly show.
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, afterAll } from '@jest/globals';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import logger from '../../../utils/logger.mjs';
import { premiumShopOpenSetting } from '../../economy/index.mjs';
import { quarantinedPigmentBlock } from '../services/appearancePigmentRecord.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { familyShadeNames } from '../services/coatColorNaming.mjs';
import { foalCoat } from '../services/foalCoat.mjs';
import { buyShade } from '../services/shadePurchase.mjs';
import { founderPair, profiles } from './birthAppearanceTestUtils.mjs';
import {
  birthRecord,
  breedNamed,
  buy,
  coat,
  pigmentFits,
  shadePrice,
  shadeShop,
  stored,
} from './shadePurchaseTestUtils.mjs';

// The shop ships closed (Equoria-li9s4.13); these are the tests of what it sells once open.
app.set(premiumShopOpenSetting, true);

const shop = shadeShop('TestFixture-li9s45h');
afterAll(() => shop.cleanUp(), 60000);

const columnsOf = ({ colorGenotype, phenotype, appearanceGenome, appearanceTendencies }) => ({
  colorGenotype,
  phenotype,
  appearanceGenome,
  appearanceTendencies,
});

describe('the foals of a horse with a bought shade', () => {
  const breedName = 'Morgan';
  const seeds = Array.from({ length: 60 }, (_, i) => 0x900 + i);

  /** Two newborn founders of one bay shade, so that every bay foal between them can show it. */
  function goldenPair() {
    const golden = familyShadeNames.Bay.light;
    const found = {};
    for (let seed = 1; seed < 6000 && !(found.sire && found.dam); seed += 2) {
      const pair = founderPair(breedName, seed);
      for (const role of ['sire', 'dam']) {
        if (!found[role] && pair[role].phenotype.colorName === golden) {
          found[role] = pair[role];
        }
      }
    }
    if (!found.sire || !found.dam) {
      throw new Error(`No ${golden} ${breedName} pair among the founders tried.`);
    }
    return found;
  }

  it('take after the bought shade, as after any horse with that record', async () => {
    const owner = await shop.player(2 * shadePrice);
    const { id: breedId } = await breedNamed(breedName);
    const born = goldenPair();
    const ids = {};
    for (const role of ['sire', 'dam']) {
      const horse = await shop.rows.horse({
        ...columnsOf(born[role]),
        userId: owner.id,
        breedId,
        sex: born[role].sex,
        imageUrl: coatImageUrl(breedName, born[role].phenotype),
      });
      ids[role] = horse.id;
    }
    const parentRow = async role => {
      const { id, sex, ...row } = await prisma.horse.findUnique({ where: { id: ids[role] } });
      return { id, sex, breedId, ...columnsOf(row) };
    };
    const parents = async () => ({ sire: await parentRow('sire'), dam: await parentRow('dam') });
    const foalOf = seed => ({
      breedId,
      breedName,
      breedGeneticProfile: profiles.get(breedName),
      sex: seed % 2 === 0 ? 'Filly' : 'Colt',
      rng: seededRng(seed),
      hiddenRng: seededRng(seed + 0x10000),
    });
    const foalsInTheGame = async () => {
      const coats = [];
      for (const seed of seeds) {
        coats.push(await foalCoat(prisma, { sireId: ids.sire, damId: ids.dam, ...foalOf(seed) }));
      }
      return coats;
    };
    const relatedness = { sireInbreeding: 0, damInbreeding: 0 };
    const foalsOf = pair => seeds.map(seed => foalBirthAppearance({ ...pair, relatedness, ...foalOf(seed) }));

    const rowsBefore = await parents();
    const before = await foalsInTheGame();
    for (const [role, seed] of [
      ['sire', 0x51],
      ['dam', 0x52],
    ]) {
      const purchase = {
        userId: owner.id,
        horseId: ids[role],
        colorName: 'Mahogany Bay',
        price: shadePrice,
        requestKey: randomUUID(),
      };
      const { horse } = await buyShade(purchase, { rng: seededRng(seed) });
      expect(horse).toMatchObject({ id: ids[role], colorName: 'Mahogany Bay' });
    }
    const rowsAfter = await parents();
    const after = await foalsInTheGame();

    expect([...before, ...after].every(({ source }) => source === 'new')).toBe(true);
    const shades = foals => foals.map(({ phenotype }) => phenotype.colorName);
    const share = (foals, colorName) => shades(foals).filter(name => name === colorName).length;
    expect(share(after, 'Mahogany Bay')).toBeGreaterThan(share(before, 'Mahogany Bay'));
    expect(share(after, 'Golden Bay')).toBeLessThan(share(before, 'Golden Bay'));

    /** The parents as before, with one part of them as the purchase left it. */
    const withPart = change =>
      Object.fromEntries(
        ['sire', 'dam'].map(role => [role, { ...rowsBefore[role], ...change(rowsBefore[role], rowsAfter[role]) }]),
      );
    // The corrected pigment part does it, and it alone; the name they show does nothing.
    const correctedOnly = withPart((was, is) => ({
      appearanceTendencies: { ...was.appearanceTendencies, pigment: is.appearanceTendencies.pigment },
    }));
    expect(foalsOf(correctedOnly)).toEqual(after);
    expect(foalsOf(withPart((_was, is) => ({ phenotype: is.phenotype })))).toEqual(before);
  }, 120000);
});

describe('a hidden record the purchase cannot or need not correct', () => {
  it.each([
    ['is missing', () => null],
    ['has no pigment part', ({ pigment: _pigment, ...rest }) => rest],
    [
      'waits for the parents',
      record => ({
        ...record,
        pigment: quarantinedPigmentBlock('inherited', [
          { code: 'parentPigmentNotCurrent', parent: 'sire', state: 'missing' },
        ]),
      }),
    ],
    [
      'has a pigment part of a newer model',
      record => ({ ...record, pigment: { ...record.pigment, pigmentModelVersion: 99 } }),
    ],
    ['is of a newer model itself', record => ({ ...record, modelVersion: 99 })],
  ])('one that %s stays as stored, the horse’s number is logged and the shade is sold', async (_what, change) => {
    const owner = await shop.player();
    const record = change(birthRecord(await breedNamed('Morgan'), coat('Golden Bay')));
    // A JSON column takes null only as "no value": leave the field out instead.
    const horse = await shop.horse(owner, 'Golden Bay', { appearanceTendencies: record ?? undefined });
    const warned = jest.spyOn(logger, 'warn');

    expect((await buy(owner, horse.id, 'Copper Bay')).status).toBe(200);
    const after = await stored(owner, horse.id);
    expect(after.horse.phenotype.colorName).toBe('Copper Bay');
    expect(after.balance).toBe(10 - shadePrice);
    expect(after.horse.appearanceTendencies).toEqual(record);
    const ownWarnings = warned.mock.calls.filter(([message]) => String(message).includes('[shadePurchase]'));
    expect(ownWarnings).toHaveLength(1);
    expect(ownWarnings[0][0]).toContain(`horse ${horse.id}`);
  });

  it('one that already says the bought shade is not drawn again', async () => {
    const owner = await shop.player();
    const appearanceTendencies = birthRecord(await breedNamed('Morgan'), coat('Copper Bay'));
    const horse = await shop.horse(owner, 'Golden Bay', { appearanceTendencies });
    expect((await buy(owner, horse.id, 'Copper Bay')).status).toBe(200);
    expect((await stored(owner, horse.id)).horse.appearanceTendencies).toEqual(appearanceTendencies);
  });
});

describe('a pigment part that cannot be made to fit', () => {
  it.each([
    [
      'the random source fails',
      () => {
        throw new Error('no random numbers');
      },
    ],
    ['the random source gives no number', () => Number.NaN],
  ])('when %s, the purchase is refused and charges nothing', async (_what, rng) => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay');
    const before = await stored(owner, horse.id);
    const press = options =>
      buyShade(
        { userId: owner.id, horseId: horse.id, colorName: 'Copper Bay', price: shadePrice, requestKey: randomUUID() },
        options,
      );
    await expect(press({ rng })).rejects.toMatchObject({ code: 'shadeNotAvailable', statusCode: 400 });
    expect(await stored(owner, horse.id)).toEqual(before);

    // The same call with the game's own source sells the shade.
    await press();
    expect(pigmentFits((await stored(owner, horse.id)).horse.appearanceTendencies, 'Copper Bay')).toBe(true);
  });
});
