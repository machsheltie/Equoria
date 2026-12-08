/**
 * groomLegacyService branch-coverage tests (Equoria-jkht coverage sprint).
 *
 * Pure-function tests (no DB):
 *   getLegacyPerks — known personalities (calm/energetic/methodical) + unknown → []
 *
 * DB-fixture branch coverage (checkLegacyEligibility):
 *   non-existent groomId → groomNotFound
 *   active groom (not retired) → notRetired
 *   retired, existing legacy → legacyAlreadyCreated
 *   retired, no legacy, any stars → insufficientLevel
 *
 * Owner rulings 2026-10-28 (q229, q244; Equoria-2xxvd): the old 1-10 level is gone and
 * the mentoring level is the old level 1 (staffCareerStarLevel) for every groom, below
 * minimumMentorStarLevel (Advanced, the old 7), so no groom mentors for now. Old
 * contract: a retired level-8 groom was eligible and generated a protégé.
 *
 * generateLegacyProtege / buildProtegeGroomData are gone (Equoria-bhoka). Owner ruling
 * 2026-10-21 (Q14): players never create grooms. Old contract: a player created a
 * protégé from a retired mentor (refused for now by q244), stored as a Rookie with no
 * experience (Equoria-ixya8). New contract: no such path exists; the 404 is pinned in
 * modules/traits/__tests__/playerBodyCannotCarryTraits.integration.test.mjs.
 *
 * Player-facing perks (Equoria-gghoi): the backend table is the only perk table; the
 * frontend reads authored names/descriptions from these responses, never effect codes.
 *
 * Equoria-car5d.7 (bead ruling: remove false promises; what replaces them is the
 * owner's call). Old contract: every perk carried an `effect` map (bondingBonus 0.05,
 * synergyRate 0.2, ...) and Memory Builder read "Exceptional at building horse-groom
 * synergy". Nothing in the game ever read an effect map, so no perk carries one now,
 * and Memory Builder's bond promise is gone; its description is empty until the owner
 * decides what, if anything, it says.
 *
 * Equoria-wgv3i (bead: a perk description may say only what the game does). Old
 * contract: the nine descriptions read like skills ("Specialized in building horse
 * confidence", "Systematic approach to trait development", "Meticulous attention to
 * training details", ...) and Memory Builder's was empty. Nothing in the game reads a
 * perk beyond its name and description, so every description now says plainly that
 * the perk changes nothing. Authored flavor text, if any, is the owner's call.
 *
 * getUserLegacyHistory:
 *   non-existent userId → []
 *   with a game-made legacy log → returns entry
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import {
  legacyConstants,
  legacyPerks,
  getLegacyPerks,
  checkLegacyEligibility,
  getUserLegacyHistory,
  getPlayerLegacyPerks,
  findPlayerLegacyPerk,
  perkNoEffectDescription,
} from '../services/groomLegacyService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

// ── getLegacyPerks — pure function ────────────────────────────────────────────

describe('getLegacyPerks — pure function', () => {
  it('returns perks array for gentle personality', () => {
    const perks = getLegacyPerks('gentle');
    expect(Array.isArray(perks)).toBe(true);
    expect(perks.length).toBeGreaterThan(0);
    expect(perks[0]).toHaveProperty('id');
    // Equoria-car5d.7: no effect map (old contract: toHaveProperty('effect')).
    expect(perks[0]).not.toHaveProperty('effect');
  });

  // Folded from tests/services/groomLegacyService.test.mjs (Equoria-k1vly B).
  it('every gentle perk carries an id, name and description, and no effect map', () => {
    getLegacyPerks('gentle').forEach(perk => {
      expect(perk).toHaveProperty('id');
      expect(perk).toHaveProperty('name');
      expect(perk).toHaveProperty('description');
      expect(perk).not.toHaveProperty('effect');
    });
  });

  it('no legacy perk of any personality carries an effect map, since nothing applies one (Equoria-car5d.7)', () => {
    const allPerks = Object.values(legacyPerks).flat();
    expect(allPerks).toHaveLength(9);
    allPerks.forEach(perk => {
      expect(Object.keys(perk).sort()).toEqual(['description', 'id', 'name']);
    });
  });

  it('returns perks array for energetic personality', () => {
    const perks = getLegacyPerks('energetic');
    expect(perks.length).toBeGreaterThan(0);
  });

  it('returns perks array for patient personality', () => {
    const perks = getLegacyPerks('patient');
    expect(perks.length).toBeGreaterThan(0);
  });

  it('returns empty array for unknown personality (|| [] fallback branch)', () => {
    const perks = getLegacyPerks('unknownPersonality');
    expect(perks).toEqual([]);
  });

  it('legacyConstants and legacyPerks exports are correctly shaped', () => {
    expect(legacyConstants.minimumMentorStarLevel).toBe('advanced');
    // Equoria-ixya8 (owner-changed behaviour, see header): no protégé experience bonus.
    expect(legacyConstants).not.toHaveProperty('protegeExperienceBonus');
    expect(legacyConstants).not.toHaveProperty('protegeLevelBonus');
    // Equoria-h82zc: old contract said a numeric protégé skill bonus existed; it was
    // never applied, and the orchestrator ruled (rulings 10-21, q244) to drop it.
    expect(legacyConstants).not.toHaveProperty('protegeSkillBonus');
    expect(legacyPerks.gentle).toHaveLength(3);
    expect(legacyPerks.energetic).toHaveLength(3);
    expect(legacyPerks.patient).toHaveLength(3);
  });
});

// ── player-facing legacy perks (Equoria-gghoi) ───────────────────────────────

describe('player-facing legacy perks (Equoria-gghoi)', () => {
  it('getPlayerLegacyPerks gives the backend perks with authored labels only, no effect codes', () => {
    const perks = getPlayerLegacyPerks('patient');
    expect(perks.map(p => p.id)).toEqual(['dataDriven', 'memoryBuilder', 'precisionTraining']);
    perks.forEach(perk => {
      expect(Object.keys(perk).sort()).toEqual(['description', 'id', 'name']);
      expect(perk.name).toBeTruthy();
    });
    // Equoria-wgv3i (old contract: 'Systematic approach to trait development', '' and
    // 'Meticulous attention to training details', see header).
    expect(perks.map(p => p.description)).toEqual([
      perkNoEffectDescription,
      perkNoEffectDescription,
      perkNoEffectDescription,
    ]);
  });

  it('every one of the nine perks says it changes nothing, since nothing in the game applies a perk (Equoria-wgv3i)', () => {
    const allPerks = Object.values(legacyPerks).flat();
    expect(allPerks).toHaveLength(9);
    expect(perkNoEffectDescription).toBe('This perk does not change anything in the game.');
    allPerks.forEach(perk => {
      expect(perk.description).toBe(perkNoEffectDescription);
      expect(findPlayerLegacyPerk(perk.id).description).toBe(perkNoEffectDescription);
    });
  });

  it('getPlayerLegacyPerks gives nothing for personalities the backend does not define', () => {
    expect(getPlayerLegacyPerks('playful')).toEqual([]);
    expect(getPlayerLegacyPerks('strict')).toEqual([]);
  });

  it('findPlayerLegacyPerk names a granted perk and refuses one the game never grants', () => {
    expect(findPlayerLegacyPerk('memoryBuilder')).toEqual({
      id: 'memoryBuilder',
      name: 'Memory Builder',
      // Equoria-car5d.7 (old contract: 'Exceptional at building horse-groom synergy'),
      // then empty; Equoria-wgv3i says plainly that it changes nothing.
      description: perkNoEffectDescription,
    });
    expect(findPlayerLegacyPerk('routineMastery')).toBeNull();
  });
});

// ── checkLegacyEligibility — non-existent groom ───────────────────────────────

describe('checkLegacyEligibility — non-existent groom', () => {
  it('returns groomNotFound for non-existent groomId', async () => {
    const result = await checkLegacyEligibility(999999999);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('groomNotFound');
  });
});

// ── getUserLegacyHistory — non-existent user ──────────────────────────────────

describe('getUserLegacyHistory — non-existent user', () => {
  it('returns empty array for user with no legacy relationships', async () => {
    const result = await getUserLegacyHistory('00000000-0000-0000-0000-000000000099');
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(0);
  });
});

// ── DB fixture branch coverage ────────────────────────────────────────────────

describe('groomLegacyService — DB fixture branch coverage (Equoria-jkht)', () => {
  let glsUser;
  let glsGroomActive; // not retired → notRetired
  let glsGroomLowLevel; // retired, Rookie → insufficientLevel
  let glsGroomEligible; // retired, Expert → still insufficientLevel (q244)
  let glsGroomHasLegacy; // retired, existing legacy → legacyAlreadyCreated
  let glsProtegeStub; // stub groom as legacyGroomId for pre-created legacy log
  let glsExpertMentor; // retired Expert with an older legacy log → history reads its stars
  let glsExpertProtege; // that log's protégé
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Scoped, fail-loud cleanup (Equoria-1ohys): swallowed catch arms replaced
    // by the tracker so a failed delete fails the suite instead of leaking a
    // fixture into the canonical DB. Name-prefix scoping ('TestFixture-GLS-')
    // preserved exactly. FK order — groomLegacyLog rows (both the retiredGroom
    // and legacyGroom relations are scoped to the prefix) before grooms
    // (Groom.userId is Restrict), then the user last.
    cleanup.add(
      () =>
        prisma.groomLegacyLog.deleteMany({
          where: { retiredGroom: { name: { startsWith: 'TestFixture-GLS-' } } },
        }),
      'groomLegacyLog:retiredGroom',
    );
    cleanup.add(
      () =>
        prisma.groomLegacyLog.deleteMany({
          where: { legacyGroom: { name: { startsWith: 'TestFixture-GLS-' } } },
        }),
      'groomLegacyLog:legacyGroom',
    );
    cleanup.add(() => prisma.groom.deleteMany({ where: { name: { startsWith: 'TestFixture-GLS-' } } }), 'groom');
    cleanup.add(() => prisma.user.delete({ where: { id: glsUser?.id } }), 'user');

    glsUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `gls-${ts}-${rand()}@test.com`,
        username: `gls${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'GLS',
        lastName: 'Tester',
        money: 1000,
      },
    });

    glsGroomActive = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-Active-${ts}`,
        personality: 'gentle',
        retired: false,
        userId: glsUser.id,
      },
    });

    glsGroomLowLevel = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-LowLevel-${ts}`,
        personality: 'gentle',
        retired: true,
        userId: glsUser.id,
      },
    });

    glsGroomEligible = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-Eligible-${ts}`,
        personality: 'patient',
        retired: true,
        experience: 200,
        starLevel: 'expert',
        userId: glsUser.id,
      },
    });

    glsGroomHasLegacy = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-HasLegacy-${ts}`,
        personality: 'energetic',
        retired: true,
        userId: glsUser.id,
      },
    });

    // Stub protégé groom — only needed as legacyGroomId reference
    glsProtegeStub = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-ProtegeStub-${ts}`,
        personality: 'gentle',
        userId: glsUser.id,
      },
    });

    // Pre-create a legacy log so glsGroomHasLegacy hits the 'legacyAlreadyCreated' branch
    await prisma.groomLegacyLog.create({
      data: {
        retiredGroomId: glsGroomHasLegacy.id,
        legacyGroomId: glsProtegeStub.id,
        inheritedPerk: 'playtimePro',
      },
    });

    // Folded from tests/services/groomLegacyService.test.mjs: a legacy whose mentor has
    // Expert stars. Dated a day earlier so it sorts after the log above (history is
    // newest first), leaving history[0] the Rookie mentor's entry.
    glsExpertMentor = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-ExpertMentor-${ts}`,
        personality: 'gentle',
        retired: true,
        starLevel: 'expert',
        userId: glsUser.id,
      },
    });
    glsExpertProtege = await prisma.groom.create({
      data: {
        name: `TestFixture-GLS-ExpertProtege-${ts}`,
        personality: 'patient',
        userId: glsUser.id,
      },
    });
    await prisma.groomLegacyLog.create({
      data: {
        retiredGroomId: glsExpertMentor.id,
        legacyGroomId: glsExpertProtege.id,
        inheritedPerk: getLegacyPerks('gentle')[0].id,
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 30000);

  it('checkLegacyEligibility: active groom (not retired) → notRetired', async () => {
    const result = await checkLegacyEligibility(glsGroomActive.id);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('notRetired');
    expect(result.starLevel).toBe('rookie');
  });

  it('checkLegacyEligibility: retired Rookie → insufficientLevel', async () => {
    const result = await checkLegacyEligibility(glsGroomLowLevel.id);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('insufficientLevel');
    expect(result.starLevel).toBe('rookie');
    expect(result.requiredStarLevel).toBe(legacyConstants.minimumMentorStarLevel);
  });

  it('checkLegacyEligibility: existing legacy → legacyAlreadyCreated', async () => {
    const result = await checkLegacyEligibility(glsGroomHasLegacy.id);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('legacyAlreadyCreated');
    expect(typeof result.existingLegacyId).toBe('number');
  });

  it('checkLegacyEligibility: retired Expert, no legacy → insufficientLevel (q244)', async () => {
    const result = await checkLegacyEligibility(glsGroomEligible.id);
    expect(result).toEqual({
      eligible: false,
      reason: 'insufficientLevel',
      starLevel: 'expert',
      requiredStarLevel: 'advanced',
    });
  });

  it('getUserLegacyHistory: returns entries for a game-made legacy log', async () => {
    const history = await getUserLegacyHistory(glsUser.id);
    // At minimum: the pre-created legacy for glsGroomHasLegacy
    expect(Array.isArray(history)).toBe(true);
    expect(history.length).toBeGreaterThanOrEqual(1);
    const firstEntry = history[0];
    expect(typeof firstEntry.retiredGroomId).toBe('number');
    expect(typeof firstEntry.protegeGroomId).toBe('number');
    expect(typeof firstEntry.inheritedPerk).toBe('string');
    // q229: the history names each groom's stars, never an old level.
    expect(firstEntry.retiredGroomStarLevel).toBe('rookie');
    expect(firstEntry).not.toHaveProperty('mentorLevel');
  });

  it('getUserLegacyHistory: names the inherited perk with its authored label (Equoria-gghoi)', async () => {
    const history = await getUserLegacyHistory(glsUser.id);
    const entry = history.find(h => h.retiredGroomId === glsGroomHasLegacy.id);
    expect(entry.inheritedPerk).toBe('playtimePro');
    expect(entry.inheritedPerkDetail).toEqual({
      id: 'playtimePro',
      name: 'Playtime Pro',
      // Equoria-wgv3i (old contract: 'Expert at engaging horses through play').
      description: perkNoEffectDescription,
    });
  });

  // Folded from tests/services/groomLegacyService.test.mjs (Equoria-k1vly B).
  it("getUserLegacyHistory: names both grooms and reads each groom's own stars (q229)", async () => {
    const history = await getUserLegacyHistory(glsUser.id);
    const entry = history.find(h => h.retiredGroomId === glsExpertMentor.id);
    expect(entry).toBeDefined();
    expect(entry.retiredGroomName).toBe(glsExpertMentor.name);
    expect(entry.protegeGroomName).toBe(glsExpertProtege.name);
    expect(entry.inheritedPerk).toBe(getLegacyPerks('gentle')[0].id);
    expect(entry.retiredGroomStarLevel).toBe('expert');
    expect(entry.protegeGroomStarLevel).toBe('rookie');
    expect(entry).not.toHaveProperty('mentorLevel');
  });
});
