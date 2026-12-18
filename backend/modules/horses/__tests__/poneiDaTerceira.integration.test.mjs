/**
 * Pónei da Terceira against the real database (Equoria-uzsr7): one breed data set.
 * The database row is the seed file; the breed appears in the public breed list
 * the player picks from; and new horses of the breed roll their temperament,
 * conformation, gaits and starter stats from that profile.
 *
 * Targets (bd Equoria-uzsr7; Azorean Terceira pony; odds are game estimates):
 *   conformation means head 75, neck 75, shoulders 76, back 76, hindquarters 77,
 *   legs 78, hooves 81, topline 77; gait means walk 80, trot 77, canter 73, gallop 73;
 *   default discipline Gymkhana; temperament odds Spirited 9, Nervous 3, Calm 22,
 *   Bold 9, Steady 23, Willing 23, Independent 5, Reactive 2, Stubborn 2, Driven 1,
 *   Lazy 1, Aggressive 0 (total 100). The breed name carries an accent (NFC). Not a gaited breed.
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
const breedName = 'Pónei da Terceira';
const conformationMeans = {
  head: 75,
  neck: 75,
  shoulders: 76,
  back: 76,
  hindquarters: 77,
  legs: 78,
  hooves: 81,
  topline: 77,
};
const gaitMeans = { walk: 80, trot: 77, canter: 73, gallop: 73 };
const temperamentPercents = {
  Spirited: 9,
  Nervous: 3,
  Calm: 22,
  Bold: 9,
  Steady: 23,
  Willing: 23,
  Independent: 5,
  Reactive: 2,
  Stubborn: 2,
  Driven: 1,
  Lazy: 1,
  Aggressive: 0,
};

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('Pónei da Terceira in the real database (Equoria-uzsr7)', () => {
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
        `Breed "${breedName}" is missing from equoria_test; apply the 20261214890000_ponei_da_terceira_breed migration.`,
      );
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Pónei da Terceira.txt'), 'utf8'),
      'Pónei da Terceira.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
    await invalidateCachePattern('breeds:*');
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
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

  it('keeps the accented name in one NFC spelling that every lookup resolves (profile, stats, public list)', async () => {
    expect(breedName).toBe(breedName.normalize('NFC'));
    expect(row.name).toBe('P\u00f3nei da Terceira');
    expect(getBreedProfile(breedName)).toBeTruthy();
    expect(Object.keys(generateStoreStats(breedName, { random: seededRng(7) })).sort()).toEqual([...statKeys].sort());
    // no other breed folds to the same name once accents and case are removed (near-duplicate guard)
    const fold = name =>
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const all = await prisma.breed.findMany({ select: { name: true } });
    expect(all.filter(breed => fold(breed.name) === fold(breedName)).map(breed => breed.name)).toEqual([breedName]);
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
