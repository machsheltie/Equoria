/**
 * The nightly foaling job counts the MARE's show-earned breeding boost
 * (Equoria-pnm9s; the boost itself is Equoria-84pu).
 *
 * Defect: runFoalingJob selected the due mares without `breedingValueBoost` and
 * handed that row to createFoalFromPregnancy as the dam snapshot, so her boost was
 * read as 0 and every foal lost her half of the parents' average.
 *
 * Every conformation draw is fixed through the job's `conformationRng` seam. A draw
 * of 0.25 for both halves of the normal roll makes its cosine term 0, so each region
 * is its own mean: (parents' average x 0.6 + breed mean x 0.4) x (1 + average boost).
 *
 * Real database, real job, no mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs runFoalingJob over every
 * player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { conformationRegions, generateInheritedConformationScores } from '../services/conformationService.mjs';
import { runFoalingJob } from '../services/foalingService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const breedName = 'Thoroughbred';
const maxBoost = 0.15;
const flatDraw = () => 0.25;
const parentScores = score => ({
  ...Object.fromEntries(conformationRegions.map(region => [region, score])),
  overallConformation: score,
});
const sireScores = parentScores(60);
const damScores = parentScores(70);
const cleanup = createCleanupTracker();
const userIds = [];

/** The scores of the foal the nightly job delivers from parents with these boosts. */
async function foalScores({ sireBoost, damBoost }) {
  const tag = randomBytes(5).toString('hex');
  const breed = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
  const user = await prisma.user.create({
    data: {
      email: `pnm9s-${tag}@test.invalid`,
      username: `pnm9s${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Mare',
      lastName: 'Boost',
      emailVerified: true,
      settings: {},
    },
  });
  userIds.push(user.id);
  const parent = async (label, data) =>
    prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-pnm9s-${tag}-${label}`,
        dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
        age: 5,
        breedId: breed.id,
        userId: user.id,
        healthStatus: 'Good',
        ...data,
      }),
    });
  const sire = await parent('Sire', {
    sex: 'Stallion',
    conformationScores: sireScores,
    breedingValueBoost: sireBoost,
  });
  const dam = await parent('Dam', {
    sex: 'Mare',
    conformationScores: damScores,
    breedingValueBoost: damBoost,
    inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
    pregnancySireId: sire.id,
    pregnancyFeedingsByTier: {},
  });

  const result = await runFoalingJob({ conformationRng: flatDraw });
  expect(result.errors).toEqual([]);

  const foals = await prisma.horse.findMany({ where: { damId: dam.id } });
  expect(foals).toHaveLength(1);
  return foals[0].conformationScores;
}

/** What the existing scoring formula gives for an averaged boost. */
const formula = averageBoost =>
  generateInheritedConformationScores(breedName, sireScores, damScores, averageBoost, flatDraw);

afterEach(async () => {
  const ids = userIds.splice(0);
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: ids } } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: ids }, age: 0 } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: ids } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: ids } } }), 'users');
  await cleanup.run();
}, 60000);

describe('runFoalingJob: the parents’ breeding boosts (Equoria-pnm9s)', () => {
  it('a boosted mare alone lifts every region by half her boost', async () => {
    const scores = await foalScores({ sireBoost: 0, damBoost: maxBoost });
    expect(scores).toEqual(formula(maxBoost / 2));
    const unboosted = formula(0);
    for (const region of conformationRegions) {
      expect(scores[region]).toBeGreaterThan(unboosted[region]);
    }
  }, 60000);

  it('a pair with no boosts is unchanged', async () => {
    expect(await foalScores({ sireBoost: 0, damBoost: 0 })).toEqual(formula(0));
  }, 60000);

  it('a boosted sire alone still counts for his half', async () => {
    expect(await foalScores({ sireBoost: maxBoost, damBoost: 0 })).toEqual(formula(maxBoost / 2));
  }, 60000);

  it('two boosted parents are averaged, not added', async () => {
    expect(await foalScores({ sireBoost: maxBoost, damBoost: maxBoost })).toEqual(formula(maxBoost));
  }, 60000);
});
