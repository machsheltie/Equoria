/**
 * Venezuelan Criollo horse against the real database (Equoria-89nld): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-89nld; the odds are game estimates):
 *   conformation means head 71, neck 73, shoulders 73, back 76, hindquarters 78,
 *   legs 78, hooves 83, topline 77; gait means walk 83, trot 76, canter 73, gallop 75;
 *   best discipline Endurance; temperament odds Spirited 8, Nervous 3, Calm 13,
 *   Bold 13, Steady 23, Willing 17, Independent 12, Reactive 4, Stubborn 4, Driven 1,
 *   Lazy 1, Aggressive 1 (total 100). Not a gaited breed; no extra gait.
 *
 * Equoria-5exib (Cream on 1 in 200, rabicano 0): migration 20261222720000 turns the prior row into the seed row, run
 * twice, and touches no other breed.
 *
 * Real DB (equoria_test or its private lane), real generators, seeded RNG, no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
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
const breedName = 'Venezuelan Criollo horse';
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
    '20261222720000_venezuelan_criollo_horse_cream_rabicano',
    'migration.sql',
  ),
  'utf8',
  // The file wraps itself in BEGIN/COMMIT; the test's own transaction replaces that.
).replace(/^\s*(BEGIN|COMMIT);\s*$/gm, '');
const conformationMeans = {
  head: 71,
  neck: 73,
  shoulders: 73,
  back: 76,
  hindquarters: 78,
  legs: 78,
  hooves: 83,
  topline: 77,
};
const gaitMeans = { walk: 83, trot: 76, canter: 73, gallop: 75 };
const temperamentPercents = {
  Spirited: 8,
  Nervous: 3,
  Calm: 13,
  Bold: 13,
  Steady: 23,
  Willing: 17,
  Independent: 12,
  Reactive: 4,
  Stubborn: 4,
  Driven: 1,
  Lazy: 1,
  Aggressive: 1,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Venezuelan Criollo horse in the real database (Equoria-89nld, Equoria-5exib)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261215060000_venezuelan_criollo_horse_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Venezuelan Criollo horse.txt'), 'utf8'),
      'Venezuelan Criollo horse.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('replays the migration twice on the old row, reaches the seed of its time and leaves other rows alone', async () => {
    // The row as Equoria-89nld left it: no Cream, rabicano 0.05, no cream shade tables.
    const prior = JSON.parse(JSON.stringify(seedProfile));
    prior.allowedAlleles.Cr_Cream = ['n/n'];
    prior.alleleWeights.Cr_Cream = { 'n/n': 1 };
    prior.booleanModifiersPrevalence.rabicano = 0.05;
    for (const coat of [
      'Palomino',
      'Buckskin',
      'Smoky Black',
      'Dunalino',
      'Dunskin',
      'Smoky Grulla',
      'Seal Brown Dunskin',
    ]) {
      delete prior.shadeBias[coat];
    }
    // Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this
    // migration leaves today's breed file. New contract: a later migration gave these four all their shades.
    // Two Creams came later (Equoria-dklvd): this migration writes one copy at most.
    const replayed = {
      ...seedProfile,
      allowedAlleles: { ...seedProfile.allowedAlleles, Cr_Cream: ['n/n', 'n/Cr'] },
      alleleWeights: { ...seedProfile.alleleWeights, Cr_Cream: { 'n/n': 0.995, 'n/Cr': 0.005 } },
      shadeBias: {
        ...seedProfile.shadeBias,
        Dunalino: { standard: 1 },
        Dunskin: { standard: 1 },
        'Smoky Grulla': { standard: 1 },
        'Seal Brown Dunskin': { standard: 1 },
      },
    };
    expect(prior).not.toEqual(seedProfile);
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(prior)}::jsonb), ('otherBreed', ${JSON.stringify(prior)}::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: prior },
        ]);
      }
    });
  });

  it('defaults to Team Penning, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Team Penning');
    expect(breedDefaultDiscipline(row)).toBe('Team Penning');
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
    const random = seededRng(20261214);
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
