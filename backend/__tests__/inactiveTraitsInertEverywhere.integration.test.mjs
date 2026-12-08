/**
 * inactiveTraitsInertEverywhere.integration.test.mjs (Equoria-suky9)
 *
 * Owner rulings 2026-10-19 ("Hidden = no effect") and q213 (a dormant trait is carried and
 * does nothing): only a revealed, active trait may change play. The trait effect consumers
 * each used to decide "active" for themselves, six different ways: some read only the
 * `positive` list, some checked `hidden` but not `dormant`. A trait named in a revealed
 * list AND in `hidden` or `dormant` therefore still acted in show scoring (Heart, Brave,
 * Biddable, Competitive, Excitable, Fragile), in training (Eager Learner, Focused) and in
 * the foal reveal ladder (Curious), while every other consumer treated it as inactive.
 *
 * Every consumer now asks the one gate in the traits module (isTraitActive /
 * activeTraitKeys). This file proves, through the real show executor, the real trainHorse
 * and the real reveal and familiarity rules on the equoria_test database, that a horse
 * whose traits are inactive in any form ends exactly where the same horse with no traits
 * ends (score and every recorded score input), and that the same traits, active, do change
 * the result (so the comparison is not vacuous).
 *
 * TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { careForHealth } from './helpers/healthFixture.mjs';
import { giveEligibleRider } from './helpers/eligibleCompetitor.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../tests/helpers/assignTrainer.mjs';
import { executeClosedShows } from '../modules/competition/index.mjs';
import { trainHorse } from '../modules/training/controllers/trainingController.mjs';
import { getTraitsByType, traitRosterIds } from '../modules/traits/index.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';
import { applyTraitDay } from '../modules/traits/services/traitRevealEngine.mjs';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  startingFamiliarityScore,
} from '../modules/horses/services/staffFamiliarityRules.mjs';

const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();

const positiveIds = getTraitsByType('positive');
const negativeIds = getTraitsByType('negative');

/** Every roster trait revealed and switched on. */
const allActive = { positive: [...positiveIds], negative: [...negativeIds], hidden: [], dormant: [] };
/** No traits at all: the reference every inactive form must match. */
const none = { positive: [], negative: [], hidden: [], dormant: [] };
/** The inactive forms the writers produce: carried hidden, or revealed and switched off. */
const canonicalHidden = { positive: [], negative: [], hidden: [...traitRosterIds], dormant: [] };
const canonicalDormant = { positive: [], negative: [], hidden: [], dormant: [...traitRosterIds] };
/** A revealed list that also names the trait as hidden or dormant: still inactive. */
const listedButHidden = { ...allActive, hidden: [...traitRosterIds] };
const listedButDormant = { ...allActive, dormant: [...traitRosterIds] };

const inactiveForms = {
  canonicalHidden,
  canonicalDormant,
  listedButHidden,
  listedButDormant,
};

const stats100 = {
  speed: 100,
  stamina: 100,
  agility: 100,
  balance: 100,
  precision: 100,
  intelligence: 100,
  boldness: 100,
  flexibility: 100,
  obedience: 100,
  focus: 100,
};

let owner;
const horseIds = [];
const showIds = [];

beforeAll(async () => {
  // Callbacks run in registration order: results, entries, shows, riders, training logs,
  // horses, then the owner.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => riderCleanup.run(), 'riders');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLog');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: owner.id } }), 'xpEvent');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `suky9-inert-${uid()}@test.local`,
      username: `suky9i${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Inert',
      lastName: 'Everywhere',
      money: 100000,
    },
  });
}, 60000);

const riderCleanup = createCleanupTracker();

afterAll(async () => {
  await cleanupTestTrainers();
  await cleanup.run();
}, 60000);

/** The recorded score inputs, without the fields that name the entry itself. */
const comparableInputs = inputs =>
  Object.fromEntries(Object.entries(inputs ?? {}).filter(([key]) => !/id$/i.test(key) && key !== 'riderName'));

describe('ridden show settlement: an inactive trait scores what no trait scores', () => {
  // Eventing: Bold and Willing are good (Brave, Biddable), it is one of Fragile's twelve and
  // Excitable's eleven; a Nervous horse has the matrix's -5% that an active Confident clears;
  // a Competitive rider brings in Competitive, Fearful and Insecure; luck is pinned to +1%,
  // which an active Heart lifts to +5%; every startle roll lands.
  it('every inactive form matches the traitless horse, and the active traits do not', async () => {
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-suky9-${uid()}`,
        discipline: 'Eventing',
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: 0,
        runDate: new Date(Date.now() - 60 * 60 * 1000),
        status: 'open',
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate: new Date(Date.now() - 60 * 60 * 1000),
        createdByUserId: owner.id,
      },
    });
    showIds.push(show.id);

    const entrants = {};
    for (const [label, epigeneticModifiers] of Object.entries({ none, allActive, ...inactiveForms })) {
      const horse = await createTestHorse(
        prisma,
        {
          name: `TestFixture-suky9-${label}-${uid()}`,
          sex: 'Mare',
          dateOfBirth: new Date('2018-01-01'),
          age: 7,
          userId: owner.id,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          temperament: 'Nervous',
          epigeneticModifiers,
          ...stats100,
        },
        horseIds,
      );
      await giveEligibleRider(
        prisma,
        { horseId: horse.id, userId: owner.id, rider: { prestige: 75, personality: 'competitive' } },
        riderCleanup,
      );
      entrants[label] = horse;
    }
    await prisma.showEntry.createMany({
      data: Object.values(entrants).map(h => ({ showId: show.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
    });

    await executeClosedShows({ body: { showIds: [show.id] } }, null, {
      scoreRng: () => 0,
      statGainRng: () => 0.999,
    });

    const rows = await prisma.competitionResult.findMany({
      where: { showId: show.id },
      select: { horseId: true, score: true, scoreInputs: true },
    });
    const byLabel = Object.fromEntries(
      Object.entries(entrants).map(([label, h]) => {
        const row = rows.find(r => r.horseId === h.id);
        return [label, { score: Number(row.score), inputs: comparableInputs(row.scoreInputs) }];
      }),
    );

    expect(byLabel.allActive.score).not.toBe(byLabel.none.score);
    for (const label of Object.keys(inactiveForms)) {
      expect([label, byLabel[label]]).toEqual([label, byLabel.none]);
    }
  }, 90000);
});

describe('weekly training: an inactive trait trains like no trait', () => {
  async function trainingHorse(label, epigeneticModifiers) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-suky9-train-${label}-${uid()}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(6),
        age: 6,
        userId: owner.id,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        trainingCooldown: null,
        epigeneticModifiers,
        ...stats100,
      },
      horseIds,
    );
    await assignTestTrainer(horse);
    return horse;
  }

  const outcome = async (label, modifiers) => {
    const horse = await trainingHorse(label, modifiers);
    const result = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    expect(result.success).toBe(true);
    const after = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { ...Object.fromEntries(Object.keys(stats100).map(k => [k, true])), disciplineScores: true },
    });
    return {
      disciplineScoreIncrease: result.disciplineScoreIncrease,
      disciplineGain: result.disciplineGain,
      focusedStatGain: result.focusedStatGain ?? null,
      after,
    };
  };

  it('every inactive form gains the flat +5 and nothing else; active Eager Learner and Focused do more', async () => {
    const reference = await outcome('none', none);
    const active = await outcome('allActive', allActive);
    expect(active.disciplineScoreIncrease).toBe(6);
    expect(active.focusedStatGain).toEqual({ stat: 'precision', amount: 2 });
    expect(reference.disciplineScoreIncrease).toBe(5);
    for (const [label, modifiers] of Object.entries(inactiveForms)) {
      expect([label, await outcome(label, modifiers)]).toEqual([label, reference]);
    }
  }, 90000);
});

describe('the foal reveal ladder: an inactive Curious lifts nothing', () => {
  // Day 5 of life, the third groomed day (Brave is Common: its gate is 3), the groom did
  // Environment Exploration, and the roll is 0.3: above the daily 25%, below Curious's 35%.
  const day = {
    groomed: true,
    groomedDays: 3,
    neglectedDays: 0,
    dayOfLife: 5,
    activities: ['environmentExploration'],
  };
  const carrying = extra => ({ positive: [], negative: [], hidden: ['brave'], dormant: [], ...extra });
  const run = traits => applyTraitDay(traits, day, traitRevealSettings, () => 0.3);

  it('an active Curious lifts the Brave roll and reveals it (the comparison is live)', () => {
    expect(run(carrying({ positive: ['curious'] })).changes).toEqual([
      { trait: 'brave', change: 'revealed', polarity: 'positive' },
    ]);
  });

  it.each([
    ['dormant', carrying({ dormant: ['curious'] })],
    ['listed but dormant', carrying({ positive: ['curious'], dormant: ['curious'] })],
    ['listed but hidden', carrying({ positive: ['curious'], hidden: ['brave', 'curious'] })],
  ])('a %s Curious changes nothing', (_label, traits) => {
    expect(run(traits).changes).toEqual(run(carrying()).changes);
    expect(run(traits).changes).toEqual([]);
  });
});

describe('staff familiarity: an inactive trait builds what no trait builds', () => {
  const cases = [];
  for (const kind of ['groom', 'rider', 'trainer']) {
    const personalities = {
      groom: ['gentle', 'energetic', 'patient', 'strict'],
      rider: ['daring', 'methodical', 'intuitive', 'competitive'],
      trainer: ['focused', 'encouraging', 'technical', 'competitive', 'patient'],
    }[kind];
    for (const staffPersonality of personalities) {
      for (const dayNumber of [1, 9]) {
        cases.push({ kind, staffPersonality, horseTemperament: 'Nervous', dayNumber, foalEnrichment: true });
      }
    }
  }

  it('the day and the starting score match the traitless horse for every staff pairing', () => {
    let activeDiffers = false;
    for (const input of cases) {
      const reference = dailyFamiliarityGain({ ...input, activeTraits: activeTraitSet(none) });
      const active = dailyFamiliarityGain({ ...input, activeTraits: activeTraitSet(allActive) });
      activeDiffers ||= JSON.stringify(active) !== JSON.stringify(reference);
      for (const [label, modifiers] of Object.entries(inactiveForms)) {
        expect([label, input, dailyFamiliarityGain({ ...input, activeTraits: activeTraitSet(modifiers) })]).toEqual([
          label,
          input,
          reference,
        ]);
        expect(
          startingFamiliarityScore({
            kind: input.kind,
            activeTraits: activeTraitSet(modifiers),
            bestPriorRiderScore: 90,
          }),
        ).toBe(0);
      }
    }
    expect(activeDiffers).toBe(true);
    expect(
      startingFamiliarityScore({ kind: 'rider', activeTraits: activeTraitSet(allActive), bestPriorRiderScore: 90 }),
    ).toBe(10);
  });
});
