/**
 * backfillHorseColors.test.mjs (Equoria-k0d28, GEN-09)
 *
 * The colour backfill gives a phenotype to horses that have none. A horse that
 * already has a colorGenotype (a foal's inherited genes) must keep it, with
 * the phenotype derived from it; a genotype is generated only when there is
 * none. Real database; the backfill is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillHorseColors } from './backfill-horse-colors.mjs';
import {
  calculatePhenotype,
  calculateBreedPhenotype,
} from '../modules/horses/services/phenotypeCalculationService.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';
import { twoCopyGenes } from '../modules/horses/__tests__/leopardFamilyFixtures.mjs';
import { scatteredNames, thirteenNames } from '../modules/horses/__tests__/leopardSpellings.mjs';
import {
  genesWith,
  oneCopySpellings,
  storedCoat,
  storeHorses,
} from '../modules/horses/__tests__/leopardStoredCoats.mjs';

const stamp = `k0d28_${Date.now()}`;

// A repair never gives the two names that are for new horses only (Equoria-2kyao, Q-DESK-1284 A).
const repairNamesWithOneCopy = [...scatteredNames, 'Blanket', 'Leopard'];

// A Silver Black foal's inherited genes: not something generateGenotype(null)
// produces by chance (starter weights keep Z/n at 3%, a/a at 30%).
const inheritedGenotype = {
  ...fixtureColor().colorGenotype,
  E_Extension: 'E/E',
  A_Agouti: 'a/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'Z/Z',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

let inheritedId;
let genelessId;

// Owner ruling q277 (2026-10-29): a horse's shade is rolled by its breed's shade
// odds. The backfill takes the roll's random source, so the expected name below
// is the same breed-odds roll, not an unweighted name.
const shadeRng = () => 0;

async function createHorse(name, colorGenotype, extra = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name,
      sex: 'mare',
      age: 0,
      dateOfBirth: gameCalendarDate(new Date(), 0),
      colorGenotype,
      ...extra,
    }),
  });
  // The pre-31E state the backfill exists for: no phenotype.
  await prisma.$executeRaw`UPDATE horses SET phenotype = NULL WHERE id = ${horse.id}`;
  return horse.id;
}

beforeAll(async () => {
  inheritedId = await createHorse(`${stamp}_inherited`, inheritedGenotype);
  genelessId = await createHorse(`${stamp}_geneless`, {});
});

afterAll(async () => {
  const ids = [inheritedId, genelessId].filter(Boolean);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: ids } } });
  expect(count).toBe(ids.length);
});

describe('backfill-horse-colors (Equoria-k0d28)', () => {
  it('keeps an inherited genotype and derives the phenotype from it; generates one only when empty', async () => {
    const result = await backfillHorseColors({
      horseIds: [inheritedId, genelessId],
      log: () => {},
      shadeRng,
    });
    expect(result).toMatchObject({ found: 2, updated: 2, keptGenotype: 1, skipped: 0, failed: 0 });

    const inherited = await prisma.horse.findUnique({ where: { id: inheritedId } });
    expect(inherited.colorGenotype).toEqual(inheritedGenotype);
    expect(inherited.phenotype.colorName).toBe(calculatePhenotype(inheritedGenotype).colorName);
    expect(inherited.phenotype.colorName).toBe('Silver Black'); // owner name, Equoria-7woyj

    const geneless = await prisma.horse.findUnique({ where: { id: genelessId } });
    expect(Object.keys(geneless.colorGenotype).length).toBeGreaterThan(0);
    const [breed] = await prisma.$queryRaw`
      SELECT "breedGeneticProfile" FROM breeds WHERE id = ${geneless.breedId}
    `;
    expect(geneless.phenotype.colorName).toBe(
      calculateBreedPhenotype(geneless.colorGenotype, breed.breedGeneticProfile, shadeRng).colorName,
    );
  });

  it('a second run changes nothing (horses with a phenotype are not selected)', async () => {
    const before = await prisma.horse.findUnique({ where: { id: inheritedId } });
    const result = await backfillHorseColors({ horseIds: [inheritedId, genelessId], log: () => {} });
    expect(result).toMatchObject({ found: 0, updated: 0 });
    const after = await prisma.horse.findUnique({ where: { id: inheritedId } });
    expect(after.colorGenotype).toEqual(before.colorGenotype);
    expect(after.phenotype).toEqual(before.phenotype);
  });
});

describe('a leopard foal without a coat (Q-DESK-1252, Equoria-2shnm)', () => {
  const ids = [];
  const make = async (...args) => {
    const id = await createHorse(...args);
    ids.push(id);
    return id;
  };

  afterAll(async () => {
    // Children first: a foal row names its parents.
    let count = 0;
    for (const id of [...ids].reverse()) {
      count += (await prisma.horse.deleteMany({ where: { id } })).count;
    }
    expect(count).toBe(ids.length);
  });

  // Contract change (Equoria-yew2m, the approved LP dosage plan, R2 and R5; authority Q-DESK-1252 and Stacey's
  // directive of 2026-12-29). Old: a sire named before the ruling gave a lean by its name, the foal had 0.6 under the
  // key `familyWhite`, and a horse that leaned neither way stored no key. New: only a recorded coat gives a lean, so
  // the sire says nothing and the dam coated in this run passes on 0.3; the foal has 0.15 and the other two store 0.
  it('leans toward its family, also when a parent gets its own coat in the same run', async () => {
    const sireId = await make(`${stamp}_leopardSire`, twoCopyGenes(), { sex: 'stallion' });
    const colorName = 'Fewspot Leopard';
    await prisma.horse.update({
      where: { id: sireId },
      data: { phenotype: { colorName, shade: 'standard', isAppaloosa: true } },
    });
    const damId = await make(`${stamp}_leopardDam`, twoCopyGenes());
    const foalId = await make(`${stamp}_leopardFoal`, twoCopyGenes(), { sireId, damId });
    const orphanId = await make(`${stamp}_leopardOrphan`, twoCopyGenes());

    const result = await backfillHorseColors({
      horseIds: [foalId, orphanId, damId],
      log: () => {},
      // The same roll names a horse without known parents Snowcap and one of this family Fewspot Leopard.
      shadeRng: () => 0.94,
    });
    expect(result).toMatchObject({ found: 3, updated: 3, keptGenotype: 3, failed: 0 });

    const coatOf = async id =>
      (await prisma.horse.findUnique({ where: { id }, select: { phenotype: true } })).phenotype;
    for (const id of [damId, orphanId]) {
      const phenotype = await coatOf(id);
      expect(phenotype.colorName).toBe('Snowcap');
      expect(phenotype.leopardFamily).toEqual({ version: 1, familyWhite: 0 });
    }
    const foal = await coatOf(foalId);
    expect(foal.colorName).toBe('Fewspot Leopard');
    expect(foal.leopardFamily).toEqual({ version: 1, familyWhite: expect.closeTo(0.15, 10) });
  });
});

describe('horses that carry the leopard gene (Equoria-yew2m, plan R3)', () => {
  const kept = oneCopySpellings.flatMap(LP_LeopardComplex => [
    ...thirteenNames.map(colorName => ({
      phenotype: storedCoat(colorName),
      colorGenotype: genesWith({ LP_LeopardComplex }),
    })),
    { phenotype: storedCoat('Standard Bay'), colorGenotype: genesWith({ LP_LeopardComplex }) },
    {
      phenotype: storedCoat('Steel Grey', { isGrey: true }),
      colorGenotype: genesWith({ LP_LeopardComplex, G_Gray: 'G/g' }),
    },
    {
      phenotype: storedCoat('Dominant White', { isWhite: true }),
      colorGenotype: genesWith({ LP_LeopardComplex, W_DominantWhite: 'W4/w' }),
    },
  ]);
  const coatless = oneCopySpellings.map(LP_LeopardComplex => ({
    phenotype: null,
    colorGenotype: genesWith({ LP_LeopardComplex }),
  }));
  let horses;

  beforeAll(async () => {
    horses = await storeHorses(`yew2mCoat_${Date.now()}`, [...kept, ...coatless]);
  }, 60000);
  afterAll(async () => {
    expect(await horses?.remove()).toBe(kept.length + coatless.length);
  });

  it('keep the coat they have; one without a coat gets a fitting one, once', async () => {
    const before = await horses.read();
    const run = () => backfillHorseColors({ horseIds: horses.ids, log: () => {} });
    expect(await run()).toMatchObject({ found: 2, updated: 2, keptGenotype: 2, failed: 0 });
    const after = await horses.read();
    expect(after.slice(0, kept.length)).toEqual(before.slice(0, kept.length));
    for (const [i, { phenotype, colorGenotype }] of after.slice(kept.length).entries()) {
      expect(colorGenotype).toEqual(coatless[i].colorGenotype);
      expect(repairNamesWithOneCopy).toContain(phenotype.colorName);
      expect(phenotype.leopardFamily).toEqual({ version: 1, familyWhite: 0 });
    }
    expect(await run()).toMatchObject({ found: 0, updated: 0 });
    expect(await horses.read()).toEqual(after);
  }, 60000);
});

// Equoria-2kyao, owner ruling Q-DESK-1284 A: Near Leopard and Peacock Leopard are for new horses only, and a repair is for
// a horse that is here already.
describe.each(oneCopySpellings)('a horse with %s and no coat never gets a new leopard name (Equoria-2kyao)', lp => {
  let horses;
  let breedId;
  beforeAll(async () => {
    breedId = (await prisma.breed.findUniqueOrThrow({ where: { name: 'Appaloosa' }, select: { id: true } })).id;
    const pattern1 = genesWith({ LP_LeopardComplex: lp, PATN1_Pattern1: 'PATN1/patn1' });
    horses = await storeHorses(`2kyao_${Date.now()}`, [
      { phenotype: null, colorGenotype: genesWith({ LP_LeopardComplex: lp }) },
      ...[0.5, 0.85, 0.98].map(() => ({ phenotype: null, colorGenotype: pattern1 })),
      { phenotype: null, colorGenotype: {} },
    ]);
    await prisma.horse.updateMany({ where: { id: { in: horses.ids } }, data: { breedId } });
  }, 60000);
  afterAll(async () => {
    expect(await horses?.remove()).toBe(5);
  });
  const nameBy = async (id, roll) => {
    const run = await backfillHorseColors({ horseIds: [id], dryRun: true, log: () => {}, shadeRng: () => roll });
    expect(run).toMatchObject({ found: 1, updated: 1, failed: 0 });
    return Object.keys(run.colors)[0];
  };

  it('with its genes kept, over the whole of Leopard’s rolls', async () => {
    // Leopard had the last 5 of 100 rolls without PATN1 and the last 80 with it; Blanket had those just below.
    for (const [id, first] of [
      [horses.ids[0], 0.95],
      [horses.ids[1], 0.2],
    ]) {
      expect(await nameBy(id, first - 0.001)).toBe('Blanket');
      for (let i = 0; i < 40; i++) {
        const roll = first + ((i + 0.5) / 40) * (1 - first);
        expect([roll, await nameBy(id, roll)]).toEqual([roll, 'Leopard']);
      }
    }
  }, 60000);

  it('with its genes drawn', async () => {
    const met = new Set();
    for (let i = 0; i < 80; i++) {
      met.add(await nameBy(horses.ids[4], i % 2 ? 0.98 : 0.999));
    }
    expect([...met]).toEqual(expect.arrayContaining(['Leopard', 'Fewspot Leopard']));
    expect([...met].filter(name => ['Near Leopard', 'Peacock Leopard'].includes(name))).toEqual([]);
  }, 60000);

  it('when it is written', async () => {
    for (const [i, roll] of [0.5, 0.85, 0.98].entries()) {
      await backfillHorseColors({ horseIds: [horses.ids[i + 1]], log: () => {}, shadeRng: () => roll });
    }
    const names = (await horses.read()).slice(1, 4).map(({ phenotype }) => phenotype.colorName);
    expect(names).toEqual(['Leopard', 'Leopard', 'Leopard']);
  }, 60000);
});

describe('a dry run (Equoria-yew2m, Codex review 1, finding 1)', () => {
  let horses;
  beforeAll(async () => {
    horses = await storeHorses(`yew2mPreview_${Date.now()}`, [
      { phenotype: null, colorGenotype: twoCopyGenes() },
      { phenotype: null, colorGenotype: twoCopyGenes() },
      { phenotype: null, colorGenotype: {} },
    ]);
    const [sireId, foalId] = horses.ids;
    await prisma.horse.update({ where: { id: foalId }, data: { sireId } });
  }, 60000);
  afterAll(async () => {
    if (horses) {
      // The foal first: its row names its sire.
      await prisma.horse.delete({ where: { id: horses.ids[1] } });
      expect(await horses.remove()).toBe(2);
    }
  });

  it('writes nothing, and names the coats a real run with the same rolls gives', async () => {
    const before = await horses.read();
    const family = { horseIds: horses.ids.slice(0, 2), shadeRng: () => 0.94 };
    const lines = [];
    const planned = await backfillHorseColors({ ...family, dryRun: true, log: line => lines.push(line) });
    // The sire's coat is only planned, and its foal already leans by it, as in the real run.
    const colors = { Snowcap: 1, 'Fewspot Leopard': 1 };
    expect(planned).toEqual({ found: 2, updated: 2, keptGenotype: 2, skipped: 0, failed: 0, colors });
    expect(lines.join('\n')).toContain('Would update: 2');
    expect(await horses.read()).toEqual(before);

    const whole = await backfillHorseColors({ horseIds: horses.ids, dryRun: true, log: () => {} });
    expect(whole).toMatchObject({ found: 3, updated: 3, keptGenotype: 2, failed: 0 });
    expect(await horses.read()).toEqual(before);

    expect(await backfillHorseColors({ ...family, log: () => {} })).toEqual(planned);
    const names = (await horses.read()).map(({ phenotype }) => phenotype?.colorName);
    expect(names).toEqual(['Snowcap', 'Fewspot Leopard', undefined]);
  }, 60000);
});
