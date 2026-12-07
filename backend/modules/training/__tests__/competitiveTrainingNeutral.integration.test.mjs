/**
 * INTEGRATION TEST: Competitive does nothing in training (Equoria-8fvwf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): Competitive's only effect is +3% to a ridden-show
 * score when the horse's assigned rider is Competitive. Training is not a show, and a
 * trainer's personality never pairs with it: an active Competitive horse trained by a
 * Competitive trainer gains the same flat +5 and waits the same seven days as a horse with
 * no trait, and no stat moves.
 *
 * Real train path, real DB, scoped fixtures: every row this file creates (user, breed if it
 * had to make one, horses, trainers, logs, XP events) is removed by id afterwards.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { trainHorse } from '../controllers/trainingController.mjs';

const suffix = randomBytes(6).toString('hex');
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

describe('INTEGRATION: Competitive leaves training gain, cooldown and stats alone (Equoria-8fvwf)', () => {
  const cleanup = createCleanupTracker();
  const createdHorseIds = [];
  const trainerIds = [];
  const breedIds = [];
  let testUser;
  let breed;

  beforeAll(async () => {
    // Callbacks run in registration order: logs and XP of the horses, the horses, their
    // trainers, then the user and any breed this file made.
    cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: createdHorseIds } } }), 'trainingLog');
    cleanup.add(() => prisma.horseXpEvent.deleteMany({ where: { horseId: { in: createdHorseIds } } }), 'horseXpEvent');
    cleanup.add(() => cleanupTestHorses(prisma, createdHorseIds), 'horse');
    cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainer');
    cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: testUser.id } }), 'xpEvent');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUser.id } }), 'user');
    cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breed');
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `testfixture-8fvwf-${suffix}@example.com`,
        username: `tf8fvwf${suffix}`,
        firstName: 'Competitive',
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
        data: { name: `TestFixture-8fvwf-breed-${suffix}`, description: 'competitive training breed' },
      });
      breedIds.push(breed.id);
    }
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  async function trainOnce(label, positiveTraits) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-8fvwf-${label}-${suffix}`,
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
    // A Competitive trainer (a real trainer personality), at no fee.
    const trainer = await prisma.trainer.create({
      data: {
        firstName: 'TestFixture',
        lastName: `8fvwf-${label}-${suffix}`,
        personality: 'competitive',
        skillLevel: 'novice',
        speciality: 'Show Jumping',
        sessionRate: 0,
        bio: 'fixture trainer',
      },
    });
    trainerIds.push(trainer.id);
    await prisma.trainerAssignment.create({ data: { trainerId: trainer.id, horseId: horse.id } });

    const statSelect = Object.fromEntries(statKeys.map(k => [k, true]));
    const statsBefore = await prisma.horse.findUnique({ where: { id: horse.id }, select: statSelect });
    const before = Date.now();
    const result = await trainHorse(horse.id, 'Show Jumping');
    expect(result.success).toBe(true);
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { trainingCooldown: true, disciplineScores: true, ...statSelect },
    });
    const statsAfter = Object.fromEntries(statKeys.map(k => [k, row[k]]));
    return {
      cooldownDays: (row.trainingCooldown.getTime() - before) / dayMs,
      gain: row.disciplineScores['Show Jumping'],
      statsChanged: statKeys.filter(k => statsAfter[k] !== statsBefore[k]),
    };
  }

  it('an active Competitive horse with a Competitive trainer trains exactly like a horse with no trait', async () => {
    const plain = await trainOnce('plain', []);
    const competitive = await trainOnce('competitive', ['competitive']);
    expect(plain.gain).toBe(5);
    expect(competitive.gain).toBe(plain.gain);
    expect(plain.cooldownDays).toBeGreaterThan(6.9);
    expect(plain.cooldownDays).toBeLessThan(7.1);
    expect(competitive.cooldownDays).toBeGreaterThan(6.9);
    expect(competitive.cooldownDays).toBeLessThan(7.1);
    expect(competitive.statsChanged).toEqual(plain.statsChanged);
    expect(competitive.statsChanged).toEqual([]);
  }, 60000);
});
