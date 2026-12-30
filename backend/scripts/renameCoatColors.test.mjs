/**
 * renameCoatColors.test.mjs (Equoria-7woyj)
 *
 * The one-time rename of stored horse colors to the owner's 2026-10-29 names:
 * each old name maps to the new one, a color family folds its stored shade into
 * the name, a stored name always ends equal to what the name calculation gives
 * the same genes, isGray becomes isGrey, and a second run changes nothing. A leopard
 * pattern name was drawn for its horse (Q-DESK-1252, Equoria-2shnm) and is never changed.
 * Real database; the rename is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { previousCoatColorNames, renamedPhenotype, renameStoredCoatColors } from './rename-coat-colors.mjs';
import {
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../modules/horses/services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../modules/horses/services/genotypeGenerationService.mjs';
import { createFoalFromPregnancy } from '../modules/horses/services/foalingService.mjs';
import {
  createLeopardOwner,
  createLeopardParent,
  readyToFoal,
} from '../modules/horses/__tests__/leopardFamilyFixtures.mjs';
import {
  genesWith,
  oneCopySpellings,
  storedCoat,
  storeHorses,
} from '../modules/horses/__tests__/leopardStoredCoats.mjs';
import { readBreed } from '../modules/horses/__tests__/coatStreamSuite.mjs';
import { createCleanupTracker } from '../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const wildType = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const genes = overrides => ({ ...wildType, ...overrides });
const oldPhenotype = (colorName, shade = 'standard') => ({ colorName, shade, isGray: false, isRoan: false });

// [stored name, stored shade, genes] -> [new name, new shade]
const cases = [
  ['Bay', 'dark', genes({}), 'Mahogany Bay', 'standard'],
  ['Bay', 'standard', genes({}), 'Standard Bay', 'standard'],
  ['Black', 'faded', genes({ A_Agouti: 'a/a' }), 'Fading Black', 'standard'],
  ['Chestnut', 'medium', genes({ E_Extension: 'e/e' }), 'Red Chestnut', 'standard'],
  ['Palomino', 'pale', genes({ E_Extension: 'e/e', Cr_Cream: 'Cr/n' }), 'Light Palomino', 'standard'],
  ['Palomino', 'standard', genes({ E_Extension: 'e/e', Cr_Cream: 'Cr/n' }), 'Classic Palomino', 'standard'],
  ['Buckskin', 'burnished', genes({ Cr_Cream: 'Cr/n' }), 'Classic Buckskin', 'standard'],
  // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change). Old
  // contract: this shade was named Sealskin. New contract: the name is gone, so it reads as standard.
  ['Seal Brown', 'sealskin', genes({ A_Agouti: 'At/a' }), 'Standard Seal Brown', 'standard'],
  ['Smoky Seal Brown', 'sealskin', genes({ A_Agouti: 'At/a', Cr_Cream: 'Cr/n' }), 'Seal Buckskin', 'standard'],
  ['Apricot', 'standard', genes({ E_Extension: 'e/e', Prl_Pearl: 'prl/prl' }), 'Chestnut Pearl', 'standard'],
  ['Pearl Black', 'standard', genes({ A_Agouti: 'a/a', Prl_Pearl: 'prl/prl' }), 'Black Pearl', 'standard'],
  ['Smoky Seal Brown', 'standard', genes({ A_Agouti: 'At/a', Cr_Cream: 'Cr/n' }), 'Seal Buckskin', 'standard'],
  ['Silver Dapple', 'standard', genes({ A_Agouti: 'a/a', Z_Silver: 'Z/n' }), 'Silver Black', 'standard'],
  [
    'Silver Dapple',
    'standard',
    genes({ A_Agouti: 'a/a', Z_Silver: 'Z/n', Cr_Cream: 'Cr/n' }),
    'Silver Smoky Black',
    'standard',
  ],
  ['Amber Dun Champagne', 'tan', genes({ Ch_Champagne: 'Ch/n', D_Dun: 'D/nd2' }), 'Amber Champagne Dun', 'tan'],
  ['Red Roan', 'rose', genes({ E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }), 'Red Roan', 'rose'],
  ['Red Roan', 'rose', genes({ E_Extension: 'e/e', Cr_Cream: 'Cr/n', Rn_Roan: 'Rn/rn' }), 'Palomino Roan', 'standard'],
  ['Blue Roan', 'cool gray', genes({ A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' }), 'Blue Roan', 'cool grey'],
  ['Grulla', 'silver gray', genes({ A_Agouti: 'a/a', D_Dun: 'D/nd2' }), 'Grulla', 'silver grey'],
  ['Dominant White', 'white', genes({ W_DominantWhite: 'W22/w' }), 'Dominant White Sabino', 'standard'],
  // Equoria-a5x2w (owner 2026-12-07): W20 no longer names a horse white, so the
  // plain dominant-white case uses W4 (backfill-w20-coat-colors.mjs fixes W20).
  ['Dominant White', 'white', genes({ W_DominantWhite: 'W4/w' }), 'Dominant White', 'white'],
  [
    'Ivory Champagne',
    'standard',
    genes({ E_Extension: 'e/e', Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' }),
    'Gold Cream Pearl Champagne',
    'standard',
  ],
];

describe('renamedPhenotype (Equoria-7woyj)', () => {
  it.each(cases)('%s/%s becomes the owner name', (name, shade, genotype, newName, newShade) => {
    const next = renamedPhenotype(oldPhenotype(name, shade), genotype);
    expect(next).toEqual({ colorName: newName, shade: newShade, isGrey: false, isRoan: false });
    // A new horse with these genes that rolled the stored shade gets the same name.
    const rolledStoredShade = new Proxy({}, { get: () => ({ [shade]: 1 }) });
    expect(calculatePhenotype(genotype, rolledStoredShade).colorName).toBe(newName);
  });

  it('renames a grey by its genes, spelled grey, with shade standard', () => {
    const genotype = genes({ G_Gray: 'G/g' });
    const fresh = calculatePhenotype(genotype);
    const next = renamedPhenotype({ colorName: 'Steel Gray', shade: 'steel', isGray: true }, genotype);
    expect(next).toEqual({ colorName: fresh.colorName, shade: 'standard', isGrey: true });
    expect(next.colorName).toMatch(/Grey$/);
  });

  it('renames a horse with no genes by name alone', () => {
    expect(renamedPhenotype(oldPhenotype('Bay', 'blood'), {})).toMatchObject({
      colorName: 'Blood Bay',
      shade: 'standard',
    });
    expect(renamedPhenotype(oldPhenotype('Steel Gray', 'steel'), null)).toMatchObject({
      colorName: 'Steel Grey',
      shade: 'standard',
    });
    expect(renamedPhenotype(oldPhenotype('Seal Brown', 'sealskin'), {})).toMatchObject({
      colorName: 'Standard Seal Brown',
      shade: 'standard',
    });
    expect(renamedPhenotype(oldPhenotype('Silver Roan'), {})).toMatchObject({ colorName: 'Silver Blue Roan' });
  });

  it('leaves new names, hand-written names and non-objects alone', () => {
    expect(renamedPhenotype({ colorName: 'Mahogany Bay', shade: 'standard' }, genes({}))).toBeNull();
    expect(renamedPhenotype({ colorName: 'Painted Sky', shade: 'standard' }, genes({}))).toBeNull();
    expect(renamedPhenotype(null, genes({}))).toBeNull();
    expect(renamedPhenotype([], genes({}))).toBeNull();
  });
});

describe('renameStoredCoatColors on stored horses (Equoria-7woyj)', () => {
  const stamp = `7woyj_${Date.now()}`;
  const ids = [];

  async function createHorse(name, colorGenotype, phenotype) {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name,
        sex: 'mare',
        age: 4,
        dateOfBirth: gameCalendarDate(new Date(), -4),
        colorGenotype,
      }),
    });
    await prisma.$executeRaw`UPDATE horses SET phenotype = ${JSON.stringify(phenotype)}::jsonb WHERE id = ${horse.id}`;
    ids.push(horse.id);
    return horse.id;
  }

  beforeAll(async () => {
    await createHorse(`${stamp}_bay`, genes({}), oldPhenotype('Bay', 'dark'));
    await createHorse(`${stamp}_roan`, genes({ Cr_Cream: 'Cr/n', Rn_Roan: 'Rn/rn' }), oldPhenotype('Bay Roan'));
    await createHorse(`${stamp}_new`, genes({}), { colorName: 'Golden Bay', shade: 'standard', isGrey: false });
  });

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: ids } } });
    expect(count).toBe(ids.length);
  });

  it('dry run writes nothing; apply renames, and a second run changes nothing', async () => {
    const dry = await renameStoredCoatColors({ horseIds: ids, log: () => {} });
    expect(dry).toMatchObject({ checked: 3, renamed: 2, unchanged: 1, skippedChanged: 0 });
    const before = await prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    expect(before.map(h => h.phenotype.colorName)).toEqual(['Bay', 'Bay Roan', 'Golden Bay']);

    const applied = await renameStoredCoatColors({ apply: true, horseIds: ids, log: () => {} });
    expect(applied).toMatchObject({ checked: 3, renamed: 2, unchanged: 1, skippedChanged: 0 });
    const after = await prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    expect(after.map(h => [h.phenotype.colorName, h.phenotype.shade])).toEqual([
      ['Mahogany Bay', 'standard'],
      ['Buckskin Roan', 'standard'],
      ['Golden Bay', 'standard'],
    ]);
    expect(after[0].phenotype).toHaveProperty('isGrey', false);
    expect(after[0].phenotype).not.toHaveProperty('isGray');

    const again = await renameStoredCoatColors({ apply: true, horseIds: ids, log: () => {} });
    expect(again).toMatchObject({ checked: 3, renamed: 0, unchanged: 3 });
  });
});

const oldLeopardNames = [
  'Blanket',
  'Leopard',
  'Snowcap',
  'Fewspot Leopard',
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
// Equoria-2kyao, owner ruling Q-DESK-1284 A: the two names that came later. Its build card keeps them off the script's
// list of old names, so the script never touches the name or shade of a horse of theirs.
const newLeopardNames = ['Near Leopard', 'Peacock Leopard'];
const leopardNames = [...oldLeopardNames, ...newLeopardNames];

describe('a stored leopard pattern name (Q-DESK-1252, Equoria-2shnm)', () => {
  const geneSets = [
    { LP_LeopardComplex: 'LP/lp' },
    { LP_LeopardComplex: 'LP/LP' },
    { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' },
    { LP_LeopardComplex: 'LP/LP', PATN1_Pattern1: 'PATN1/PATN1' },
    {},
  ].map(genes);

  it.each(oldLeopardNames)('%s is kept with any genes or none, and so is its shade', colorName => {
    for (const genotype of [...geneSets, {}, null]) {
      const stored = { colorName, shade: 'dark', isGrey: false, isAppaloosa: true };
      expect(renamedPhenotype(stored, genotype)).toBeNull();
      // The spelling of an older horse is still mended.
      const older = { colorName, shade: 'cool gray', isGray: false };
      expect(renamedPhenotype(older, genotype)).toEqual({ colorName, shade: 'cool grey', isGrey: false });
    }
  });

  it.each(newLeopardNames)('%s is no old name: it is kept with any genes or none, and so is its shade', colorName => {
    expect(previousCoatColorNames.has(colorName)).toBe(false);
    for (const genotype of [...geneSets, {}, null]) {
      const stored = { colorName, shade: 'dark', isGrey: false, isAppaloosa: true };
      expect(renamedPhenotype(stored, genotype)).toBeNull();
    }
  });

  it.each(['Appaloosa', 'Knabstrupper', 'Walkaloosa'])('no new %s would be renamed', breed => {
    const { profile } = readBreed(breed);
    const rng = seededRng(20281229);
    const seen = new Set();
    const renamed = [];
    for (let i = 0; i < 3000; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      const next = renamedPhenotype(phenotype, genotype);
      seen.add(phenotype.colorName);
      if (next) {
        renamed.push([phenotype.colorName, next.colorName]);
      }
    }
    expect(renamed).toEqual([]);
    expect(leopardNames.filter(name => !seen.has(name))).toEqual([]);
  });
});

describe('a stored horse that carries the leopard gene (Equoria-yew2m, plan R3)', () => {
  // [stored name, stored shade, other genes and flags] -> [name, shade] after the run: the owner's new word for the
  // same color, never another color worked out from its genes.
  const notLeopardNames = [
    ['Bay', 'dark', {}, {}, 'Mahogany Bay', 'standard'],
    ['Standard Bay', 'standard', {}, {}, 'Standard Bay', 'standard'],
    ['Rose Gray', 'rose', { G_Gray: 'G/g' }, { isGrey: true }, 'Rose Grey', 'standard'],
    ['Steel Grey', 'standard', { G_Gray: 'G/g' }, { isGrey: true }, 'Steel Grey', 'standard'],
    ['Dominant White', 'white', { W_DominantWhite: 'W20/w' }, { isWhite: true }, 'Dominant White', 'white'],
    ['Dominant White', 'white', { W_DominantWhite: 'W22/w' }, { isWhite: true }, 'Dominant White', 'white'],
  ];
  const coats = oneCopySpellings.flatMap(LP_LeopardComplex => [
    ...leopardNames.map(colorName => ({
      phenotype: storedCoat(colorName),
      colorGenotype: genesWith({ LP_LeopardComplex }),
      after: storedCoat(colorName),
    })),
    ...notLeopardNames.map(([oldName, oldShade, others, flags, colorName, shade]) => ({
      phenotype: storedCoat(oldName, { shade: oldShade, ...flags }),
      colorGenotype: genesWith({ LP_LeopardComplex, ...others }),
      after: storedCoat(colorName, { shade, ...flags }),
    })),
  ]);
  let horses;

  beforeAll(async () => {
    horses = await storeHorses(`yew2mRename_${Date.now()}`, coats);
  }, 60000);
  afterAll(async () => {
    expect(await horses?.remove()).toBe(coats.length);
  });

  it('keeps its color, and a second run changes nothing', async () => {
    const before = await horses.read();
    const run = () => renameStoredCoatColors({ apply: true, horseIds: horses.ids, log: () => {} });
    // Bay and Rose Gray, in both spellings, get the new word.
    expect(await run()).toMatchObject({ checked: coats.length, renamed: 4, skippedChanged: 0 });
    const after = await horses.read();
    expect(after.map(({ phenotype }) => phenotype)).toEqual(coats.map(coat => coat.after));
    expect(after.map(({ colorGenotype }) => colorGenotype)).toEqual(before.map(({ colorGenotype }) => colorGenotype));
    expect(await run()).toMatchObject({ checked: coats.length, renamed: 0, unchanged: coats.length });
    expect(await horses.read()).toEqual(after);
  }, 60000);
});

describe('leopard horses from the real foaling and store paths (Equoria-2shnm)', () => {
  const tag = randomBytes(5).toString('hex');
  const prefix = `TestFixture-rename2shnm-${tag}`;
  const origin = 'http://localhost:3000';
  const cleanup = createCleanupTracker();
  const ids = [];
  let owner;
  const storedCoats = () =>
    prisma.horse.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
      select: { id: true, phenotype: true, colorGenotype: true },
    });

  beforeAll(async () => {
    owner = await createLeopardOwner(tag, { money: 1000000 });
    const breedIdOf = async name =>
      (await prisma.breed.findUniqueOrThrow({ where: { name }, select: { id: true } })).id;
    const family = { breedId: await breedIdOf('Appaloosa'), userId: owner.id };
    const sire = await createLeopardParent({
      ...family,
      name: `${prefix}-Sire`,
      sex: 'Stallion',
      colorName: 'Fewspot Leopard',
    });
    for (let i = 0; i < 4; i++) {
      const mare = await createLeopardParent({
        ...family,
        name: `${prefix}-Mare${i}`,
        sex: 'Mare',
        colorName: 'Snowcap',
        extra: readyToFoal(sire.id, `${prefix}-Foal${i}`),
      });
      const { foal } = await createFoalFromPregnancy({ damId: mare.id, options: {} });
      ids.push(foal.id);
    }
    const token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    // Nearly every Walkaloosa is a leopard horse.
    const breedId = await breedIdOf('Walkaloosa');
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post('/api/v1/marketplace/store/buy')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ breedId, sex: 'Mare' });
      expect(res.status).toBe(201);
      ids.push(res.body.data.horse.id);
    }
  }, 90000);

  afterAll(async () => {
    if (owner) {
      const mine = { userId: owner.id };
      cleanup.add(() => prisma.notification.deleteMany({ where: mine }), 'notifications');
      cleanup.add(() => prisma.horse.deleteMany({ where: { ...mine, age: 0 } }), 'foals');
      cleanup.add(() => prisma.horse.deleteMany({ where: mine }), 'horses');
      cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
    }
    await cleanup.run();
  }, 60000);

  it('a run, and a run after it, change none of them', async () => {
    const before = await storedCoats();
    expect(before).toHaveLength(10);
    // The four foals always are leopard horses.
    const spotted = before.filter(({ phenotype }) => leopardNames.includes(phenotype.colorName));
    expect(spotted.length).toBeGreaterThanOrEqual(4);
    for (let run = 0; run < 2; run++) {
      const result = await renameStoredCoatColors({ apply: true, horseIds: ids, log: () => {} });
      expect(result.renames).toEqual({});
      expect(result).toMatchObject({ checked: 10, renamed: 0, unchanged: 10, skippedChanged: 0 });
      expect(await storedCoats()).toEqual(before);
    }
  }, 60000);
});
