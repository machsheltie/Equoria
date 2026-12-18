/**
 * Cheval Lorrain against the real database (Equoria-ny7t1): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-ny7t1; game estimates): conformation means head 57, neck 62, shoulders 65,
 *   back 72, hindquarters 74, legs 80, hooves 82, topline 68; gait means walk 76, trot 67, canter 59,
 *   gallop 55; default discipline Pleasure Driving; temperament odds Spirited 5, Nervous 3, Calm 15,
 *   Bold 8, Steady 25, Willing 16, Independent 13, Reactive 3, Stubborn 7, Driven 2, Lazy 2,
 *   Aggressive 1 (total 100). Not a gaited breed; no extra gait.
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
const breedName = 'Cheval Lorrain';
// Copied from backend/data/breedStarterStats.json as it stood when the breed was added, so a copied or
// misassigned distribution fails here even though it would still be 10 valid stats of 1 to 20.
// Old contract: 12 stats (with boldness and endurance), std 3, total 200. New ruling (Q-DESK-948 A): the
// approved ten-stat profile of this breed, std 4.4, natural total about 160.
const expectedStarterStats = {
  precision: { mean: 15.5, std: 4.4 },
  strength: { mean: 18.49, std: 4.4 },
  speed: { mean: 11.5, std: 4.4 },
  agility: { mean: 14.5, std: 4.4 },
  intelligence: { mean: 16.5, std: 4.4 },
  stamina: { mean: 18.49, std: 4.4 },
  balance: { mean: 15.5, std: 4.4 },
  flexibility: { mean: 14.5, std: 4.4 },
  obedience: { mean: 18.49, std: 4.4 },
  focus: { mean: 16.5, std: 4.4 },
};
const conformationMeans = {
  head: 57,
  neck: 62,
  shoulders: 65,
  back: 72,
  hindquarters: 74,
  legs: 80,
  hooves: 82,
  topline: 68,
};
const gaitMeans = { walk: 76, trot: 67, canter: 59, gallop: 55 };
const temperamentPercents = {
  Spirited: 5,
  Nervous: 3,
  Calm: 15,
  Bold: 8,
  Steady: 25,
  Willing: 16,
  Independent: 13,
  Reactive: 3,
  Stubborn: 7,
  Driven: 2,
  Lazy: 2,
  Aggressive: 1,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Cheval Lorrain in the real database (Equoria-ny7t1)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261216090000_cheval_lorrain_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Cheval Lorrain.txt'), 'utf8'),
      'Cheval Lorrain.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('defaults to Pleasure Driving, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Pleasure Driving');
    expect(breedDefaultDiscipline(row)).toBe('Pleasure Driving');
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

  it('keeps its own starter-stat entry in the breed data file, stat by stat', () => {
    const starterStats = JSON.parse(
      readFileSync(join(here, '..', '..', '..', 'data', 'breedStarterStats.json'), 'utf8'),
    );
    expect(starterStats[breedName]).toEqual(expectedStarterStats);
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
