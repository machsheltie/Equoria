/**
 * traitController integration tests (Equoria-rr7 coverage sprint).
 *
 * Covers getHorseTraits. (getTraitDefinitions and
 * getTraitCompetitionEffects went with GET /traits/definitions and
 * /traits/competition-effects, owner ruling 2026-10-28, q152; Equoria-a7f1p;
 * pinned in removedTraitReportRoutes.) (discoverTraits and its POST /traits/discover/:horseId
 * route were removed by Equoria-gu8jk — players never reveal traits.)
 * Routes live under authRouter (mounted at /api/v1) at /api/v1/traits.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import {
  approvedTraitDescriptions,
  negativeTraitIds,
  positiveTraitIds,
} from '../../../__tests__/helpers/approvedTraitDescriptions.mjs';
import { traitRosterIds } from '../rules/epigeneticTraits.mjs';
// Equoria-1ohys: fail-loud scoped cleanup. A silent no-op catch arm on the
// afterAll deletes leaks fixture rows into the canonical DB (CLAUDE.md §2) and
// keeps the suite green while a leak trips downstream sentinels. The tracker
// runs every registered scoped delete in FK order and throws loudly if any fail.
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';

let user;
let token;
let horse;
const cleanup = createCleanupTracker();

beforeAll(async () => {
  // FK order: horse(s) before user (Horse.userId is onDelete: Restrict).
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tc-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `tc${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'TC',
      lastName: 'Tester',
      money: 1000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-TraitHorse-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date('2021-06-01'),
      age: 3,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

// ─── GET /api/v1/traits/horse/:horseId ───────────────────────────────────────

describe('GET /api/v1/traits/horse/:horseId', () => {
  it('returns 200 with horse traits for owned horse', async () => {
    const res = await request(app)
      .get(`/api/v1/traits/horse/${horse.id}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('horseId');
    expect(res.body.data).toHaveProperty('traits');
  });

  it('returns 400 for non-numeric horseId', async () => {
    const res = await request(app)
      .get('/api/v1/traits/horse/notanumber')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get(`/api/v1/traits/horse/${horse.id}`).set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  });

  it('returns Q-DESK-748 player description for Confident on GET /api/v1/traits/horse/:horseId', async () => {
    const confidentHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-ConfidentDesc-${Date.now()}-${randomBytes(4).toString('hex')}`,
        sex: 'Filly',
        dateOfBirth: new Date('2021-06-01'),
        age: 3,
        userId: user.id,
        epigeneticModifiers: { positive: ['confident'], negative: [], hidden: [] },
      }),
    });

    try {
      const res = await request(app)
        .get(`/api/v1/traits/horse/${confidentHorse.id}`)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      const confidentEntry = res.body.data.traits.positive.find(t => t.name === 'confident');
      expect(confidentEntry).toBeDefined();
      expect(confidentEntry.definition).toEqual({
        label: 'Confident',
        type: 'positive',
        description:
          'This horse keeps its head in the show ring when nerves would hold it back, shrugs off a poor match with its handlers, and can help settle an insecure young horse.',
        category: 'epigenetic',
      });
    } finally {
      await prisma.horse.deleteMany({ where: { id: confidentHorse.id } });
    }
  });

  it('describes every trait on the roster in its approved words (Q-DESK-1116)', async () => {
    expect(Object.keys(approvedTraitDescriptions).sort()).toEqual([...traitRosterIds].sort());
    expect(traitRosterIds).toHaveLength(20);

    const allTraitHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-AllTraitDesc-${Date.now()}-${randomBytes(4).toString('hex')}`,
        sex: 'Filly',
        dateOfBirth: new Date('2021-06-01'),
        age: 3,
        userId: user.id,
        epigeneticModifiers: { positive: positiveTraitIds, negative: negativeTraitIds, hidden: [] },
      }),
    });

    try {
      const res = await request(app)
        .get(`/api/v1/traits/horse/${allTraitHorse.id}`)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      const { positive, negative } = res.body.data.traits;
      const shown = Object.fromEntries([...positive, ...negative].map(t => [t.name, t.definition.description]));
      expect(shown).toEqual(approvedTraitDescriptions);

      // Player text carries no odds, no stored ids and no banned subjects.
      for (const line of Object.values(shown)) {
        expect(line).not.toMatch(/[0-9%]|eagerLearner|peopleTrusting|stress|weather/i);
      }
    } finally {
      await prisma.horse.deleteMany({ where: { id: allTraitHorse.id } });
    }
  });
});
