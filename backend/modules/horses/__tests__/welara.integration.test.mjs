/**
 * Welara against the real database (Equoria-9t0au): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-9t0au; proposed starter estimates; the research names no extra gait, so
 * the breed is not gaited):
 *   conformation means head 83, neck 80, shoulders 79, back 77, hindquarters 78,
 *   legs 77, hooves 78, topline 80; gait means walk 79, trot 81, canter 80, gallop 74;
 *   default discipline Hunter; temperament odds Spirited 13, Nervous 4, Calm 14,
 *   Bold 10, Steady 19, Willing 20, Independent 7, Reactive 4, Stubborn 4, Driven 3,
 *   Lazy 1, Aggressive 1 (total 100). Not a gaited breed.
 *
 * Foals born through the live foaling (Equoria-fyw3w; Q-DESK-813, 969 A): the new genes of the breed are passed on, and a foal
 * of a parent without stored genes gets those of a new Welara.
 *
 * Real DB (equoria_test), real generators, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { getBreedProfile } from '../data/breedProfileLoader.mjs';
import { generateConformationScores, conformationRegions } from '../services/conformationService.mjs';
import { generateGaitScores } from '../services/gaitService.mjs';
import { generateTemperament } from '../services/temperamentService.mjs';
import { temperamentTypes } from '../data/temperamentTypes.mjs';
import {
  generateStoreStats,
  statKeys,
  starterTotalFloor,
  starterTotalCeiling,
} from '../services/horseStarterStats.mjs';
import { breedDefaultDiscipline } from '../services/birthDiscipline.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { pairsPickedAt, plainPairsOfWelara } from './welaraFallback.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Welara';
const conformationMeans = {
  head: 83,
  neck: 80,
  shoulders: 79,
  back: 77,
  hindquarters: 78,
  legs: 77,
  hooves: 78,
  topline: 80,
};
const gaitMeans = { walk: 79, trot: 81, canter: 80, gallop: 74 };
const temperamentPercents = {
  Spirited: 13,
  Nervous: 4,
  Calm: 14,
  Bold: 10,
  Steady: 19,
  Willing: 20,
  Independent: 7,
  Reactive: 4,
  Stubborn: 4,
  Driven: 3,
  Lazy: 1,
  Aggressive: 1,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Welara in the real database (Equoria-9t0au)', () => {
  let row;
  let seedProfile;
  let seedDefaultTrait;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(
        `Breed "${breedName}" is missing from equoria_test; apply the 20261215080000_welara_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Welara.txt'), 'utf8'),
      'Welara.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('defaults to Hunter, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Hunter');
    expect(breedDefaultDiscipline(row)).toBe('Hunter');
  });

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
    expect(res.body.count).toBe(res.body.data.length);
  });

  it('stores all 12 temperament percentages, totalling 100', () => {
    const weights = row.breedGeneticProfile.temperamentWeights;
    expect(weights).toEqual(temperamentPercents);
    expect(Object.keys(weights).sort()).toEqual([...temperamentTypes].sort());
    expect(Object.values(weights).reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it('stores all eight conformation means and the four standard gait means; the breed is not gaited', () => {
    const { conformation, gaits, isGaitedBreed } = row.breedGeneticProfile.ratingProfiles;
    expect(Object.fromEntries(Object.entries(conformation).map(([region, { mean }]) => [region, mean]))).toEqual(
      conformationMeans,
    );
    expect({
      walk: gaits.walk.mean,
      trot: gaits.trot.mean,
      canter: gaits.canter.mean,
      gallop: gaits.gallop.mean,
    }).toEqual(gaitMeans);
    expect(gaits.gaiting).toBeNull();
    expect(isGaitedBreed).toBe(false);
  });

  it('rolls conformation and gaits for new horses around those means', () => {
    getBreedProfile(breedName);
    const random = seededRng(20261211);
    const conformation = [];
    const gaits = [];
    for (let i = 0; i < 3000; i++) {
      conformation.push(generateConformationScores(breedName, { random }));
      const gaitScores = generateGaitScores(breedName, { random });
      expect(gaitScores.gaiting).toBeNull();
      gaits.push(gaitScores);
    }
    for (const region of conformationRegions.filter(name => name !== 'overallConformation')) {
      expect([
        region,
        Math.abs(average(conformation.map(scores => scores[region])) - conformationMeans[region]) < 1,
      ]).toEqual([region, true]);
    }
    for (const [gait, mean] of Object.entries(gaitMeans)) {
      expect([gait, Math.abs(average(gaits.map(scores => scores[gait])) - mean) < 1]).toEqual([gait, true]);
    }
  });

  it('assigns only real temperaments to new horses', () => {
    for (let i = 0; i < 300; i++) {
      expect(temperamentTypes).toContain(generateTemperament(breedName));
    }
  });

  it('gives a store horse of the breed ten stats of 1 to 20 with a natural total of 140 to 180', () => {
    const random = seededRng(20261212);
    for (let i = 0; i < 200; i++) {
      const stats = generateStoreStats(breedName, { random });
      expect(Object.keys(stats).sort()).toEqual([...statKeys].sort());
      const statTotal = Object.values(stats).reduce((sum, value) => sum + value, 0);
      expect(statTotal).toBeGreaterThanOrEqual(starterTotalFloor);
      expect(statTotal).toBeLessThanOrEqual(starterTotalCeiling);
      for (const value of Object.values(stats)) {
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(20);
      }
    }
  });
});

describe('Welara foals born in the real game (Equoria-fyw3w)', () => {
  const tag = randomBytes(6).toString('hex');
  const cleanup = createCleanupTracker();
  const plainGenes = {
    E_Extension: 'E/E',
    A_Agouti: 'A/A',
    Cr_Cream: 'n/n',
    D_Dun: 'nd2/nd2',
    Z_Silver: 'n/n',
    G_Gray: 'g/g',
    Rn_Roan: 'rn/rn',
    W_DominantWhite: 'w/w',
    ...plainPairsOfWelara,
    EDXW: 'n/n',
    MFSD12_Mushroom: 'N/N',
    BR1_Brindle1: 'n/n',
  };
  let breed;
  let owner;

  const genesAndLook = id =>
    prisma.horse.findUniqueOrThrow({ where: { id }, select: { colorGenotype: true, phenotype: true } });

  const parent = (sex, genes) => {
    const colorGenotype = { ...plainGenes, ...genes };
    return createHorse({
      name: `WelaraFoal ${sex} ${tag}`,
      age: 4,
      dateOfBirth: birthDateForAge(4),
      sex,
      breedId: breed.id,
      userId: owner.id,
      colorGenotype,
      phenotype: calculatePhenotype(colorGenotype),
    });
  };

  /** The saved genes and look of the foal of two such parents, every draw of the birth being `draw`. */
  async function foalOf(sireGenes, damGenes, draw, damData = {}) {
    const [sire, dam] = [await parent('Stallion', sireGenes), await parent('Mare', damGenes)];
    await prisma.horse.update({
      where: { id: dam.id },
      data: {
        inFoalSinceDate: birthDateForAge(1),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: { basic: 1 },
        ...damData,
      },
    });
    const before = [await genesAndLook(sire.id), await genesAndLook(dam.id)];
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => draw },
    });
    expect([await genesAndLook(sire.id), await genesAndLook(dam.id)]).toEqual(before);
    const mare = await prisma.horse.findUniqueOrThrow({ where: { id: dam.id } });
    expect(mare).toMatchObject({
      inFoalSinceDate: null,
      pregnancySireId: null,
      pendingFoalName: null,
      pregnancyFeedingsByTier: {},
      lastBredDate: expect.anything(),
    });
    return genesAndLook(foal.id);
  }

  beforeAll(async () => {
    breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `welarafoal-${tag}@test.invalid`,
        username: `welarafoal${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Welara',
        lastName: 'Foal',
        money: 100000,
        settings: {},
      },
    });
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  // At 0.01 a foal takes the first gene of each parent's pair.
  it.each([
    ['two dun parents', { D_Dun: 'D/nd1' }, { D_Dun: 'D/nd1' }, { D_Dun: 'D/D' }, 'Bay Dun'],
    ['two silver parents', { Z_Silver: 'Z/n' }, { Z_Silver: 'Z/n' }, { Z_Silver: 'Z/Z' }, 'Silver Bay'],
    [
      'two parents with W20',
      { W_DominantWhite: 'W20/w' },
      { W_DominantWhite: 'W20/w' },
      { W_DominantWhite: 'W20/W20' },
      null,
    ],
    // Two W3 are never born (q430).
    [
      'two white parents',
      { W_DominantWhite: 'W3/w' },
      { W_DominantWhite: 'W3/w' },
      { W_DominantWhite: 'W3/w' },
      'Dominant White',
    ],
    [
      'a white parent and one with W20',
      { W_DominantWhite: 'W3/w' },
      { W_DominantWhite: 'W20/w' },
      { W_DominantWhite: 'W3/W20' },
      'Dominant White',
    ],
    ['two parents without the new genes', {}, {}, {}, null],
  ])(
    'a foal of %s has their genes',
    async (_who, sire, dam, genes, colorName) => {
      const foal = await foalOf(sire, dam, 0.01);
      expect(foal.colorGenotype).toEqual({ ...plainGenes, ...genes });
      if (colorName) {
        expect(foal.phenotype.colorName).toBe(colorName);
      }
    },
    60000,
  );

  // NULL goes straight to the roll for a new horse; an empty record gets there inside the inheritance.
  it.each([
    ['NULL', Prisma.DbNull],
    ['empty', {}],
  ])(
    'a foal of a mare whose stored genes are %s gets the genes of a new Welara',
    async (_what, colorGenotype) => {
      const foal = await foalOf({}, {}, 0.998, { colorGenotype });
      expect(foal.colorGenotype).toEqual(pairsPickedAt(breed.breedGeneticProfile, 0.998));
      expect(foal.colorGenotype).toMatchObject(plainPairsOfWelara);
    },
    60000,
  );
});
