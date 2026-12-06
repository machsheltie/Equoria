/**
 * The nightly reveal ladder is the only thing that changes a horse's traits
 * (Equoria-kqdde).
 *
 * Owner rulings 2026-10-27 (q112-q118) and 2026-10-28 (q139): traits are
 * revealed and switched off only by grooming and neglect days in a foal's first
 * 21 days (modules/traits/services/traitRevealEngine.mjs). The 2026-10-22 ruling
 * recorded on Equoria-q4uem.17 eliminated temporary flags, and there is no adult
 * discovery. This file pins the other paths that used to claim trait changes:
 *   - the daily temporary-flag sweep and the environmental-event flag writer;
 *   - the invented ultra-rare trigger run after every foal milestone (it recorded
 *     off-roster traits such as phoenix-born as triggered);
 *   - the legacy discovery-conditions helper and middleware.
 *
 * Real database for the milestone foal.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import cronJobRegistry from '../../../services/jobs/index.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import * as traitsApi from '../index.mjs';
import { detectAndRecordFoalMilestonesCore } from '../../horses/index.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const RUN = randomBytes(5).toString('hex');
const moduleGone = rel => !existsSync(fileURLToPath(new URL(rel, import.meta.url)));

let user;
const horseIds = [];

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-onlywriter-${RUN}`,
      email: `tf-onlywriter-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
}, 60_000);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  const ids = [...horseIds];
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: ids } } }), 'foal development');
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: ids } } }), 'traitHistoryLog');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');
  await cleanup.run();
}, 60_000);

describe('temporary flags are gone (Equoria-kqdde)', () => {
  it('no scheduled job sweeps temporary flags, and nothing can apply one', () => {
    expect(cronJobRegistry.map(j => j.jobName)).not.toContain('temporaryFlagExpiry');
    expect(cronJobService.sweepExpiredTemporaryFlags).toBeUndefined();
    expect(traitsApi).not.toHaveProperty('sweepExpiredTemporaryFlags');
    // environmentalTriggerSystem (which once held applyEnvironmentalEventFlag) is gone (Equoria-a7f1p).
    expect(moduleGone('../services/environmentalTriggerSystem.mjs')).toBe(true);
    expect(moduleGone('../services/temporaryFlagSystem.mjs')).toBe(true);
    expect(moduleGone('../../../services/jobs/temporaryFlagExpiryJob.mjs')).toBe(true);
  });
});

describe('foal milestones claim no traits (Equoria-kqdde)', () => {
  it('recording F6 bond badges leaves hidden traits untouched and creates no legacy milestone row', async () => {
    const modifiers = { positive: [], negative: [], hidden: ['brave'] };
    const foal = await createTestHorse(
      prisma,
      {
        name: `TestFixture-onlywriter-${RUN}`,
        sex: 'Colt',
        dateOfBirth: gameCalendarDate(new Date(), -3),
        age: 0,
        userId: user.id,
        bondScore: 60,
        epigeneticModifiers: modifiers,
      },
      horseIds,
    );

    const result = await prisma.$transaction(tx => detectAndRecordFoalMilestonesCore(tx, foal.id));

    expect(result.newMilestones).toEqual(['bond-25', 'bond-50']);
    expect(await prisma.milestoneTraitLog.count({ where: { horseId: foal.id } })).toBe(0);
    expect(result).not.toHaveProperty('ultraRareEvaluation');
    const after = await prisma.horse.findUnique({ where: { id: foal.id } });
    expect(after.epigeneticModifiers).toEqual(modifiers);
    expect(traitsApi).not.toHaveProperty('evaluateAndPersistUltraRareTraits');
  }, 60_000);
});

describe('retired trait discovery modules', () => {
  it('keeps the legacy conditions helper and middleware out of the runtime', () => {
    expect(moduleGone('../../../utils/traitDiscovery.mjs')).toBe(true);
    expect(moduleGone('../../../middleware/traitDiscoveryMiddleware.mjs')).toBe(true);
  });

  it('keeps retired trait evaluators out of the runtime', () => {
    expect(moduleGone('../../../utils/enhancedMilestoneEvaluationSystem.mjs')).toBe(true);
    expect(moduleGone('../../../services/jobs/impl/foalTraitEvaluation.mjs')).toBe(true);
    expect(cronJobService.evaluateFoalTraits).toBeUndefined();
    expect(cronJobService.processFoalMilestones).toBeUndefined();
  });
});
