/**
 * American Cream Draft foals born in the real game are Gold Champagne or Gold Cream Champagne (Equoria-ivxf3; owner ruling
 * 2026-12-30, chat-1230-cream-draft). Real database, the real foaling service and the real creation service, no mocks.
 *
 * 81 births: each pair of Cream genotypes with each pair of Champagne genotypes, and the pairs of base genotypes turned
 * so that each meets every Cream pair and every Champagne pair once. americanCreamDraftFoalColors.test.mjs breeds all 729.
 * Owned horses keep their genes and looks: the parents are read again after the births.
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

const breedName = 'American Cream Draft';
const pictures = {
  'Gold Champagne': '/images/breeds/americanCreamDraft/goldchampagne.webp',
  'Gold Cream Champagne': '/images/breeds/americanCreamDraft/goldcreamchampagne.webp',
};
const plainGenes = {
  A_Agouti: 'A/a',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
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
const twoOf = pairs => pairs.flatMap(sire => pairs.map(dam => [sire, dam]));
const basePairs = twoOf(['E/E', 'E/e', 'e/e']);
const creamPairs = twoOf(['n/n', 'Cr/n', 'Cr/Cr']);
const champagnePairs = twoOf(['n/n', 'Ch/n', 'Ch/Ch']);

const tag = randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
let breed;
let owner;

function parent(sex, base, cream, champagne) {
  const colorGenotype = { ...plainGenes, E_Extension: base, Cr_Cream: cream, Ch_Champagne: champagne };
  return createHorse({
    name: `CreamFoal ${sex} ${tag}`,
    age: 4,
    dateOfBirth: birthDateForAge(4),
    sex,
    breedId: breed.id,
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

/** Null when the foal has a color of the breed and that color's picture; what is wrong otherwise. */
const faultOf = ({ breedId, phenotype, imageUrl }) => {
  const right = breedId === breed.id && pictures[phenotype.colorName] === imageUrl;
  return right ? null : [phenotype.colorName, imageUrl];
};

beforeAll(async () => {
  breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `creamfoal-${tag}@test.invalid`,
      username: `creamfoal${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Cream',
      lastName: 'Foal',
      money: 100000,
      settings: {},
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('American Cream Draft foals in the real game (Equoria-ivxf3)', () => {
  it('the database row is the seed file', () => {
    expect(breed.breedGeneticProfile).toEqual(readBreed(breedName).profile);
  });

  it('every foal of 81 pairs has a color of the breed and its picture, and no parent changes', async () => {
    const faults = [];
    for (const [i, cream] of creamPairs.entries()) {
      for (const [j, champagne] of champagnePairs.entries()) {
        const base = basePairs[(i + j) % basePairs.length];
        const sire = await parent('Stallion', base[0], cream[0], champagne[0]);
        const dam = await parent('Mare', base[1], cream[1], champagne[1]);
        const before = [await coatOf(sire.id), await coatOf(dam.id)];
        await prisma.horse.update({
          where: { id: dam.id },
          data: { inFoalSinceDate: birthDateForAge(1), pregnancySireId: sire.id, pregnancyFeedingsByTier: {} },
        });
        const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: { userId: owner.id } });
        const fault = faultOf(await coatOf(foal.id));
        if (fault) {
          faults.push([base, cream, champagne, fault].flat().join(' '));
        }
        expect([await coatOf(sire.id), await coatOf(dam.id)]).toEqual(before);
      }
    }
    expect(faults).toEqual([]);
  }, 240000);

  it('a horse made from two named parents keeps the rule, also when neither can give an allowed pair', async () => {
    for (const [base, cream, champagne] of [
      ['E/E', 'Cr/Cr', 'n/n'],
      ['E/e', 'Cr/n', 'Ch/n'],
    ]) {
      const sire = await parent('Stallion', base, cream, champagne);
      const dam = await parent('Mare', base, cream, champagne);
      for (let i = 0; i < 5; i++) {
        const { status, body } = await createHorseFromRequest(
          { name: `CreamBorn ${i} ${tag}`, breedId: breed.id, age: 0, sex: 'Filly', sireId: sire.id, damId: dam.id },
          owner.id,
        );
        expect([status, body.message]).toEqual([201, body.message]);
        expect(faultOf(await coatOf(body.data.id))).toBeNull();
      }
    }
  }, 120000);
});
// Named for one wide run, never to land (Equoria-dklvd.2).
