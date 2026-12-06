/**
 * Sentinel test (Equoria-26egc / BF-04): getCompetitionEligibilitySummary must
 * derive healthStatus/displayedHealth/healthGrade from canonical care-derived
 * horseHealthGrade, never trusting stale raw Horse.healthStatus ('Excellent').
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getCompetitionEligibilitySummary } from '../services/competitionEligibilitySummary.mjs';

const rand = () => randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;

describe('getCompetitionEligibilitySummary canonical health derivation (Equoria-26egc)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  const riderIds = [];
  let user;

  beforeAll(async () => {
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `elig26egc-${rand()}@test.local`,
        username: `elig26egc${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'Health',
        lastName: 'Check',
      },
    });
    userIds.push(user.id);
  });

  afterAll(async () => {
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
    await cleanup.run();
  }, 30000);

  it('reports canonical Bad health and refuses entry even when raw DB healthStatus is Excellent', async () => {
    const now = new Date();
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-26egc-Bad-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: competitionDateOfBirth(6),
        healthStatus: 'Excellent',
        lastFedDate: new Date(now.getTime() - 10 * dayMs),
        lastVettedDate: gameCalendarDate(now, -25),
        userId: user.id,
      },
      horseIds,
    );
    await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);

    const summary = await getCompetitionEligibilitySummary(horse, 'Dressage', {
      userId: user.id,
      now,
    });

    expect(summary.eligible).toBe(false);
    expect(summary.refusal?.code).toBe('horseBadHealth');
    expect(summary.healthStatus).toBe('Bad');
    expect(summary.displayedHealth).toBe('Bad');
    expect(summary.healthGrade).toBe('bad');
  });

  it('reports canonical Excellent health when fed and vetted recently', async () => {
    const now = new Date();
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-26egc-Good-${rand()}`,
        sex: 'Stallion',
        age: 6,
        dateOfBirth: competitionDateOfBirth(6),
        healthStatus: 'Excellent',
        lastFedDate: now,
        lastVettedDate: gameCalendarDate(now, -1),
        userId: user.id,
      },
      horseIds,
    );
    await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);

    const summary = await getCompetitionEligibilitySummary(horse, 'Dressage', {
      userId: user.id,
      now,
    });

    expect(summary.eligible).toBe(true);
    expect(summary.healthStatus).toBe('Excellent');
    expect(summary.displayedHealth).toBe('Excellent');
    expect(summary.healthGrade).toBe('excellent');
  });

  it('preserves horseInjured refusal while reporting canonical Bad displayedHealth', async () => {
    const now = new Date();
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-26egc-Inj-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: competitionDateOfBirth(6),
        healthStatus: 'Injured',
        lastFedDate: now,
        lastVettedDate: gameCalendarDate(now, -1),
        userId: user.id,
      },
      horseIds,
    );
    await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);

    const summary = await getCompetitionEligibilitySummary(horse, 'Dressage', {
      userId: user.id,
      now,
    });

    expect(summary.eligible).toBe(false);
    expect(summary.refusal?.code).toBe('horseInjured');
    expect(summary.healthStatus).toBe('Bad');
    expect(summary.displayedHealth).toBe('Bad');
    expect(summary.healthGrade).toBe('bad');
  });
});
