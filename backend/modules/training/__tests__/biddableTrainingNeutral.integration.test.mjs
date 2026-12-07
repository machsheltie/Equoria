/**
 * INTEGRATION TEST: Biddable does nothing in training (Equoria-hvvt5)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): Biddable's only effect is +3% to a ridden-show
 * score where the temperament matrix marks Willing as Positive. It must not restore any
 * training cooldown or training percentage: an active Biddable horse trains for the same
 * flat +5 and waits the same seven days as a horse with no trait, and no stat moves.
 *
 * Real train path, real DB, scoped fixtures.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';
import { randomBytes } from 'node:crypto';
import { assignTestTrainer, cleanupTestTrainers } from '../../../tests/helpers/assignTrainer.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

afterAll(() => cleanupTestTrainers(), 60000);

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../../.env.test') });

const { default: prisma } = await import(join(__dirname, '../../../../packages/database/prismaClient.mjs'));
const { createTestHorse, cleanupTestHorses } = await import(
  join(__dirname, '../../../__tests__/helpers/createTestHorse.mjs')
);
const { trainHorse } = await import(join(__dirname, '../controllers/trainingController.mjs'));

const SUFFIX = randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;
const statKeys = [
  'speed',
  'stamina',
  'agility',
  'balance',
  'precision',
  'intelligence',
  'boldness',
  'flexibility',
  'obedience',
  'focus',
];

describe('INTEGRATION: Biddable leaves training gain, cooldown and stats alone (Equoria-hvvt5)', () => {
  const createdHorseIds = [];
  let testUser;
  const breedIds = [];
  let breed;

  beforeAll(async () => {
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `testfixture-hvvt5-${SUFFIX}@example.com`,
        username: `tfhvvt5${SUFFIX}`,
        firstName: 'Biddable',
        lastName: 'Training',
        password: 'hashedpassword',
        money: 1000,
        level: 1,
        xp: 0,
        settings: { theme: 'light' },
      },
    });
    breed = await prisma.breed.findFirst();
    if (!breed) {
      breed = await prisma.breed.create({
        data: { name: `TestFixture-hvvt5-breed-${SUFFIX}`, description: 'biddable training breed' },
      });
      breedIds.push(breed.id);
    }
  });

  afterAll(async () => {
    await prisma.trainingLog.deleteMany({ where: { horseId: { in: createdHorseIds } } });
    await prisma.horseXpEvent.deleteMany({ where: { horseId: { in: createdHorseIds } } });
    await cleanupTestHorses(prisma, createdHorseIds);
    await prisma.xpEvent.deleteMany({ where: { userId: testUser.id } });
    await prisma.user.deleteMany({ where: { id: testUser.id } });
    // Only a breed this file created (by id); a pre-existing breed is never touched.
    await prisma.breed.deleteMany({ where: { id: { in: breedIds } } });
  });

  async function trainOnce(label, positiveTraits) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-hvvt5-${label}-${SUFFIX}`,
        age: 5,
        breedId: breed.id,
        userId: testUser.id,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(5),
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        trainingCooldown: null,
        disciplineScores: {},
        epigeneticModifiers: { positive: positiveTraits, negative: [], hidden: [], dormant: [] },
      },
      createdHorseIds,
    );
    await assignTestTrainer(horse);
    const statSelect = Object.fromEntries(statKeys.map(k => [k, true]));
    const statsBefore = await prisma.horse.findUnique({ where: { id: horse.id }, select: statSelect });
    const before = Date.now();
    const result = await trainHorse(horse.id, 'Dressage');
    expect(result.success).toBe(true);
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { trainingCooldown: true, disciplineScores: true, ...statSelect },
    });
    const statsAfter = Object.fromEntries(statKeys.map(k => [k, row[k]]));
    return {
      cooldownDays: (row.trainingCooldown.getTime() - before) / dayMs,
      dressageGain: row.disciplineScores.Dressage,
      statsChanged: statKeys.filter(k => statsAfter[k] !== statsBefore[k]),
    };
  }

  it('an active Biddable horse trains exactly like a horse with no trait', async () => {
    const plain = await trainOnce('plain', []);
    const biddable = await trainOnce('biddable', ['biddable']);
    expect(plain.dressageGain).toBe(5);
    expect(biddable.dressageGain).toBe(plain.dressageGain);
    expect(plain.cooldownDays).toBeGreaterThan(6.9);
    expect(plain.cooldownDays).toBeLessThan(7.1);
    expect(biddable.cooldownDays).toBeGreaterThan(6.9);
    expect(biddable.cooldownDays).toBeLessThan(7.1);
    expect(biddable.statsChanged).toEqual(plain.statsChanged);
    expect(biddable.statsChanged).toEqual([]);
  });
});
