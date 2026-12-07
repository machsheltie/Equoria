/**
 * Integration Test: POST /api/v1/horses/foals minimal breeding payload
 * (Equoria-6w3ur — "the breeding surface cannot start a pregnancy")
 *
 * THE DEFECT THIS GUARDS
 *   `BreedingPairSelection` posts only the pair the player picked. The route's
 *   express-validator chain (`validateFoalCreation`) still demanded the
 *   PRE-pregnancy fields `name` and `breedId`, so every real browser breed
 *   returned 400 "Breed ID must be a positive integer" and no player could
 *   breed at all. The controller (`createFoal`) has treated both as OPTIONAL
 *   pending intent since the Phase-B delayed-foaling redesign, and
 *   `foalingService.createFoalFromPregnancy` already derives the missing values
 *   (name -> `${dam.name} Foal`, breed -> dam.breedId). The validator was the
 *   only thing rejecting the honest player request.
 *
 *   RED before the fix: every test in the "minimal payload" block gets 400
 *   "Validation failed" instead of the pregnancy/ownership/eligibility result
 *   it asserts.
 *
 * SECOND FINDING GUARDED HERE
 *   The route accepted a client-supplied `userId` in the body. It is now
 *   stripped before anything can read it, and these tests prove a forged
 *   owner id changes neither the ownership check nor the pregnancy's owner.
 *
 * THIRD FINDING GUARDED HERE — the one that made this fix dangerous
 *   Relaxing `breedId` made the DERIVED breed the only value on this route that
 *   nothing validated. `Horse.breedId` is NULLABLE and breedless mares really
 *   exist (backend/seed/backfillStarterHorseBreedId.mjs is dry-run unless
 *   --apply; onboardingService proceeds with a NULL breedId when the default
 *   breed row cannot be resolved). A breedless dam would be claimed pregnant
 *   with a 200, then `runFoalingJob` would throw seven days later and its
 *   compensation block would restore the pregnancy for the next run — forever.
 *   Permanently in foal, permanently unbreedable, no foal, no recovery path.
 *   `createFoal` now validates the breed the foal will ACTUALLY be born with
 *   (supplied ?? dam.breedId), including that its name has a usable breed
 *   profile, and refuses BEFORE the guarded claim stamps anything.
 *
 * Real DB, real app, real HTTP. No mocks.
 */

import { describe, beforeAll, afterAll, beforeEach, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.inFoalSinceDate and Horse.lastBredDate on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

const app = (await import('../../../app.mjs')).default;
const rand = () => randomBytes(4).toString('hex');

/** Date-only UTC birthday N game-years back (1 game year = 7 real days). */
function dobForAgeYears(ageYears) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ageYears * 7);
  return d;
}

describe('POST /horses/foals — minimal breeding-surface payload (Equoria-6w3ur)', () => {
  const cleanup = createCleanupTracker();
  const ts = `${rand()}_${rand()}`;

  let player, playerToken, playerCsrf;
  let otherPlayer;
  let breedThoroughbred, breedAbaga;
  let stallion, mare, secondMare, crossBredStallion;
  let otherStallion, otherMare;
  let breedlessMare, profilelessMare, profilelessStallion, breedWithoutProfile;
  const createdFoalIds = [];

  beforeAll(async () => {
    const hashedPassword = await bcrypt.hash('TestPw123!', 1);

    // Scoped, fail-loud cleanup in dependency order. Foal-dependent rows first,
    // then every horse owned by the two fixture users in ONE id-scoped
    // deleteMany (a single multi-row DELETE removes lineage-referencing rows
    // together, so Horse.sireId/damId/pregnancySireId onDelete:Restrict does
    // not fire among them), then the users. The shared breeds are NOT deleted.
    cleanup.add(
      () => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'foalDevelopment(foals)',
    );
    cleanup.add(
      () => prisma.foalActivity.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'foalActivity(foals)',
    );
    cleanup.add(
      () => prisma.groomAssignment.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'groomAssignment(foals)',
    );
    const userIds = () => [player?.id, otherPlayer?.id].filter(Boolean);
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds() } } }), 'fixtureHorses');
    cleanup.add(() => prisma.groom.deleteMany({ where: { userId: { in: userIds() } } }), 'grooms');
    // This suite's OWN breed row only (the shared canonical breeds are never
    // deleted). Must follow the horses that reference it.
    cleanup.add(
      () =>
        prisma.breed.deleteMany({
          where: { id: { in: [breedWithoutProfile?.id].filter(Boolean) } },
        }),
      'noProfileBreed',
    );
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'users');

    player = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `sixw3ur_player_${ts}`,
        email: `sixw3ur_player_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'Sixw3ur',
        lastName: 'Player',
        money: 50000,
      },
    });
    otherPlayer = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `sixw3ur_other_${ts}`,
        email: `sixw3ur_other_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'Sixw3ur',
        lastName: 'Other',
        money: 50000,
      },
    });

    playerToken = generateTestToken({ id: player.id, role: 'user' });
    playerCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${playerToken}`] });

    // Canonical breeds — both names have a real profile in
    // the DB breed cache, which foaling requires.
    breedThoroughbred = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared integration-test breed' },
    });
    breedAbaga = await prisma.breed.upsert({
      where: { name: 'Abaga' },
      update: {},
      create: { name: 'Abaga', description: 'Shared integration-test breed' },
    });

    const adult = (name, sex, userId, breedId) => ({
      ...fixtureColor(),
      name,
      sex,
      dateOfBirth: dobForAgeYears(5),
      age: 5,
      breedId,
      userId,
      lastFedDate: new Date(),
      lastBredDate: null,
    });

    stallion = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-Sire_${ts}`, 'Stallion', player.id, breedThoroughbred.id),
      ),
    });
    mare = await prisma.horse.create({
      data: await testHorseData(prisma, adult(`TestFixture-6w3ur-Dam_${ts}`, 'Mare', player.id, breedThoroughbred.id)),
    });
    secondMare = await prisma.horse.create({
      data: await testHorseData(prisma, adult(`TestFixture-6w3ur-Dam2_${ts}`, 'Mare', player.id, breedThoroughbred.id)),
    });
    crossBredStallion = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-CrossSire_${ts}`, 'Stallion', player.id, breedAbaga.id),
      ),
    });
    otherStallion = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-OtherSire_${ts}`, 'Stallion', otherPlayer.id, breedThoroughbred.id),
      ),
    });
    otherMare = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-OtherDam_${ts}`, 'Mare', otherPlayer.id, breedThoroughbred.id),
      ),
    });

    // A BREEDLESS mare. `Horse.breedId` is nullable and this is not a synthetic
    // edge case: `backend/seed/backfillStarterHorseBreedId.mjs` exists because
    // ~3334 registration starter horses were created with a NULL breedId (and
    // it is dry-run unless `--apply`), and `onboardingService.mjs` still logs an
    // error and PROCEEDS when the default breed row cannot be resolved. With no
    // supplied breedId there is nothing for the foaling job to derive from.
    breedlessMare = await prisma.horse.create({
      data: await testHorseData(prisma, adult(`TestFixture-6w3ur-BreedlessDam_${ts}`, 'Mare', player.id, null)),
    });

    // A breed row whose NAME has no profile in the DB breed cache.
    // The foaling path resolves the breed id to a name and then asks the profile
    // loader for that name; a missing profile throws inside conformation
    // generation, which is the same stuck-pregnancy outcome as a null breed.
    breedWithoutProfile = await prisma.breed.create({
      data: {
        name: `TestFixture-6w3ur-NoProfileBreed_${ts}`,
        description: 'Deliberately absent from the breed profiles',
      },
    });
    profilelessMare = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-ProfilelessDam_${ts}`, 'Mare', player.id, breedWithoutProfile.id),
      ),
    });
    // Equoria-5nwwf: sire and dam must share a breed, so a profile-less mare needs a
    // profile-less stallion of her own breed to reach the profile check at all.
    profilelessStallion = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        adult(`TestFixture-6w3ur-ProfilelessSire_${ts}`, 'Stallion', player.id, breedWithoutProfile.id),
      ),
    });
  }, 120000);

  afterAll(() => cleanup.run(), 120000);

  beforeEach(async () => {
    // Clear pregnancy + cooldown state so each test starts from a breedable mare.
    await prisma.horse.updateMany({
      where: {
        id: {
          in: [mare?.id, secondMare?.id, otherMare?.id, breedlessMare?.id, profilelessMare?.id].filter(Boolean),
        },
      },
      data: {
        inFoalSinceDate: null,
        pregnancySireId: null,
        pregnancyFeedingsByTier: {},
        lastBredDate: null,
        pendingFoalName: null,
      },
    });
  });

  function postFoals(body) {
    return request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${playerToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', playerCsrf.cookieHeader)
      .set('X-CSRF-Token', playerCsrf.csrfToken)
      .send(body);
  }

  // Foaling runs the same service the nightly job runs. It used to go through
  // POST /horses/:id/foal-now, a gestation-bypass route since deleted
  // (Equoria-6nl3j); the test calls the service from its own process.
  async function foalNow(damId) {
    return (await createFoalFromPregnancy({ damId })).foal;
  }

  describe('the payload the breeding surface actually sends', () => {
    it('starts a pregnancy from { sireId, damId } alone — no name, no breedId', async () => {
      const res = await postFoals({ sireId: stallion.id, damId: mare.id });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pregnancyStarted).toBe(true);
      expect(res.body.data.damId).toBe(mare.id);
      expect(res.body.data.sireId).toBe(stallion.id);
      expect(typeof res.body.data.foalDueDate).toBe('string');

      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeTruthy();
      expect(dbDam.pregnancySireId).toBe(stallion.id);
      // Equoria-kvire (BF-06): mare cooldown starts at foaling, not conception.
      expect(dbDam.lastBredDate).toBeNull();
      // No pending NAME was sent, so none is stored — the foaling job derives it.
      expect(dbDam.pendingFoalName).toBeNull();
      // The BREED is stored nowhere (Equoria-5nwwf, owner ruling 2026-10-20). Equoria-
      // m9lz1 fix round 3 had pinned the validated breed on the dam at conception
      // (`pendingFoalBreedId` = mare.breedId); the ruling replaces that: nobody
      // chooses a foal's breed, the pair must share one, and the foaling job reads
      // it from the parents. Equoria-ry8lk dropped the column itself, so the null
      // checks on it here went with it.
    });

    it('names the foal `unnamed` and takes the breed from the dam when the player sent neither', async () => {
      const bred = await postFoals({ sireId: stallion.id, damId: mare.id });
      expect(bred.status).toBe(200);

      const born = await foalNow(mare.id);
      const foalId = born.id;
      expect(foalId).toBeTruthy();
      createdFoalIds.push(foalId);

      const foal = await prisma.horse.findUnique({ where: { id: foalId } });
      // Equoria-4fnro (OWNER RULING 2026-09-14): a foal nobody named is born
      // 'unnamed'. This asserted `<Dam> Foal` before the ruling.
      expect(foal.name).toBe('unnamed');
      expect(foal.breedId).toBe(mare.breedId);
      expect(foal.userId).toBe(player.id);
    });

    it('still honours an explicit name, and ignores a breedId (Equoria-5nwwf: nobody chooses a foal breed)', async () => {
      const explicitName = `6w3ur-Named_${ts}`;
      const res = await postFoals({
        sireId: stallion.id,
        damId: secondMare.id,
        name: explicitName,
        breedId: breedAbaga.id,
      });

      expect(res.status).toBe(200);
      const dbDam = await prisma.horse.findUnique({ where: { id: secondMare.id } });
      expect(dbDam.pendingFoalName).toBe(explicitName);
    });
  });

  describe('a client-supplied userId is never trusted', () => {
    it("cannot breed another player's pair by naming that player as the owner", async () => {
      const res = await postFoals({
        sireId: otherStallion.id,
        damId: otherMare.id,
        userId: otherPlayer.id,
      });

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Sire not found');

      const victimDam = await prisma.horse.findUnique({ where: { id: otherMare.id } });
      expect(victimDam.inFoalSinceDate).toBeNull();
      expect(victimDam.pregnancySireId).toBeNull();
      expect(victimDam.lastBredDate).toBeNull();
    });

    it('ignores a forged userId on an otherwise legitimate breed', async () => {
      const res = await postFoals({
        sireId: stallion.id,
        damId: mare.id,
        userId: otherPlayer.id,
      });

      expect(res.status).toBe(200);
      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      // Ownership is unchanged: the authenticated player still owns the mare.
      expect(dbDam.userId).toBe(player.id);
      expect(dbDam.inFoalSinceDate).toBeTruthy();
      expect(dbDam.pregnancySireId).toBe(stallion.id);
    });
  });

  describe('rejections survive the relaxed payload', () => {
    it('rejects a sire the player does not own with an indistinguishable 404', async () => {
      const res = await postFoals({ sireId: otherStallion.id, damId: mare.id });
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Sire not found');
    });

    it('rejects a dam the player does not own with an indistinguishable 404', async () => {
      const res = await postFoals({ sireId: stallion.id, damId: otherMare.id });
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Dam not found');
    });

    it('rejects a nonexistent sire with the same 404 as an unowned one', async () => {
      const res = await postFoals({ sireId: 2147483600, damId: mare.id });
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Sire not found');
    });

    it('rejects a self-cross on the minimal payload', async () => {
      const res = await postFoals({ sireId: mare.id, damId: mare.id });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Sire and dam cannot be the same horse');
    });

    it('rejects a mare used as the sire on the minimal payload', async () => {
      const res = await postFoals({ sireId: secondMare.id, damId: mare.id });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/must be a Stallion/);
    });

    it('rejects a second breed on a mare who is already in foal', async () => {
      const first = await postFoals({ sireId: stallion.id, damId: mare.id });
      expect(first.status).toBe(200);
      const afterFirst = await prisma.horse.findUnique({ where: { id: mare.id } });

      const second = await postFoals({ sireId: crossBredStallion.id, damId: mare.id });
      expect(second.status).toBe(400);
      // Equoria-kvire (BF-06): cooldown starts at foaling, so while in foal
      // the refusal is the in-foal guard ("already in foal").
      expect(second.body.message).toMatch(/already in foal/);

      // What actually matters: the second request changed nothing — the first
      // pregnancy's sire and conception stamp are intact.
      const afterSecond = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(afterSecond.pregnancySireId).toBe(stallion.id);
      expect(afterSecond.inFoalSinceDate?.toISOString()).toBe(afterFirst.inFoalSinceDate?.toISOString());
      expect(afterSecond.lastBredDate?.toISOString()).toBe(afterFirst.lastBredDate?.toISOString());
    });

    it('rejects a name longer than 40 characters', async () => {
      // Equoria-zalyb (OWNER RULING 2026-09-14): the cap is 40, not 100.
      const res = await postFoals({
        sireId: stallion.id,
        damId: mare.id,
        name: 'x'.repeat(41),
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Validation failed');

      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeNull();
    });

    // Equoria-5nwwf: there is no breedId field any more, so there is nothing to
    // reject about one. These two cases used to assert a 400 for a non-positive and
    // for a nonexistent breedId; they now pin that the field is neither validated
    // nor read, whatever it holds.
    it('does not validate or read a non-positive breedId', async () => {
      const res = await postFoals({ sireId: stallion.id, damId: mare.id, breedId: 0 });
      expect(res.status).toBe(200);

      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeTruthy();
    });

    it('does not validate or read a breedId that does not exist', async () => {
      const res = await postFoals({ sireId: stallion.id, damId: mare.id, breedId: 2147483600 });
      expect(res.status).toBe(200);

      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeTruthy();
    });
  });

  // The derived breed must be validated as strictly as a supplied one, because
  // an unusable derived breed does NOT fail at breeding time — it fails 7 days
  // later inside runFoalingJob, whose compensation block restores the dam's
  // pregnancy so the job retries forever. The mare would be permanently in foal,
  // permanently unbreedable, with no foal and no player recovery path. Fail
  // closed at conception, synchronously, where the player can see it.
  describe('the derived breed is validated before the pregnancy is claimed', () => {
    it('refuses a dam with no breed on record and claims no pregnancy', async () => {
      const res = await postFoals({ sireId: stallion.id, damId: breedlessMare.id });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      // Pinned to THIS arm's message. A loose /breed/i matched every arm, so a
      // future change that routed a breedless dam into the "No breed found for
      // id" or the missing-profile arm would still have passed.
      expect(res.body.message).toBe(
        `${breedlessMare.name} has no breed on record, so there is no telling what her foal would be. Her breed needs to be on her record before she can be bred.`,
      );
      // The old wording told the player to "Choose a breed for the foal to breed
      // her" — a control BreedingPairSelection.tsx does not have, and a garden
      // path whose last clause parses as the foal breeding the mare. Pinning its
      // ABSENCE keeps a future reword from quietly reintroducing an instruction
      // no surface can carry out (Equoria-m9lz1 fix round 3, finding 5).
      expect(res.body.message).not.toMatch(/choose a breed/i);

      // Nothing was claimed: no pregnancy, no sire, and critically no cooldown
      // stamp — a rejected breed must not cost the player seven days.
      const dbDam = await prisma.horse.findUnique({ where: { id: breedlessMare.id } });
      expect(dbDam.inFoalSinceDate).toBeNull();
      expect(dbDam.pregnancySireId).toBeNull();
      expect(dbDam.lastBredDate).toBeNull();
    });

    it('does not let a breedId rescue a breedless dam (Equoria-5nwwf: no one chooses the foal breed)', async () => {
      // This case used to assert that a real breedId let a breedless dam breed.
      // The ruling removes the breedId: the foal's breed is the parents', so a dam
      // with no breed on record cannot be bred whatever the request says.
      const res = await postFoals({
        sireId: stallion.id,
        damId: breedlessMare.id,
        breedId: breedThoroughbred.id,
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(
        `${breedlessMare.name} has no breed on record, so there is no telling what her foal would be. Her breed needs to be on her record before she can be bred.`,
      );
      const dbDam = await prisma.horse.findUnique({ where: { id: breedlessMare.id } });
      expect(dbDam.inFoalSinceDate).toBeNull();
      expect(dbDam.lastBredDate).toBeNull();
    });

    it('refuses a dam whose breed has no breed profile and claims no pregnancy', async () => {
      const res = await postFoals({ sireId: profilelessStallion.id, damId: profilelessMare.id });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      // This arm's own message — names the BREED, not the mare's missing column.
      expect(res.body.message).toBe(
        `${breedWithoutProfile.name} has no breed profile on file, so a foal of that breed cannot be born yet.`,
      );

      const dbDam = await prisma.horse.findUnique({ where: { id: profilelessMare.id } });
      expect(dbDam.inFoalSinceDate).toBeNull();
      expect(dbDam.pregnancySireId).toBeNull();
      expect(dbDam.lastBredDate).toBeNull();
    });

    it('is not steered by a breedId naming a breed with no breed profile (Equoria-5nwwf)', async () => {
      // This case used to assert a 400 for a SUPPLIED breedId with no profile. The
      // supplied value no longer exists: the pair's own breed is checked, and it
      // has a profile, so the pregnancy starts and the foal will be that breed.
      const res = await postFoals({
        sireId: stallion.id,
        damId: mare.id,
        breedId: breedWithoutProfile.id,
      });

      expect(res.status).toBe(200);
      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeTruthy();
    });

    // The controller separates "this breed has no profile" (400, the player's
    // breed really is missing) from "the profile SOURCE is broken" (500, a server
    // data outage) by branching on `profileError.cause`. If no breed profile cache is
    // installed, EVERY breed fails the check, so a
    // 400 blaming the player's mare would be a total outage rendered as a
    // per-breed refusal.
    //
    // This sentinel pins the loader contract that branch depends on: a
    // GENUINE-ABSENCE throw must carry NO `cause`, so it classifies as 400. If
    // someone later attached a cause to breedProfileLoader's absence arms, every
    // missing-profile breeding would silently start returning 500 "breed data is
    // unavailable" — and this test is what notices.
    it('a genuine missing-profile error carries no cause, so it classifies as a 400', async () => {
      const { getBreedProfile } = await import('../data/breedProfileLoader.mjs');
      let thrown = null;
      try {
        getBreedProfile(breedWithoutProfile.name);
      } catch (err) {
        thrown = err;
      }
      // getBreedProfile must throw for a breed with no profile.
      expect(thrown).toBeTruthy();
      expect(thrown.cause).toBeUndefined();
      expect(thrown.message).toMatch(/no profile for breed .* in the db cache/i);
    });
  });

  describe('a pair of two breeds', () => {
    // Equoria-5nwwf (owner ruling, Stacey 2026-10-20): sire and dam must be the
    // same breed. This case used to document the opposite: "no crossbreed-
    // permission rule exists, so a mixed-breed pair is ACCEPTED and the foal
    // resolves to the dam's breed". That contract is retired. (Authorised
    // crossbreeds are a later owner design; nothing here anticipates them.)
    it('is refused in plain words and starts no pregnancy', async () => {
      expect(crossBredStallion.breedId).not.toBe(mare.breedId);

      const res = await postFoals({ sireId: crossBredStallion.id, damId: mare.id });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/must be the same breed to breed/);
      const dbDam = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(dbDam.inFoalSinceDate).toBeNull();
      expect(dbDam.pregnancySireId).toBeNull();
      expect(dbDam.lastBredDate).toBeNull();
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
