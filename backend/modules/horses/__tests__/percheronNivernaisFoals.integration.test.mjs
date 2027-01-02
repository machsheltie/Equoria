/**
 * Percheron and Nivernais foals born through the live foaling (Equoria-dklvd.4).
 *
 * Owner rulings 2026-12-30. Q-DESK-1319: every new Nivernais is black, foals too, whatever color its owned parents have.
 * Q-DESK-1329 A: a Percheron foal can inherit chestnut. chat-1230-no-foal-only-colors: two W20 copies are passed on and sold.
 * The parents keep their genes and looks: no horse that exists changes.
 *
 * Real database (equoria_test or its private lane), the real foaling, no mocks. Every draw of a birth is the same number, so
 * it is known which gene of each parent the foal takes: the first at 0.01, the second at 0.99.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { pairsPickedAt } from './welaraFallback.mjs';

const tag = randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const blacks = /^(Nonfading|Fading) Black$/;
const chestnuts = /^(Standard|Red|Light|Golden|Dark|Liver) Chestnut$/;
const bays = /^(Standard|Golden|Mahogany|Blood|Copper|Honey) Bay$/;
const plainBlack = {
  E_Extension: 'E/E',
  A_Agouti: 'a/a',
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
const bay = { A_Agouti: 'A/A' };
const sealBrown = { A_Agouti: 'At/At' };
const wildBay = { A_Agouti: 'A+/A+' };
const chestnut = { E_Extension: 'e/e' };
const chestnutWithBay = { E_Extension: 'e/e', A_Agouti: 'A/A' };
const carrier = { E_Extension: 'E/e', A_Agouti: 'A/a' };
const redCarrier = { E_Extension: 'E/e' };

describe('Percheron and Nivernais foals of the live foaling (Equoria-dklvd.4)', () => {
  const breeds = new Map();
  let owner;

  const lookOf = id =>
    prisma.horse.findUniqueOrThrow({ where: { id }, select: { colorGenotype: true, phenotype: true } });

  function parent(breedName, sex, genes) {
    const colorGenotype = { ...plainBlack, ...genes };
    return createHorse({
      name: `DraftFoal ${sex} ${tag}`,
      age: 5,
      dateOfBirth: birthDateForAge(5),
      sex,
      breedId: breeds.get(breedName).id,
      userId: owner.id,
      colorGenotype,
      phenotype: calculatePhenotype(colorGenotype),
    });
  }

  /** The saved genes and look of the foal of two such parents; `damData` overwrites what the mare has stored. */
  async function foalOf(breedName, [sireGenes, damGenes], draw, damData = {}) {
    const sire = await parent(breedName, 'Stallion', sireGenes);
    const dam = await parent(breedName, 'Mare', damGenes);
    await prisma.horse.update({
      where: { id: dam.id },
      data: {
        inFoalSinceDate: birthDateForAge(1),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: { basic: 1 },
        ...damData,
      },
    });
    const parentsBefore = [await lookOf(sire.id), await lookOf(dam.id)];
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => draw },
    });
    expect([await lookOf(sire.id), await lookOf(dam.id)]).toEqual(parentsBefore);
    return lookOf(foal.id);
  }

  beforeAll(async () => {
    for (const name of ['Percheron', 'Nivernais']) {
      breeds.set(name, await prisma.breed.findUniqueOrThrow({ where: { name } }));
    }
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `draftfoal-${tag}@test.invalid`,
        username: `draftfoal${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Draft',
        lastName: 'Foal',
        money: 100000,
        settings: {},
      },
    });
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it.each([
    ['two bay parents', bay, bay],
    ['two seal brown parents', sealBrown, sealBrown],
    ['two wild bay parents', wildBay, wildBay],
    ['two chestnut parents', chestnut, chestnut],
    ['a chestnut and a bay parent', chestnutWithBay, bay],
    ['two bay parents that carry chestnut and black', carrier, carrier],
    ['two black parents', {}, {}],
  ])(
    'a Nivernais foal of %s is black and carries no other color',
    async (_who, sire, dam) => {
      for (const draw of [0.01, 0.99]) {
        const foal = await foalOf('Nivernais', [sire, dam], draw);
        expect([draw, foal.colorGenotype]).toEqual([draw, plainBlack]);
        expect([draw, foal.phenotype.colorName]).toEqual([draw, expect.stringMatching(blacks)]);
      }
    },
    60000,
  );

  it.each([
    ['two chestnut parents', chestnut, chestnut, 0.01, chestnut, chestnuts],
    ['two carriers, each giving the red gene', redCarrier, redCarrier, 0.99, chestnut, chestnuts],
    ['two carriers, each giving the black gene', redCarrier, redCarrier, 0.01, {}, blacks],
    ['a chestnut and a black parent', chestnut, {}, 0.01, redCarrier, blacks],
    ['two bay parents', bay, bay, 0.01, bay, bays],
    [
      'two parents with one W20 copy',
      { W_DominantWhite: 'W20/w' },
      { W_DominantWhite: 'W20/w' },
      0.01,
      { W_DominantWhite: 'W20/W20' },
      blacks,
    ],
  ])(
    'a Percheron foal of %s has the genes they gave',
    async (_who, sire, dam, draw, genes, names) => {
      const foal = await foalOf('Percheron', [sire, dam], draw);
      expect(foal.colorGenotype).toEqual({ ...plainBlack, ...genes });
      expect(foal.phenotype.colorName).toMatch(names);
    },
    60000,
  );

  // NULL goes straight to the roll for a new horse; an empty record gets there inside the inheritance. At 0.998 a horse of no
  // breed carries rare genes that neither breed has, so a lost breed profile shows.
  it.each(
    ['Percheron', 'Nivernais'].flatMap(breedName => [
      [breedName, 'NULL', Prisma.DbNull],
      [breedName, 'empty', {}],
    ]),
  )(
    'a %s foal of a mare whose stored genes are %s gets the genes of a new horse of its breed',
    async (breedName, _what, colorGenotype) => {
      const foal = await foalOf(breedName, [bay, bay], 0.998, { colorGenotype });
      expect(foal.colorGenotype).toEqual(pairsPickedAt(breeds.get(breedName).breedGeneticProfile, 0.998));
      expect(foal.colorGenotype).toMatchObject({ TO_Tobiano: 'to/to', O_FrameOvero: 'n/n', Cr_Cream: 'n/n' });
      if (breedName === 'Nivernais') {
        expect(foal.phenotype.colorName).toMatch(blacks);
      }
    },
    60000,
  );
});
