/**
 * Argentine Polo Pony against the real database (Equoria-aylkq): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-aylkq; game estimates): conformation means head 73, neck 75, shoulders 82,
 *   back 77, hindquarters 87, legs 82, hooves 77, topline 81; gait means walk 69, trot 74, canter 89,
 *   gallop 92; default discipline Polo; temperament odds Spirited 15, Nervous 4, Calm 5,
 *   Bold 19, Steady 8, Willing 15, Independent 5, Reactive 8, Stubborn 4, Driven 15, Lazy 1,
 *   Aggressive 1 (total 100). Not a gaited breed.
 *
 * Real DB (equoria_test), real generators, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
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

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Argentine Polo Pony';
// Equoria-p7xtq (Q-DESK-747, Q-DESK-681 A): data-only migration that adds one-copy roan at 1 in 200.
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217810000_argentine_polo_pony_rare_roan',
    'migration.sql',
  ),
  'utf8',
);
const conformationMeans = {
  head: 73,
  neck: 75,
  shoulders: 82,
  back: 77,
  hindquarters: 87,
  legs: 82,
  hooves: 77,
  topline: 81,
};
const gaitMeans = { walk: 69, trot: 74, canter: 89, gallop: 92 };
const temperamentPercents = {
  Spirited: 15,
  Nervous: 4,
  Calm: 5,
  Bold: 19,
  Steady: 8,
  Willing: 15,
  Independent: 5,
  Reactive: 8,
  Stubborn: 4,
  Driven: 15,
  Lazy: 1,
  Aggressive: 1,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Argentine Polo Pony in the real database (Equoria-aylkq)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261213040000_argentine_polo_pony_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Argentine Polo Pony.txt'), 'utf8'),
      'Argentine Polo Pony.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('defaults to Polo, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Polo');
    expect(breedDefaultDiscipline(row)).toBe('Polo');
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

  it('stores one-copy roan at 1 in 200 and leaves the other white and dilution loci single', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.995, 'Rn/rn': 0.005 });
    for (const locus of [
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'SB1_Sabino1',
      'W_DominantWhite',
      'Cr_Cream',
    ]) {
      expect(allowedAlleles[locus]).toHaveLength(1);
    }
  });

  it('replays the roan migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    const prior = JSON.parse(JSON.stringify(seedProfile));
    prior.allowedAlleles.Rn_Roan = ['rn/rn'];
    prior.alleleWeights.Rn_Roan = { 'rn/rn': 1.0 };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(prior)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: seedProfile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });
});
