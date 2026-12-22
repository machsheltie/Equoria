/**
 * Paso Fino (the Puerto Rican Paso Fino, Q-DESK-673 A) against the real database (Equoria-hnino): one breed data
 * set. The database row is the seed file; migration 20261217520000 turns the prior row into the seed, run twice.
 * New horses of the breed roll conformation, gaits and temperament from that profile.
 * Real DB (equoria_test or its private lane), no mocks.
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
import { breedDefaultDiscipline } from '../services/birthDiscipline.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Paso Fino';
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
    '20261217520000_paso_fino_puerto_rican_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Paso Fino.txt'), 'utf8'),
  'Paso Fino.txt',
);

const conformationMeans = {
  head: 80,
  neck: 81,
  shoulders: 79,
  back: 78,
  hindquarters: 80,
  legs: 81,
  hooves: 80,
  topline: 81,
};
const gaitMeans = { walk: 82, trot: 64, canter: 71, gallop: 71 };
const gaitingMean = 93;

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 };
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.25,
    'A/a': 0.36,
    'A/A': 0.192,
    'A/At': 0.096,
    'At/At': 0.012,
    'At/a': 0.09,
  };
  previous.alleleWeights.G_Gray = { 'g/g': 0.9, 'G/g': 0.1 };
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.97, 'Rn/rn': 0.03 };
  previous.allowedAlleles.D_Dun = ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'];
  previous.alleleWeights.D_Dun = { 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 541, status: 'derived' };
  const means = {
    conformation: { head: 80, neck: 84, shoulders: 82, back: 80, hindquarters: 80, legs: 82, hooves: 84, topline: 76 },
    gaits: { walk: 80, trot: 58, canter: 74, gallop: 62, gaiting: 86 },
  };
  for (const group of ['conformation', 'gaits']) {
    for (const [key, mean] of Object.entries(means[group])) {
      previous.ratingProfiles[group][key].mean = mean;
    }
  }
  previous.temperamentWeights = {
    Spirited: 18,
    Nervous: 5,
    Calm: 10,
    Bold: 12,
    Steady: 14,
    Willing: 12,
    Independent: 6,
    Reactive: 5,
    Stubborn: 4,
    Driven: 12,
    Lazy: 1,
    Aggressive: 1,
  };
  return previous;
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.28, 'A/a': 0.3456, 'A/A': 0.18432, 'A/At': 0.09216, 'At/At': 0.01152, 'At/a': 0.0864 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 544, status: 'derived' },
  },
};

describe('Paso Fino in the real database (Equoria-hnino)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
    await invalidateCachePattern('breeds:*');
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('defaults to Gaited, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Gaited');
    expect(breedDefaultDiscipline(row)).toBe('Gaited');
  });

  it('stores the stepped colors: gray 13, roan 2, the bay-black mean 544', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.13 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.98, 'Rn/rn': 0.02 });
    expect(alleleWeights.E_Extension['e/e']).toBe(0.32);
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.28);
    expect(appearanceTendencyMeans.bayBlackDistribution.value).toBe(542);
  });

  it('stores all 12 temperament percentages, totalling 100, and the research means', () => {
    const weights = row.breedGeneticProfile.temperamentWeights;
    expect(Object.keys(weights).sort()).toEqual([...temperamentTypes].sort());
    expect(Object.values(weights).reduce((sum, value) => sum + value, 0)).toBe(100);
    expect(weights.Willing).toBe(18);
    expect(weights.Driven).toBe(6);
    expect(weights.Lazy).toBe(0);
    const { conformation, gaits, isGaitedBreed, gaitedGaitRegistry } = row.breedGeneticProfile.ratingProfiles;
    expect(Object.fromEntries(Object.entries(conformation).map(([region, { mean }]) => [region, mean]))).toEqual(
      conformationMeans,
    );
    expect({
      walk: gaits.walk.mean,
      trot: gaits.trot.mean,
      canter: gaits.canter.mean,
      gallop: gaits.gallop.mean,
    }).toEqual(gaitMeans);
    expect(gaits.gaiting.mean).toBe(gaitingMean);
    expect(isGaitedBreed).toBe(true);
    expect(gaitedGaitRegistry).toEqual(['Fino', 'Corto', 'Largo']);
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        // This migration predates Q-DESK-756 C (Equoria-lzmqh), which removed the D allele later: expect the seed
        // with the dun locus as this migration left it.
        const atThisMigration = JSON.parse(JSON.stringify(replayed));
        atThisMigration.allowedAlleles.D_Dun = priorProfile().allowedAlleles.D_Dun;
        atThisMigration.alleleWeights.D_Dun = priorProfile().alleleWeights.D_Dun;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: atThisMigration },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, appearanceTendencyMeans: null, ratingProfiles: null, temperamentWeights: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(replayed.alleleWeights.G_Gray);
      expect(result.breedGeneticProfile.temperamentWeights).toEqual(replayed.temperamentWeights);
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

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });

  it('rolls conformation, gaits and temperament for new horses around the new means', () => {
    getBreedProfile(breedName);
    const random = seededRng(20261218);
    const conformation = [];
    const gaits = [];
    const gaitingScores = [];
    for (let i = 0; i < 3000; i++) {
      conformation.push(generateConformationScores(breedName, { random }));
      const gaitScores = generateGaitScores(breedName, { random });
      expect(gaitScores.gaiting.map(entry => entry.name)).toEqual(['Fino', 'Corto', 'Largo']);
      gaitingScores.push(average(gaitScores.gaiting.map(entry => entry.score)));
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
    expect(Math.abs(average(gaitingScores) - gaitingMean)).toBeLessThan(1);
    for (let i = 0; i < 300; i++) {
      expect(temperamentTypes).toContain(generateTemperament(breedName));
    }
  });
});
