/**
 * backfill-w20-coat-colors.mjs (Equoria-a5x2w): stored W20 horses lose the
 * white name W20 gave them (owner ruling 2026-12-07, Q-DESK-534). Real horses
 * in equoria_test, through the script's own query and guarded UPDATE.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillW20CoatColors, w20FixedPhenotype } from './backfill-w20-coat-colors.mjs';
import { calculatePhenotype } from '../modules/horses/services/phenotypeCalculationService.mjs';
import { inheritMarkings } from '../modules/horses/services/markingGenerationService.mjs';
import { thirteenNames } from '../modules/horses/__tests__/leopardSpellings.mjs';
import {
  genesWith,
  oneCopySpellings,
  storedCoat,
  storeHorses,
} from '../modules/horses/__tests__/leopardStoredCoats.mjs';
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

/** Every key path of a phenotype, at any depth. */
function keyPaths(value, prefix = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  return Object.entries(value)
    .flatMap(([key, inner]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return [path, ...keyPaths(inner, path)];
    })
    .sort();
}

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
      faceMarking: 'strip',
      legMarkings: { frontLeft: 'pastern', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
    });
    // No W20 flag in the player-visible phenotype (q72, q164: the vet's test only):
    // the stored keys, no more, and the advanced markings untouched.
    expect(next).not.toHaveProperty('hasWhiteEnhancer');
    expect(keyPaths(next)).toEqual(keyPaths(storedWhite('Dominant White')));
    expect(next.advancedMarkings).toEqual(storedWhite('Dominant White').advancedMarkings);
  });

  it('W20/W20 named Compound Dominant White gets its own color, two steps and the drawn body white', () => {
    const next = w20FixedPhenotype(
      storedWhite('Compound Dominant White'),
      genes({ E_Extension: 'e/e', W_DominantWhite: 'W20/W20' }),
      null,
      () => 0,
    );
    expect(next).toMatchObject({
      colorName: 'Standard Chestnut',
      isWhite: false,
      faceMarking: 'blaze',
    });
    // Review 2 F1: a body-white flag the horse page did not draw told the
    // genotype. Owner Q-DESK-534 A (2026-12-08) and the Codex review of
    // 352b6e560: W20/W20 shows a sabino-like body white, now drawn on the horse
    // page, so the fixed horse gets it; no other key is added.
    expect(next).not.toHaveProperty('hasWhiteEnhancer');
    expect(keyPaths(next)).toEqual(
      [...keyPaths(storedWhite('Compound Dominant White')), 'advancedMarkings.bodyWhitePresent'].sort(),
    );
    expect(next.advancedMarkings).toEqual({
      ...storedWhite('Compound Dominant White').advancedMarkings,
      bodyWhitePresent: true,
    });
  });

  it('a horse stored before later phenotype keys existed keeps its own keys; W20/W20 adds only its drawn body white', () => {
    // An older white horse: no isBrindle or isFemaleOnly keys yet (Equoria-er4n).
    const { isBrindle: _b, isFemaleOnly: _f, ...older } = storedWhite('Dominant White');
    const plainOlder = { ...older, colorName: 'Standard Bay', isWhite: false };
    for (const pair of ['W20/w', 'W20/W20']) {
      const next = w20FixedPhenotype(older, genes({ W_DominantWhite: pair }), null, () => 0);
      expect(next).toMatchObject({ isWhite: false });
      const expected = keyPaths(plainOlder);
      if (pair === 'W20/W20') {
        expected.push('advancedMarkings.bodyWhitePresent');
        expected.sort();
      }
      expect([pair, keyPaths(next)]).toEqual([pair, expected]);
    }
  });

  it('W20/W20 stored without advancedMarkings gets two steps and only its body white, and foals read it as two copies', () => {
    const { advancedMarkings: _none, ...white } = storedWhite('Compound Dominant White', 'snip');
    const stored = {
      ...white,
      legMarkings: { frontLeft: 'coronet', frontRight: 'none', hindLeft: 'pastern', hindRight: 'none' },
    };
    expect(stored).not.toHaveProperty('advancedMarkings');
    const parentGenes = genes({ W_DominantWhite: 'W20/W20' });
    const next = w20FixedPhenotype(stored, parentGenes, null, () => 0);
    expect(next).toMatchObject({
      isWhite: false,
      faceMarking: 'strip',
      legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
    });
    expect(next.advancedMarkings).toEqual({ bodyWhitePresent: true });
    expect(w20FixedPhenotype(next, parentGenes, null, () => 0)).toBeNull();

    // rng 0.1: every slot comes from the sire. A W20/W20 foal keeps the sire's
    // white as it is; a foal without W20 gets the sire's marking under both copies.
    const foal = pair =>
      inheritMarkings(next, null, null, 'Standard Bay', () => 0.1, genes({ W_DominantWhite: pair }), {
        sire: parentGenes,
      });
    expect(foal('W20/W20').faceMarking).toBe('strip');
    expect(foal('W20/W20').legMarkings).toEqual(next.legMarkings);
    expect(foal('w/w').faceMarking).toBe('snip');
    expect(foal('w/w').legMarkings).toEqual(stored.legMarkings);
  });

  it('a W20/W20 horse made after the ruling keeps its name and markings and gets only its body white, once', () => {
    // Made by the engine between the ruling and body white being recorded:
    // its own color, face and legs already carry W20's two steps.
    const postRuling = {
      ...storedWhite('Standard Bay', 'blaze'),
      isWhite: false,
      legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
    };
    const double = genes({ W_DominantWhite: 'W20/W20' });
    const next = w20FixedPhenotype(postRuling, double, null, () => 0);
    expect(next).toEqual({
      ...postRuling,
      advancedMarkings: { ...postRuling.advancedMarkings, bodyWhitePresent: true },
    });
    expect(w20FixedPhenotype(next, double, null, () => 0)).toBeNull();
    // One W20 copy has no body white: nothing to add.
    expect(w20FixedPhenotype(postRuling, genes({ W_DominantWhite: 'W20/w' }), null, () => 0)).toBeNull();
  });

  it('W20 with W22 stored as Compound Dominant White is named by W22', () => {
    const next = w20FixedPhenotype(
      storedWhite('Compound Dominant White'),
      genes({ W_DominantWhite: 'W22/W20' }),
      null,
      () => 0,
    );
    expect(next).toMatchObject({ colorName: 'Dominant White Sabino', isWhite: true });
    expect(next).not.toHaveProperty('hasWhiteEnhancer');
  });

  it('W20 with another W allele under the oldest name, Dominant White, or a name rename-coat-colors gives it, is fixed once (review 2 N1)', () => {
    // The first engine named every W horse Dominant White; rename-coat-colors.mjs
    // run after this ruling renames it to Dominant White or Dominant White Sabino.
    // Its markings carry no W20 white: star and coronet are below W20's two steps.
    const cases = [
      ['Dominant White', 'W3/W20', 'Dominant White'],
      ['Dominant White', 'W22/W20', 'Dominant White Sabino'],
      ['Dominant White Sabino', 'W22/W20', 'Dominant White Sabino'],
    ];
    for (const [storedName, pair, fixedName] of cases) {
      const stored = storedWhite(storedName);
      const colorGenotype = genes({ W_DominantWhite: pair });
      const next = w20FixedPhenotype(stored, colorGenotype, null, () => 0);
      expect([storedName, pair, next]).toEqual([
        storedName,
        pair,
        {
          ...stored,
          colorName: fixedName,
          isWhite: true,
          faceMarking: 'blaze',
          legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
        },
      ]);
      expect([storedName, pair, w20FixedPhenotype(next, colorGenotype, null, () => 0)]).toEqual([
        storedName,
        pair,
        null,
      ]);
    }
  });

  it('leaves horses without W20, already fixed horses and non-objects alone', () => {
    expect(
      w20FixedPhenotype(storedWhite('Dominant White'), genes({ W_DominantWhite: 'W4/w' }), null, () => 0),
    ).toBeNull();
    expect(
      w20FixedPhenotype(
        { colorName: 'Standard Bay', isWhite: false },
        genes({ W_DominantWhite: 'W20/w' }),
        null,
        () => 0,
      ),
    ).toBeNull();
    // A W5/W20 horse made after the ruling: its markings already carry W20's
    // two steps (never below strip or sock), so its name alone does not make it
    // pre-ruling.
    const postRuling = {
      ...storedWhite('Dominant White Sabino', 'strip'),
      legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
    };
    expect(w20FixedPhenotype(postRuling, genes({ W_DominantWhite: 'W5/W20' }), null, () => 0)).toBeNull();
    expect(
      w20FixedPhenotype(
        { ...postRuling, colorName: 'Dominant White' },
        genes({ W_DominantWhite: 'W3/W20' }),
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

  // Picture names lost their number with Equoria-6877c (owner ruling 2026-12-23: one picture per color).
  beforeAll(async () => {
    const saddlebred = await prisma.breed.findFirst({ where: { name: 'American Saddlebred' } });
    saddlebredId = saddlebred.id;
    await createHorse(`${stamp}_one`, genes({ W_DominantWhite: 'W20/w' }), storedWhite('Dominant White'), {
      breedId: saddlebredId,
      imageUrl: '/images/breeds/american_saddlebred/dominantwhite.webp',
    });
    await createHorse(`${stamp}_w22`, genes({ W_DominantWhite: 'W22/W20' }), storedWhite('Compound Dominant White'), {
      breedId: saddlebredId,
      imageUrl: '/images/breeds/american_saddlebred/compounddominantwhite.webp',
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
    expect(one.phenotype).toMatchObject({ isWhite: false, faceMarking: 'strip' });
    expect(one.phenotype).not.toHaveProperty('hasWhiteEnhancer');
    expect(one.phenotype.colorName).not.toMatch(/white/i);
    expect(one.imageUrl).not.toContain('dominantwhite');
    expect(w22.phenotype).toMatchObject({ colorName: 'Dominant White Sabino', isWhite: true });
    expect(w22.phenotype).not.toHaveProperty('hasWhiteEnhancer');
    expect(w22.imageUrl).toBe('/images/breeds/american_saddlebred/dominantwhite.webp');
    expect(plain.phenotype).toEqual(before[2].phenotype);

    const again = await backfillW20CoatColors({ apply: true, horseIds: ids, log: () => {} });
    expect(again).toMatchObject({ checked: 2, fixed: 0, unchanged: 2 });
  });

  it('apply gives a stored W20/W20 horse of its own color the drawn body white, once', async () => {
    const stored = {
      ...storedWhite('Standard Bay', 'blaze'),
      isWhite: false,
      legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
    };
    const id = await createHorse(`${stamp}_double`, genes({ W_DominantWhite: 'W20/W20' }), stored, {
      breedId: saddlebredId,
    });
    const applied = await backfillW20CoatColors({ apply: true, horseIds: [id], rng: () => 0, log: () => {} });
    expect(applied).toMatchObject({ checked: 1, fixed: 1, unchanged: 0, skippedChanged: 0 });
    const after = await prisma.horse.findUnique({ where: { id } });
    expect(after.phenotype).toEqual({
      ...stored,
      advancedMarkings: { ...stored.advancedMarkings, bodyWhitePresent: true },
    });
    const again = await backfillW20CoatColors({ apply: true, horseIds: [id], log: () => {} });
    expect(again).toMatchObject({ checked: 1, fixed: 0, unchanged: 1 });
  });
});

describe('a stored W20 horse that carries the leopard gene (Equoria-yew2m, plan R3)', () => {
  const white = colorName => storedCoat(colorName, { isWhite: true, isAppaloosa: false });
  const bodyWhite = coat => ({ ...coat, advancedMarkings: { ...coat.advancedMarkings, bodyWhitePresent: true } });
  const coats = oneCopySpellings.flatMap(LP_LeopardComplex => {
    const horse = (W_DominantWhite, phenotype, after = phenotype) => ({
      phenotype,
      colorGenotype: genesWith({ LP_LeopardComplex, W_DominantWhite }),
      after,
    });
    return [
      // Its white name would become a leopard one: the whole record stays, markings included.
      horse('W20/w', white('Dominant White')),
      horse('W20/W20', white('Compound Dominant White')),
      // Named already: nothing to repair.
      ...thirteenNames.map(colorName => horse('W20/w', storedCoat(colorName))),
      horse('W20/w', storedCoat('Standard Bay')),
      horse('W20/w', storedCoat('Steel Grey', { isGrey: true })),
      // The two repairs that give no leopard name are still made.
      horse('W20/W20', storedCoat('Leopard'), bodyWhite(storedCoat('Leopard'))),
      horse('W22/W20', white('Compound Dominant White'), {
        ...white('Dominant White Sabino'),
        faceMarking: 'blaze',
        legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'stocking', hindRight: 'none' },
      }),
    ];
  });
  let horses;

  beforeAll(async () => {
    horses = await storeHorses(`yew2mW20_${Date.now()}`, coats);
  }, 60000);
  afterAll(async () => {
    expect(await horses?.remove()).toBe(coats.length);
  });

  it('is never given a pattern name, is counted, and a second run changes nothing', async () => {
    const run = () => backfillW20CoatColors({ apply: true, horseIds: horses.ids, log: () => {} });
    expect(await run()).toMatchObject({
      checked: coats.length,
      fixed: 4,
      keptLeopard: 4,
      unchanged: coats.length - 8,
      skippedChanged: 0,
    });
    const after = await horses.read();
    expect(after.map(({ phenotype }) => phenotype)).toEqual(coats.map(coat => coat.after));
    expect(await run()).toMatchObject({ fixed: 0, keptLeopard: 4, unchanged: coats.length - 4 });
    expect(await horses.read()).toEqual(after);
  }, 60000);
});
// throwaway: run by name for Equoria-lvdh1
