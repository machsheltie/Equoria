/**
 * Deliboz against the real database (Equoria-rfoye): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-rfoye; Oklahoma State University breed profile; odds are game estimates):
 *   conformation means head 70, neck 68, shoulders 72, back 76, hindquarters 74,
 *   legs 79, hooves 84, topline 74; gait means walk 78, trot 70, canter 73, gallop 77;
 *   pace (gaiting) 78, stdDev 9, default discipline Gaited (owner ruling Q-DESK-671 B, 2026-12-14; before it the
 *   breed was non-gaited with Endurance, as the bead listed Pace only as an optional tendency);
 *   temperament odds Spirited 11, Nervous 7, Calm 6, Bold 13, Steady 14, Willing 9, Independent 13,
 *   Reactive 11, Stubborn 7, Driven 6, Lazy 1, Aggressive 2 (total 100).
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
const breedName = 'Deliboz';
const conformationMeans = {
  head: 70,
  neck: 68,
  shoulders: 72,
  back: 76,
  hindquarters: 74,
  legs: 79,
  hooves: 84,
  topline: 74,
};
const gaitMeans = { walk: 78, trot: 70, canter: 73, gallop: 77 };
const paceMean = 78;
const temperamentPercents = {
  Spirited: 11,
  Nervous: 7,
  Calm: 6,
  Bold: 13,
  Steady: 14,
  Willing: 9,
  Independent: 13,
  Reactive: 11,
  Stubborn: 7,
  Driven: 6,
  Lazy: 1,
  Aggressive: 2,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Deliboz in the real database (Equoria-rfoye)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261213220000_deliboz_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Deliboz.txt'), 'utf8'),
      'Deliboz.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('stores the rare chestnut roll: E/E 0.988 and e/e 0.012 (Q-DESK-942 A, about 1 in 200 starter horses show chestnut)', () => {
    expect(row.breedGeneticProfile.allowedAlleles.E_Extension).toEqual(['E/E', 'e/e']);
    expect(row.breedGeneticProfile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.988, 'e/e': 0.012 });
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

  it('stores all eight conformation means and the four standard gait means; the breed is gaited with Pace', () => {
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
    expect(gaits.gaiting).toEqual({ mean: paceMean, stdDev: 9 });
    expect(isGaitedBreed).toBe(true);
    expect(row.breedGeneticProfile.ratingProfiles.gaitedGaitRegistry).toEqual(['Pace']);
  });

  it('rolls conformation and gaits for new horses around those means', () => {
    getBreedProfile(breedName);
    const random = seededRng(20261211);
    const conformation = [];
    const gaits = [];
    const paceScores = [];
    for (let i = 0; i < 3000; i++) {
      conformation.push(generateConformationScores(breedName, { random }));
      const gaitScores = generateGaitScores(breedName, { random });
      expect(gaitScores.gaiting.map(entry => entry.name)).toEqual(['Pace']);
      paceScores.push(gaitScores.gaiting[0].score);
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
    // Owner Q-DESK-671 B: each horse's pace varies around the mean, like every gait.
    expect(Math.abs(average(paceScores) - paceMean)).toBeLessThan(1);
    expect(new Set(paceScores).size).toBeGreaterThan(20);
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
