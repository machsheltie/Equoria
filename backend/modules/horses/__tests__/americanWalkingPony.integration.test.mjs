/**
 * American Walking Pony against the real database (Equoria-rnx83): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-rnx83; game estimates): conformation means head 77, neck 78, shoulders 74,
 *   back 75, hindquarters 75, legs 72, hooves 72, topline 76; gait means walk 84, trot 69, canter 79,
 *   gallop 62, gaiting (the Pleasure Walk and Merry Walk) 89; default discipline Gaited; temperament
 *   odds Spirited 8, Nervous 4, Calm 15, Bold 8, Steady 17, Willing 22, Independent 6, Reactive 5,
 *   Stubborn 5, Driven 7, Lazy 2, Aggressive 1 (total 100).
 * The breed is gaited (isGaitedBreed true) on the strength of the bead's extra gait: the four-beat
 * Pleasure Walk and the faster Merry Walk, registered as the canonical Flat Walk and Running Walk
 * (the registry is descriptive only; the existing gaiting score carries the 89, no new gait machinery).
 *
 * Real DB (equoria_test), real generators, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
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
const breedName = 'American Walking Pony';
const conformationMeans = {
  head: 77,
  neck: 78,
  shoulders: 74,
  back: 75,
  hindquarters: 75,
  legs: 72,
  hooves: 72,
  topline: 76,
};
const gaitMeans = { walk: 84, trot: 69, canter: 79, gallop: 62 };
const walkMean = 89;
const temperamentPercents = {
  Spirited: 8,
  Nervous: 4,
  Calm: 15,
  Bold: 8,
  Steady: 17,
  Willing: 22,
  Independent: 6,
  Reactive: 5,
  Stubborn: 5,
  Driven: 7,
  Lazy: 2,
  Aggressive: 1,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('American Walking Pony in the real database (Equoria-rnx83)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261213230000_american_walking_pony_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Walking Pony.txt'), 'utf8'),
      'American Walking Pony.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('defaults to Gaited, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Gaited');
    expect(breedDefaultDiscipline(row)).toBe('Gaited');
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

  it('stores all eight conformation means and all five gait means; the breed is gaited with the Flat Walk and Running Walk at 89', () => {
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
    expect(gaits.gaiting.mean).toBe(walkMean);
    expect(isGaitedBreed).toBe(true);
    expect(row.breedGeneticProfile.ratingProfiles.gaitedGaitRegistry).toEqual(['Flat Walk', 'Running Walk']);
  });

  it('rolls conformation and gaits for new horses around those means', () => {
    getBreedProfile(breedName);
    const random = seededRng(20261211);
    const conformation = [];
    const gaits = [];
    const walkScores = [];
    for (let i = 0; i < 3000; i++) {
      conformation.push(generateConformationScores(breedName, { random }));
      const gaitScores = generateGaitScores(breedName, { random });
      expect(gaitScores.gaiting.map(entry => entry.name)).toEqual(['Flat Walk', 'Running Walk']);
      walkScores.push(gaitScores.gaiting[0].score);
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
    expect(Math.abs(average(walkScores) - walkMean)).toBeLessThan(1);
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
