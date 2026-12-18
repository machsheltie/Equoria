/**
 * Karelian pony against the real database (Equoria-ghr7l): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-ghr7l; the odds are game estimates):
 *   conformation means head 66, neck 66, shoulders 66, back 75, hindquarters 74,
 *   legs 79, hooves 82, topline 70; gait means walk 80, trot 73, canter 63, gallop 59;
 *   best discipline Pleasure Driving; temperament odds Spirited 6, Nervous 3, Calm 15,
 *   Bold 12, Steady 22, Willing 16, Independent 14, Reactive 4, Stubborn 5, Driven 2,
 *   Lazy 1, Aggressive 0 (total 100). Not a gaited breed; no extra gait.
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
const breedName = 'Karelian pony';
// Copied from backend/data/breedStarterStats.json as it stood when the breed was added, so a copied or
// misassigned distribution fails here even though it would still be 10 valid stats of 1 to 20.
// Old contract: 12 stats (with boldness and endurance), std 3, total 200. New ruling (Q-DESK-948 A): the
// approved ten-stat profile of this breed, std 4.4, natural total about 160.
const expectedStarterStats = {
  precision: { mean: 14.7, std: 4.4 },
  strength: { mean: 16.7, std: 4.4 },
  speed: { mean: 14.7, std: 4.4 },
  agility: { mean: 15.7, std: 4.4 },
  intelligence: { mean: 15.7, std: 4.4 },
  stamina: { mean: 17.7, std: 4.4 },
  balance: { mean: 16.7, std: 4.4 },
  flexibility: { mean: 14.7, std: 4.4 },
  obedience: { mean: 17.7, std: 4.4 },
  focus: { mean: 15.7, std: 4.4 },
};
const conformationMeans = {
  head: 66,
  neck: 66,
  shoulders: 66,
  back: 75,
  hindquarters: 74,
  legs: 79,
  hooves: 82,
  topline: 70,
};
const gaitMeans = { walk: 80, trot: 73, canter: 63, gallop: 59 };
const temperamentPercents = {
  Spirited: 6,
  Nervous: 3,
  Calm: 15,
  Bold: 12,
  Steady: 22,
  Willing: 16,
  Independent: 14,
  Reactive: 4,
  Stubborn: 5,
  Driven: 2,
  Lazy: 1,
  Aggressive: 0,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Karelian pony in the real database (Equoria-ghr7l)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261216070000_karelian_pony_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Karelian pony.txt'), 'utf8'),
      'Karelian pony.txt',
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
