/**
 * groomTalentService unit tests
 * (Equoria-rr7 coverage sprint; trainingAnalyticsService retired in Equoria-0fzdj.3).
 *
 * Shared DB fixture: user + groom with no talent selections.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import {
  getTalentTreeDefinitions,
  getGroomTalentSelections,
  validateTalentSelection,
  applyTalentEffects,
  selectTalent,
} from '../services/groomTalentService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
// Equoria-w5n8c: serialise arrange-step create burst (jpmza sibling).
import { createSequentially } from '../../../tests/helpers/createSequentially.mjs';
// Equoria-1ohys: fail-loud scoped cleanup — a cleanup delete that fails must
// turn the suite red so the leaked fixture is fixed at the source, not hidden
// behind a silent no-op catch arm (which leaks rows into the canonical DB).
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

let user;
let groom;
// Module-level fail-loud cleanup for the shared top-level fixtures.
const sharedCleanup = createCleanupTracker();

beforeAll(async () => {
  // Register scoped, FK-ordered cleanup: groom (Restrict on Groom.userId)
  // before the owning user. All id-scoped.
  sharedCleanup.add(() => prisma.groom.delete({ where: { id: groom.id } }), 'shared groom');
  sharedCleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'shared user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `traintalent-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `traintalent${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'TrainTalent',
      lastName: 'Tester',
      money: 1000,
    },
  });

  groom = await prisma.groom.create({
    data: {
      name: `TestFixture-TrainTalentGroom-${Date.now()}`,
      speciality: 'foalCare',
      personality: 'gentle',
      userId: user.id,
    },
  });
}, 30000);

afterAll(() => sharedCleanup.run(), 30000);

// ── groomTalentService ────────────────────────────────────────────────────────

describe('getTalentTreeDefinitions', () => {
  it('returns non-empty object of talent trees', () => {
    const result = getTalentTreeDefinitions();
    expect(typeof result).toBe('object');
    expect(Object.keys(result).length).toBeGreaterThan(0);
  });

  it('gentle personality tree has tier1 talents', () => {
    const result = getTalentTreeDefinitions();
    expect(result.gentle).toBeDefined();
    expect(Array.isArray(result.gentle.tier1)).toBe(true);
    expect(result.gentle.tier1.length).toBeGreaterThan(0);
  });
});

describe('getGroomTalentSelections', () => {
  it('returns null for groom with no talent selections', async () => {
    const result = await getGroomTalentSelections(groom.id);
    expect(result).toBeNull();
  });
});

describe('validateTalentSelection', () => {
  it('returns groomNotFound for non-existent groom', async () => {
    const result = await validateTalentSelection(999999999, 'tier1', 'someTalent');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('groomNotFound');
  });

  it('returns invalidTier for unknown tier', async () => {
    const result = await validateTalentSelection(groom.id, 'tier99', 'someTalent');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('invalidTier');
  });

  it('returns insufficientLevel for fresh groom (level 0) attempting tier1', async () => {
    const trees = getTalentTreeDefinitions();
    const firstTalentId = trees.gentle?.tier1?.[0]?.id ?? 'anyTalent';
    const result = await validateTalentSelection(groom.id, 'tier1', firstTalentId);
    expect(result.valid).toBe(false);
    expect(['insufficientLevel', 'invalidTalent', 'invalidPersonalityTier'].includes(result.reason)).toBe(true);
  });
});

describe('applyTalentEffects', () => {
  it('returns base interaction unchanged for groom with no talent selections', async () => {
    const baseInteraction = { bondingChange: 5, quality: 'good' };
    const result = await applyTalentEffects(groom.id, baseInteraction);
    expect(result.bondingChange).toBe(5);
    expect(Array.isArray(result.talentBonuses)).toBe(true);
    expect(result.talentBonuses).toHaveLength(0);
  });
});

// ── groomTalentService — branch coverage (Equoria-jkht) ──────────────────────
// Covers: validateTalentSelection invalidTalent / invalidPersonalityTier /
//         tierAlreadySelected / prerequisiteRequired tier2 / valid=true;
//         applyTalentEffects with non-null selections (bondingBonus applied).

describe('groomTalentService — branch coverage (Equoria-jkht)', () => {
  let ttUser;
  let ttGroomCalmL5; // personality='calm', level=5, tier1 selected in beforeAll
  let ttGroomCalmL5Fresh; // personality='calm', level=5, no talent selections
  let ttGroomStrictL3; // personality='strict', level=3 → invalidPersonalityTier
  // Equoria-1ohys: fail-loud scoped cleanup for this describe's fixtures.
  const ttCleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Register scoped, FK-ordered cleanup: groom* child (talent selections,
    // scoped to these groom ids) first, then the grooms (Groom.userId Restrict,
    // scoped by the TestFixture-TT- name prefix), then the owning user last.
    ttCleanup.add(
      () =>
        prisma.groomTalentSelections.deleteMany({
          where: { groomId: { in: [ttGroomCalmL5?.id, ttGroomCalmL5Fresh?.id].filter(Boolean) } },
        }),
      'tt talent selections',
    );
    ttCleanup.add(() => prisma.groom.deleteMany({ where: { name: { startsWith: 'TestFixture-TT-' } } }), 'tt grooms');
    ttCleanup.add(() => prisma.user.delete({ where: { id: ttUser.id } }), 'tt user');

    ttUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `tt-branch-${ts}-${rand()}@test.com`,
        username: `ttbranch${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'TT',
        lastName: 'Branch',
        money: 1000,
      },
    });

    [ttGroomCalmL5, ttGroomCalmL5Fresh, ttGroomStrictL3] = await createSequentially([
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-TT-CalmL5-${ts}`,
            speciality: 'foalCare',
            personality: 'gentle',
            userId: ttUser.id,
          },
        }),
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-TT-CalmL5Fresh-${ts}`,
            speciality: 'foalCare',
            personality: 'gentle',
            userId: ttUser.id,
          },
        }),
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-TT-StrictL3-${ts}`,
            speciality: 'foalCare',
            personality: 'strict',
            userId: ttUser.id,
          },
        }),
    ]);

    // Seed a tier1 selection for ttGroomCalmL5 so tierAlreadySelected branch fires
    await prisma.groomTalentSelections.create({
      data: { groomId: ttGroomCalmL5.id, tier1: 'gentleHands' },
    });
  }, 30000);

  afterAll(() => ttCleanup.run(), 30000);

  it('invalidTalent: talentId not in personality tree for valid tier', async () => {
    const result = await validateTalentSelection(ttGroomCalmL5.id, 'tier1', 'nonexistentXyz');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('invalidTalent');
  });

  it('invalidPersonalityTier: personality not in TALENT_TREES (strict)', async () => {
    // strict personality → TALENT_TREES.strict is undefined → invalidPersonalityTier
    const result = await validateTalentSelection(ttGroomStrictL3.id, 'tier1', 'anyTalent');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('invalidPersonalityTier');
  });

  it('tierAlreadySelected: tier1 already has a selection', async () => {
    const result = await validateTalentSelection(ttGroomCalmL5.id, 'tier1', 'gentleHands');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('tierAlreadySelected');
  });

  // Owner rulings 2026-10-28 (q229, q244; Equoria-2xxvd): no 1-10 level, and stars open
  // no tier for now, so with the prerequisite met the level check is what refuses.
  // Old contract: a level-5 groom got valid=true here.
  it('tier2 with tier1 prerequisite met is refused by level: stars open no tier (q244)', async () => {
    const result = await validateTalentSelection(ttGroomCalmL5.id, 'tier2', 'empathicSync');
    expect(result).toEqual({ valid: false, reason: 'insufficientLevel', requiredStarLevel: 'intermediate' });
  });

  it('prerequisiteRequired tier1: attempting tier2 with no prior selections', async () => {
    const result = await validateTalentSelection(ttGroomCalmL5Fresh.id, 'tier2', 'empathicSync');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('prerequisiteRequired');
    expect(result.prerequisite).toBe('tier1');
  });

  it('applyTalentEffects: bondingBonus from gentleHands talent increases bondingChange', async () => {
    const baseInteraction = { bondingChange: 5 };
    const result = await applyTalentEffects(ttGroomCalmL5.id, baseInteraction);
    expect(result.talentBonuses.length).toBeGreaterThan(0);
    expect(result.bondingChange).toBeGreaterThan(5);
  });
});

// ── groomTalentService — selectTalent + qualityBonus branches (Equoria-rr7) ──
// Covers: selectTalent valid path (lines 279-309), validation-fail throw (lines 283-284),
//         tier3 prerequisite 'tier1' fallback (line 256 false arm),
//         applyTalentEffects qualityBonus (lines 365-368)

describe('groomTalentService — selectTalent and effect branches (Equoria-rr7)', () => {
  let st2User;
  let st2GroomCalmL3; // calm, level=3 — selectTalent valid path
  let st2GroomCalmL8; // calm, level=8, no selections — tier3 prerequisite 'tier1' branch
  let st2GroomQuality; // energetic, tier1='enthusiasmBoost' seeded — qualityBonus path
  // Equoria-1ohys: fail-loud scoped cleanup for this describe's fixtures.
  const st2Cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Register scoped, FK-ordered cleanup: groom* child (talent selections,
    // scoped to these groom ids — also covers any selection selectTalent created
    // mid-test) first, then the grooms (Groom.userId Restrict, scoped by the
    // TestFixture-ST2- name prefix), then the owning user last.
    st2Cleanup.add(
      () =>
        prisma.groomTalentSelections.deleteMany({
          where: { groomId: { in: [st2GroomCalmL3?.id, st2GroomCalmL8?.id, st2GroomQuality?.id].filter(Boolean) } },
        }),
      'st2 talent selections',
    );
    st2Cleanup.add(
      () => prisma.groom.deleteMany({ where: { name: { startsWith: 'TestFixture-ST2-' } } }),
      'st2 grooms',
    );
    st2Cleanup.add(() => prisma.user.delete({ where: { id: st2User.id } }), 'st2 user');

    st2User = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `st2-${ts}-${rand()}@test.com`,
        username: `st2${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'ST2',
        lastName: 'Branch',
        money: 1000,
      },
    });

    [st2GroomCalmL3, st2GroomCalmL8, st2GroomQuality] = await createSequentially([
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-ST2-CalmL3-${ts}`,
            speciality: 'foalCare',
            personality: 'gentle',
            userId: st2User.id,
          },
        }),
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-ST2-CalmL8-${ts}`,
            speciality: 'foalCare',
            personality: 'gentle',
            userId: st2User.id,
          },
        }),
      () =>
        prisma.groom.create({
          data: {
            name: `TestFixture-ST2-Quality-${ts}`,
            speciality: 'foalCare',
            personality: 'energetic',
            userId: st2User.id,
          },
        }),
    ]);

    // Seed talent selections directly for applyTalentEffects branch tests
    await createSequentially([
      () =>
        prisma.groomTalentSelections.create({
          data: { groomId: st2GroomQuality.id, tier1: 'enthusiasmBoost' },
        }),
    ]);
  }, 30000);

  afterAll(() => st2Cleanup.run(), 30000);

  // Owner rulings 2026-10-28 (q229, q244; Equoria-2xxvd): stars open no tier for now.
  // Old contract: a level-3 groom selected tier 1 here.
  it('selectTalent: a tier 1 choice is refused by level and writes nothing (q244)', async () => {
    await expect(selectTalent(st2GroomCalmL3.id, 'tier1', 'gentleHands')).rejects.toThrow('Invalid talent selection');
    await expect(prisma.groomTalentSelections.count({ where: { groomId: st2GroomCalmL3.id } })).resolves.toBe(0);
  });

  it('selectTalent: validation-fail throws "Invalid talent selection" (lines 283-284)', async () => {
    // tier2 with no tier1 → prerequisiteRequired
    await expect(selectTalent(st2GroomCalmL3.id, 'tier2', 'empathicSync')).rejects.toThrow('Invalid talent selection');
  });

  it('tier3 prerequisite: no selections → prerequisite="tier1" (line 256 false arm)', async () => {
    // st2GroomCalmL8 has no selections; requesting tier3 hits the condition
    // selections?.tier1 is undefined (falsy) → 'tier1' branch
    const result = await validateTalentSelection(st2GroomCalmL8.id, 'tier3', 'masterBonding');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('prerequisiteRequired');
    expect(result.prerequisite).toBe('tier1');
  });

  it('applyTalentEffects: qualityBonus from enthusiasmBoost sets qualityModifier (lines 365-368)', async () => {
    const baseInteraction = { bondingChange: 5 };
    const result = await applyTalentEffects(st2GroomQuality.id, baseInteraction);
    // enthusiasmBoost has qualityBonus=0.15 → qualityModifier = 1 + 0.15 = 1.15
    expect(typeof result.qualityModifier).toBe('number');
    expect(result.qualityModifier).toBeGreaterThan(1);
    expect(result.talentBonuses.some(b => b.talentId === 'enthusiasmBoost')).toBe(true);
  });
});
