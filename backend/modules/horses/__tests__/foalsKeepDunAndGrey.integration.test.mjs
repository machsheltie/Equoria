/**
 * Fjord and Heck horse foals born in the real game are dun, and Camargue foals are grey (Equoria-dklvd.2; owner rulings
 * 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1286). Real database, the real foaling service and the real creation
 * service, no mocks.
 *
 * 81 foalings: every pair of Dun genotypes in the Fjord and the Heck horse, every pair of Grey genotypes in the Camargue,
 * the base genotypes turned from couple to couple. foalsKeepDunAndGrey.test.mjs breeds each couple many times. Owned horses
 * keep their genes and looks, and pairs without the gene still have foals: the parents are read again after the births.
 * Two Creams pass from Fjord parents to their foals in all four colors (Q-DESK-1308).
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { plainNamesFor } from './plainCoatNames.mjs';

const plainGenes = {
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const bases = [
  { E_Extension: 'E/E', A_Agouti: 'A/a' },
  { E_Extension: 'e/e', A_Agouti: 'a/a' },
  { E_Extension: 'E/E', A_Agouti: 'a/a' },
  { E_Extension: 'E/E', A_Agouti: 'At/a' },
];
const dun = {
  locus: 'D_Dun',
  needed: 'D',
  pairs: ['D/D', 'D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  carrier: 'D/nd2',
  without: 'nd2/nd2',
  colors: /Dun$|^Grulla$/,
};
const grey = {
  locus: 'G_Gray',
  needed: 'G',
  pairs: ['G/G', 'G/g', 'g/g'],
  carrier: 'G/g',
  without: 'g/g',
  colors: / Grey$/,
};
const rules = [
  ['Fjord horse', dun],
  ['Heck horse', dun],
  ['Camargue horse', grey],
];

const tag = randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const breeds = new Map();
let owner;

function parent(breedName, sex, genes) {
  const colorGenotype = { ...plainGenes, ...genes };
  return createHorse({
    name: `DunGrey ${sex} ${tag}`,
    age: 4,
    dateOfBirth: birthDateForAge(4),
    sex,
    breedId: breeds.get(breedName).id,
    userId: owner.id,
    colorGenotype,
    phenotype: calculatePhenotype(colorGenotype),
  });
}

const coatOf = id =>
  prisma.horse.findUniqueOrThrow({
    where: { id },
    select: { id: true, breedId: true, colorGenotype: true, phenotype: true, imageUrl: true },
  });

/** The foal of these two owned horses from the real foaling service. Neither parent changes. */
async function foalOf(sire, dam) {
  const before = [await coatOf(sire.id), await coatOf(dam.id)];
  await prisma.horse.update({
    where: { id: dam.id },
    data: { inFoalSinceDate: birthDateForAge(1), pregnancySireId: sire.id, pregnancyFeedingsByTier: {} },
  });
  const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: { userId: owner.id } });
  expect([await coatOf(sire.id), await coatOf(dam.id)]).toEqual(before);
  return coatOf(foal.id);
}

/** Null when the foal has the gene of its breed and a color that goes with its genes; what is wrong otherwise. */
function faultOf(breedName, { locus, needed, colors }, { breedId, colorGenotype, phenotype }) {
  const isRight =
    breedId === breeds.get(breedName).id &&
    colorGenotype[locus].split('/').includes(needed) &&
    colors.test(phenotype.colorName) &&
    plainNamesFor(colorGenotype).includes(phenotype.colorName);
  return isRight ? null : `${colorGenotype[locus]} ${phenotype.colorName}`;
}

beforeAll(async () => {
  const rows = await prisma.breed.findMany({ where: { name: { in: rules.map(([name]) => name) } } });
  rows.forEach(row => breeds.set(row.name, row));
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `dungrey-${tag}@test.invalid`,
      username: `dungrey${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Dun',
      lastName: 'Grey',
      money: 100000,
      settings: {},
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe.each(rules)('%s foals in the real game (Equoria-dklvd.2)', (breedName, rule) => {
  const { locus, pairs, carrier, without } = rule;

  it('the database row is the seed file', () => {
    expect(breeds.get(breedName).breedGeneticProfile).toEqual(readBreed(breedName).profile);
  });

  it('every pair of owned horses has a foal with the gene and its color, and no parent changes', async () => {
    const faults = [];
    let births = 0;
    for (const [i, sirePair] of pairs.entries()) {
      for (const [j, damPair] of pairs.entries()) {
        const sire = await parent(breedName, 'Stallion', { ...bases[j % 4], [locus]: sirePair });
        const dam = await parent(breedName, 'Mare', { ...bases[(i + j) % 4], [locus]: damPair });
        const fault = faultOf(breedName, rule, await foalOf(sire, dam));
        births += 1;
        if (fault) {
          faults.push(`${sirePair} x ${damPair}: ${fault}`);
        }
      }
    }
    expect(births).toBe(pairs.length ** 2);
    expect(faults).toEqual([]);
  }, 240000);

  it('a horse made from two named parents keeps the gene, from two carriers and from two horses without it', async () => {
    for (const pair of [carrier, without]) {
      const sire = await parent(breedName, 'Stallion', { ...bases[0], [locus]: pair });
      const dam = await parent(breedName, 'Mare', { ...bases[3], [locus]: pair });
      const faults = [];
      for (let i = 0; i < 12; i++) {
        const { status, body } = await createHorseFromRequest(
          { name: `DunGrey ${i} ${tag}`, breedId: sire.breedId, age: 0, sex: 'Filly', sireId: sire.id, damId: dam.id },
          owner.id,
        );
        expect([status, body.message]).toEqual([201, body.message]);
        faults.push(faultOf(breedName, rule, await coatOf(body.data.id)));
      }
      expect([pair, faults.filter(Boolean)]).toEqual([pair, []]);
    }
  }, 120000);
});

describe('Fjord horse foals with two Creams (Equoria-dklvd.2, Q-DESK-1308)', () => {
  it.each([
    ['Perlino Dun', 'E/E', 'A/A'],
    ['Seal Perlino', 'E/E', 'At/At'],
    ['Smoky Cream Dun', 'E/E', 'a/a'],
    ['Cremello Dun', 'e/e', 'A/A'],
  ])(
    'two owned %s horses have a foal of their color, with Dun',
    async (colorName, E_Extension, A_Agouti) => {
      const genes = { E_Extension, A_Agouti, Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd2' };
      const sire = await parent('Fjord horse', 'Stallion', genes);
      const dam = await parent('Fjord horse', 'Mare', genes);
      const { colorGenotype, phenotype } = await foalOf(sire, dam);
      expect(colorGenotype).toMatchObject({ E_Extension, A_Agouti, Cr_Cream: 'Cr/Cr' });
      expect(['D/D', 'D/nd2']).toContain(colorGenotype.D_Dun);
      expect(phenotype.colorName).toBe(colorName);
    },
    60000,
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
