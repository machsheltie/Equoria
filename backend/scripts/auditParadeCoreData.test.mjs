/**
 * auditParadeCoreData (Equoria-engcr): against the real database, one good horse
 * and one horse with each kind of broken core data (plus one with all three) are
 * counted exactly as the Parade scorer's brokenCoreInputs() reads them. The
 * audit is scoped to the horses this file creates. The script must stay
 * read-only.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../packages/database/prismaClient.mjs';
import { auditParadeCoreData } from './auditParadeCoreData.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `paradeCoreAudit${Date.now()}`;
const ids = {};
let breed;

const goodConformation = () => ({
  head: 70,
  neck: 70,
  shoulders: 70,
  back: 70,
  legs: 70,
  hooves: 70,
  topline: 70,
  hindquarters: 70,
  overallConformation: 70,
});
const goodGaits = () => ({ walk: 60, trot: 60, canter: 60, gallop: 60 });

async function horseWith(label, { temperament, conformationScores, gaitScores }) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}${label}`,
      sex: 'Mare',
      age: 4,
      breedId: breed.id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
      temperament,
      conformationScores,
      gaitScores,
    }),
  });
  ids[label] = horse.id;
}

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan USA" is missing; run npm run seed:breeds.');
  }
  await horseWith('good', { temperament: 'Calm', conformationScores: goodConformation(), gaitScores: goodGaits() });
  await horseWith('badTemperament', {
    temperament: 'Moody',
    conformationScores: goodConformation(),
    gaitScores: goodGaits(),
  });
  await horseWith('nullConformation', { temperament: 'Calm', conformationScores: null, gaitScores: goodGaits() });
  await horseWith('missingGaits', { temperament: 'Calm', conformationScores: goodConformation(), gaitScores: {} });
  await horseWith('allBroken', { temperament: 'Moody', conformationScores: null, gaitScores: {} });
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
  // Memory guard (CLAUDE.md test budget): fail loudly well before the laptop does.
  expect(process.memoryUsage().rss).toBeLessThan(1.5 * 1024 * 1024 * 1024);
});

describe('auditParadeCoreData', () => {
  it('counts each kind of broken core data and leaves the good horse out', async () => {
    const result = await auditParadeCoreData({ where: { id: { in: Object.values(ids) } } });

    expect(result.horsesChecked).toBe(5);
    expect(result.horsesWithProblems).toBe(4);
    expect(result.byProblem.temperament.count).toBe(2);
    expect(result.byProblem.conformation.count).toBe(2);
    expect(result.byProblem.gaits.count).toBe(2);
    expect(result.byProblem.temperament.sampleHorseIds).toEqual(
      expect.arrayContaining([ids.badTemperament, ids.allBroken]),
    );
    expect(result.byProblem.conformation.sampleHorseIds).toEqual(
      expect.arrayContaining([ids.nullConformation, ids.allBroken]),
    );
    expect(result.byProblem.gaits.sampleHorseIds).toEqual(expect.arrayContaining([ids.missingGaits, ids.allBroken]));
    const flagged = [
      ...result.byProblem.temperament.sampleHorseIds,
      ...result.byProblem.conformation.sampleHorseIds,
      ...result.byProblem.gaits.sampleHorseIds,
    ];
    expect(flagged).not.toContain(ids.good);
  });

  it('caps example ids at 10 per problem', async () => {
    const result = await auditParadeCoreData({ where: { id: { in: Object.values(ids) } } });
    for (const kind of ['conformation', 'gaits', 'temperament']) {
      expect(result.byProblem[kind].sampleHorseIds.length).toBeLessThanOrEqual(10);
    }
  });

  it('contains no write call', () => {
    const source = readFileSync(new URL('./auditParadeCoreData.mjs', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\.(create|update|updateMany|delete|deleteMany|upsert|createMany)\s*\(/);
    expect(source).not.toMatch(/\$executeRaw|\$executeRawUnsafe/);
  });
});
