/**
 * Trainer.starLevel is the only trainer level (owner ruling 2026-12-03 #1, Equoria-2yb2b.2).
 *
 * Trainer.skillLevel (novice / developing / expert) is retired, as the riders' skill word
 * was (q282) and the grooms' (G4). What must hold:
 *
 * - the trainers table has no skillLevel column; every trainer keeps its star level;
 * - a new marketplace stores and sends offers with a star level and no skill word, each
 *   priced at its level (the per-level odds are pinned in backend/__tests__/staffLevels.test.mjs);
 * - an offer cached before the change still carries its skill word in storage; it hires
 *   at its star level and the price the marketplace showed, and the word is never stored
 *   or sent;
 * - an offer cached before star levels (old skill word and rate only) is placed by the
 *   same conversion the 20261028120000 backfill used, shown and charged at that level;
 * - only an Expert's speciality is sent (q278).
 *
 * Real DB, real routes (supertest). Every row is owned by this suite's fixture users and
 * removed fail-loud.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { staffLevelFee, staffLevels } from '../../../constants/staffLevels.mjs';

const prefix = 'TestFixture-2yb2b2';
const tag = () => randomBytes(4).toString('hex');

const userIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }), 'markets');
cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: { in: userIds } } }), 'trainers');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
afterAll(() => cleanup.run(), 60000);

async function makeUser() {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${t}`,
      email: `${prefix}-${t}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Star',
      lastName: 'Only',
      // Roster cap is level + 1 (q245): room for every hire one test makes.
      level: 3,
      money: 1000,
    },
  });
  userIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function send(method, path, token, body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const agent = request(app);
  const req = agent[method](path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  return body === undefined ? req : req.send(body);
}

/** Store a trainer marketplace exactly as a player's cache holds it, refreshed just now. */
async function seedOffers(userId, offers) {
  const withIds = offers.map(offer => ({ marketplaceId: `mid-${tag()}`, availability: true, ...offer }));
  await prisma.staffMarketplaceState.create({
    data: { userId, staffType: 'trainer', refreshCount: 0, lastRefresh: new Date(), offers: withIds },
  });
  return withIds.map(offer => offer.marketplaceId);
}

const listOffers = async token => {
  const res = await send('get', '/api/v1/trainers/marketplace', token);
  expect(res.status).toBe(200);
  return res.body.data.trainers;
};

const hire = async (token, marketplaceId) => {
  const res = await send('post', '/api/v1/trainers/marketplace/hire', token, { marketplaceId });
  expect(res.status).toBe(201);
  expect(res.body.data.cost).toBe(0);
  return res.body.data.trainer;
};

const storedTrainer = async (userId, starLevel) => {
  const rows = await prisma.trainer.findMany({ where: { userId, starLevel } });
  expect(rows).toHaveLength(1);
  return rows[0];
};

function expectNoSkillWord(row) {
  expect(row).not.toHaveProperty('skillLevel');
  expect(row).not.toHaveProperty('skillLevelLabel');
}

/** q278: an Expert's speciality is sent; below Expert none is, not even in the bio. */
function expectSpecialityOnlyAtExpert(row, speciality) {
  if (row.starLevel === 'expert') {
    expect(row.speciality).toBe(speciality);
    expect(row.specialityLabel).toBe(speciality);
  } else {
    expect(row).not.toHaveProperty('speciality');
    expect(row).not.toHaveProperty('specialityLabel');
    expect(JSON.stringify(row)).not.toContain(speciality);
  }
}

describe('Trainer.starLevel is the only trainer level (Equoria-2yb2b.2)', () => {
  it('the trainers table has no skillLevel column; starLevel is required', async () => {
    const columns = await prisma.$queryRaw`
      SELECT column_name AS "name", is_nullable AS "nullable"
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'trainers'
        AND column_name IN ('skillLevel', 'starLevel')`;
    expect(columns).toEqual([{ name: 'starLevel', nullable: 'NO' }]);
  });

  it('a new marketplace stores and sends star-level offers with no skill word', async () => {
    const { user, token } = await makeUser();
    const listed = await listOffers(token);

    expect(listed.length).toBeGreaterThan(0);
    for (const offer of listed) {
      expect(staffLevels).toContain(offer.starLevel);
      expect(offer.sessionRate).toBe(staffLevelFee(offer.starLevel));
      expectNoSkillWord(offer);
      expect(Object.hasOwn(offer, 'speciality')).toBe(offer.starLevel === 'expert');
    }
    const state = await prisma.staffMarketplaceState.findUnique({
      where: { userIdStaffType: { userId: user.id, staffType: 'trainer' } },
    });
    for (const offer of state.offers) {
      expect(offer).not.toHaveProperty('skillLevel');
      expect(staffLevels).toContain(offer.starLevel);
    }
  });

  it('hiring a new offer stores its star level and the session fee it showed', async () => {
    const { user, token } = await makeUser();
    const [shown] = await listOffers(token);

    const hired = await hire(token, shown.marketplaceId);

    expect(hired.starLevel).toBe(shown.starLevel);
    expect(hired.sessionRate).toBe(shown.sessionRate);
    expectNoSkillWord(hired);
    const row = await storedTrainer(user.id, shown.starLevel);
    // Old contract: the hire stored the fee in Trainer.sessionRate. Owner ruling 2026-12-03
    // #3 (Equoria-2yb2b.3): the fee is derived from the star level, never stored.
    expect(staffLevelFee(row.starLevel)).toBe(shown.sessionRate);
    expect(row).not.toHaveProperty('skillLevel');
  });

  it('an offer cached before the change hires at its star level and shown fee, never storing the old word', async () => {
    const { user, token } = await makeUser();
    const [advancedId, expertId] = await seedOffers(user.id, [
      {
        firstName: 'Cached',
        lastName: `${prefix}-advanced`,
        skillLevel: 'developing',
        starLevel: 'advanced',
        personality: 'focused',
        speciality: 'Reining',
        sessionRate: 400,
        bio: 'Cached has several years of training experience.',
      },
      {
        firstName: 'Cached',
        lastName: `${prefix}-expert`,
        skillLevel: 'expert',
        starLevel: 'expert',
        personality: 'technical',
        speciality: 'Eventing',
        sessionRate: 500,
        bio: 'Renowned in the Eventing community, Cached has produced multiple champions.',
      },
    ]);

    const listed = await listOffers(token);
    const advancedShown = listed.find(o => o.marketplaceId === advancedId);
    const expertShown = listed.find(o => o.marketplaceId === expertId);
    expect(advancedShown).toMatchObject({ starLevel: 'advanced', sessionRate: 400 });
    expect(expertShown).toMatchObject({ starLevel: 'expert', sessionRate: 500 });
    for (const [offer, speciality] of [
      [advancedShown, 'Reining'],
      [expertShown, 'Eventing'],
    ]) {
      expectNoSkillWord(offer);
      expectSpecialityOnlyAtExpert(offer, speciality);
    }

    const advancedHired = await hire(token, advancedId);
    const expertHired = await hire(token, expertId);

    expect(advancedHired).toMatchObject({ starLevel: 'advanced', sessionRate: advancedShown.sessionRate });
    expect(expertHired).toMatchObject({ starLevel: 'expert', sessionRate: expertShown.sessionRate });
    for (const [row, speciality] of [
      [advancedHired, 'Reining'],
      [expertHired, 'Eventing'],
    ]) {
      expectNoSkillWord(row);
      expectSpecialityOnlyAtExpert(row, speciality);
    }
    expect(await storedTrainer(user.id, 'advanced')).toMatchObject({ speciality: 'Reining' });
    expect(await storedTrainer(user.id, 'expert')).toMatchObject({ speciality: 'Eventing' });
    expect((await storedTrainer(user.id, 'expert')).skillLevel).toBeUndefined();
  });

  it('an offer cached before star levels is placed by its old word and rate, shown and charged alike', async () => {
    const { user, token } = await makeUser();
    // Kept in step with migration 20261028120000_staff_star_levels: novice < 150 rookie,
    // else novice; developing < 275 intermediate, else advanced; expert expert.
    const [noviceId, developingId] = await seedOffers(user.id, [
      {
        firstName: 'Older',
        lastName: `${prefix}-novice`,
        skillLevel: 'novice',
        personality: 'patient',
        speciality: 'Dressage',
        sessionRate: 175,
        bio: 'Older is a newer trainer building their reputation.',
      },
      {
        firstName: 'Older',
        lastName: `${prefix}-developing`,
        skillLevel: 'developing',
        personality: 'encouraging',
        speciality: 'Endurance',
        sessionRate: 250,
        bio: 'A reliable trainer, Older has helped many horses improve.',
      },
    ]);

    const listed = await listOffers(token);
    const noviceShown = listed.find(o => o.marketplaceId === noviceId);
    const developingShown = listed.find(o => o.marketplaceId === developingId);
    expect(noviceShown).toMatchObject({ starLevel: 'novice', sessionRate: 200 });
    expect(developingShown).toMatchObject({ starLevel: 'intermediate', sessionRate: 300 });
    expectNoSkillWord(noviceShown);
    expectNoSkillWord(developingShown);

    const noviceHired = await hire(token, noviceId);
    const developingHired = await hire(token, developingId);

    expect(noviceHired).toMatchObject({ starLevel: 'novice', sessionRate: 200 });
    expect(developingHired).toMatchObject({ starLevel: 'intermediate', sessionRate: 300 });
    expectSpecialityOnlyAtExpert(noviceHired, 'Dressage');
    expectSpecialityOnlyAtExpert(developingHired, 'Endurance');
    expect(staffLevelFee((await storedTrainer(user.id, 'novice')).starLevel)).toBe(200);
    expect(staffLevelFee((await storedTrainer(user.id, 'intermediate')).starLevel)).toBe(300);
  });
});
