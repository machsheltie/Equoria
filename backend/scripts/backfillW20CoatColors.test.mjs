/**
 * backfill-w20-coat-colors.mjs (Equoria-a5x2w): stored W20 horses lose the
 * white name W20 gave them (owner ruling 2026-12-07, Q-DESK-534). Real horses
 * in equoria_test, through the script's own query and guarded UPDATE.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillW20CoatColors, w20FixedPhenotype } from './backfill-w20-coat-colors.mjs';
import { calculatePhenotype } from '../modules/horses/services/phenotypeCalculationService.mjs';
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

/** A phenotype as the engine stored it before Equoria-a5x2w. */
const storedWhite = (colorName, faceMarking = 'star') => ({
  colorName,
  shade: 'standard',
  isGrey: false,
  isRoan: false,
  isAppaloosa: false,
  isWhite: true,
  hasTobiano: false,
  hasFrameOvero: false,
  hasSabino: false,
  hasSplash: false,
  isBrindle: false,
  isFemaleOnly: false,
  faceMarking,
  legMarkings: { frontLeft: 'coronet', frontRight: 'none', hindLeft: 'sock', hindRight: 'none' },
  advancedMarkings: { bloodyShoulderPresent: false, snowflakePresent: false, frostPresent: false },
  modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
});

describe('w20FixedPhenotype (Equoria-a5x2w)', () => {
  it('W20/w named Dominant White gets its own color and one step of white', () => {
    const next = w20FixedPhenotype(storedWhite('Dominant White'), genes({ W_DominantWhite: 'W20/w' }), null, () => 0);
    expect(next).toMatchObject({
      colorName: calculatePhenotype(genes({})).colorName,
      isWhite: false,
      hasWhiteEnhancer: true,
      faceMarking: 'strip',
      legMarkings: { frontLeft: 'pastern', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
      advancedMarkings: { bodyWhitePresent: false },
    });
  });

  it('W20/W20 named Compound Dominant White gets its own color, two steps and body white', () => {
    const next = w20FixedPhenotype(
      storedWhite('Compound Dominant White'),
      genes({ E_Extension: 'e/e', W_DominantWhite: 'W20/W20' }),
      null,
      () => 0,
    );
    expect(next).toMatchObject({
      colorName: 'Standard Chestnut',
      isWhite: false,
      hasWhiteEnhancer: true,
      faceMarking: 'blaze',
      advancedMarkings: { bodyWhitePresent: true },
    });
  });

  it('W20 with W22 stored as Compound Dominant White is named by W22', () => {
    const next = w20FixedPhenotype(
      storedWhite('Compound Dominant White'),
      genes({ W_DominantWhite: 'W22/W20' }),
      null,
      () => 0,
    );
    expect(next).toMatchObject({ colorName: 'Dominant White Sabino', isWhite: true, hasWhiteEnhancer: true });
  });

  it('leaves horses without W20, already fixed horses and non-objects alone', () => {
    expect(
      w20FixedPhenotype(storedWhite('Dominant White'), genes({ W_DominantWhite: 'W4/w' }), null, () => 0),
    ).toBeNull();
    expect(
      w20FixedPhenotype(
        { colorName: 'Standard Bay', hasWhiteEnhancer: true },
        genes({ W_DominantWhite: 'W20/w' }),
        null,
        () => 0,
      ),
    ).toBeNull();
    expect(w20FixedPhenotype(null, genes({ W_DominantWhite: 'W20/w' }), null, () => 0)).toBeNull();
    expect(w20FixedPhenotype(storedWhite('Dominant White'), null, null, () => 0)).toBeNull();
  });
});

describe('backfillW20CoatColors on stored horses (Equoria-a5x2w)', () => {
  const stamp = `a5x2w_${Date.now()}`;
  const ids = [];
  let saddlebredId;

  async function createHorse(name, colorGenotype, phenotype, extra = {}) {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name,
        sex: 'mare',
        age: 4,
        dateOfBirth: gameCalendarDate(new Date(), -4),
        colorGenotype,
        phenotype,
        ...extra,
      }),
    });
    ids.push(horse.id);
    return horse.id;
  }

  beforeAll(async () => {
    const saddlebred = await prisma.breed.findFirst({ where: { name: 'American Saddlebred' } });
    saddlebredId = saddlebred.id;
    await createHorse(`${stamp}_one`, genes({ W_DominantWhite: 'W20/w' }), storedWhite('Dominant White'), {
      breedId: saddlebredId,
      imageUrl: '/images/breeds/american_saddlebred/dominantwhite1.webp',
    });
    await createHorse(`${stamp}_w22`, genes({ W_DominantWhite: 'W22/W20' }), storedWhite('Compound Dominant White'), {
      breedId: saddlebredId,
      imageUrl: '/images/breeds/american_saddlebred/compounddominantwhite1.webp',
    });
    await createHorse(`${stamp}_plain`, genes({ W_DominantWhite: 'W4/w' }), storedWhite('Dominant White'));
  });

  afterAll(async () => {
    const { count } = await prisma.horse.deleteMany({ where: { id: { in: ids } } });
    expect(count).toBe(ids.length);
  });

  it('dry run writes nothing; apply fixes names, markings and portraits; a second run changes nothing', async () => {
    const dry = await backfillW20CoatColors({ horseIds: ids, rng: () => 0, log: () => {} });
    expect(dry).toMatchObject({ checked: 2, fixed: 2, portraits: 2, unchanged: 0, skippedChanged: 0 });
    const before = await prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    expect(before.map(h => h.phenotype.colorName)).toEqual([
      'Dominant White',
      'Compound Dominant White',
      'Dominant White',
    ]);

    const applied = await backfillW20CoatColors({ apply: true, horseIds: ids, rng: () => 0, log: () => {} });
    expect(applied).toMatchObject({ checked: 2, fixed: 2, portraits: 2, unchanged: 0, skippedChanged: 0 });
    const after = await prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    const [one, w22, plain] = after;
    expect(one.phenotype).toMatchObject({ isWhite: false, hasWhiteEnhancer: true, faceMarking: 'strip' });
    expect(one.phenotype.colorName).not.toMatch(/white/i);
    expect(one.imageUrl).not.toContain('dominantwhite');
    expect(w22.phenotype).toMatchObject({ colorName: 'Dominant White Sabino', isWhite: true, hasWhiteEnhancer: true });
    expect(w22.imageUrl).toBe('/images/breeds/american_saddlebred/dominantwhite1.webp');
    expect(plain.phenotype).toEqual(before[2].phenotype);

    const again = await backfillW20CoatColors({ apply: true, horseIds: ids, log: () => {} });
    expect(again).toMatchObject({ checked: 2, fixed: 0, unchanged: 2 });
  });
});
