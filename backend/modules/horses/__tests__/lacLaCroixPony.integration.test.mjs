/**
 * Lac La Croix Pony against the real database (Equoria-g1wmd): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-g1wmd; game estimates): conformation means head 72, neck 67, shoulders 68,
 *   back 78, hindquarters 72, legs 81, hooves 89, topline 76; gait means walk 81, trot 78, canter 68,
 *   gallop 63; default discipline Gymkhana; temperament odds Spirited 6, Nervous 3, Calm 15,
 *   Bold 12, Steady 21, Willing 19, Independent 12, Reactive 4, Stubborn 4, Driven 3, Lazy 1,
 *   Aggressive 0 (total 100). Not a gaited breed (a flowing trot is not an extra gait).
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
const breedName = 'Lac La Croix Pony';
const conformationMeans = {
  head: 72,
  neck: 67,
  shoulders: 68,
  back: 78,
  hindquarters: 72,
  legs: 81,
  hooves: 89,
  topline: 76,
};
const gaitMeans = { walk: 81, trot: 78, canter: 68, gallop: 63 };
const temperamentPercents = {
  Spirited: 6,
  Nervous: 3,
  Calm: 15,
  Bold: 12,
  Steady: 21,
  Willing: 19,
  Independent: 12,
  Reactive: 4,
  Stubborn: 4,
  Driven: 3,
  Lazy: 1,
  Aggressive: 0,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Lac La Croix Pony in the real database (Equoria-g1wmd)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261213120000_lac_la_croix_pony_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Lac La Croix Pony.txt'), 'utf8'),
      'Lac La Croix Pony.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('stores the Equoria-uxim5 colour correction in the database row: no Grey, Dun 0.70 / 0.30, rabicano 0, shading and derived means unchanged', () => {
    const profile = row.breedGeneticProfile;
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.7, 'nd2/nd2': 0.3 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0 });
    expect(profile.appearanceTendencyMeans).toEqual({
      modelVersion: 1,
      bayBlackDistribution: { value: 543, status: 'derived' },
      sooty: { value: 433, status: 'derived' },
      pangare: { value: 396, status: 'derived' },
      flaxen: { value: 359, status: 'derived' },
    });
  });

  it('defaults to Gymkhana, and a new horse of the breed is born with that discipline', () => {
    expect(row.defaultTrait).toBe('Gymkhana');
    expect(breedDefaultDiscipline(row)).toBe('Gymkhana');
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
