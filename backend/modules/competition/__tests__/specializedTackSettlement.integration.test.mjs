/**
 * specializedTackSettlement.integration.test.mjs (Equoria-2ioxx)
 *
 * Owner rulings 2026-12-08, through the real nightly settlement paths:
 *   - Q-DESK-529 C: in the four driving disciplines only a harness counts in the
 *     saddle place, so the All Purpose Saddle adds nothing there; the All
 *     Purpose Bridle keeps its +2 everywhere; the new All Purpose Harness adds
 *     +2 in all four driving disciplines.
 *   - Q-DESK-530: a Basic Halter gives +2 in Conformation Shows.
 *   - Q-DESK-531 B: the Show Halter and the Show Lead Rope count in
 *     Conformation Shows as strong as regular tack, +5 each.
 *
 * Ridden half: eight horses in one Combined Driving show, no rider, Spirited
 * (Combined Driving neutral), luck pinned to +1% through scoreRng, no stat gain.
 * Each horse's obedience/stamina/focus are equal, so its base is that value.
 *
 * Conformation half: horses identical in everything the judge reads except the
 * halter and lead rope they wear, entered with one groom and settled by
 * executeConformationShow; each score is the bare horse's judged score plus its
 * tack, before health and luck (pinned to +1%).
 *
 * Real DB, TestFixture- fixtures, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { calculateConformationShowScore, executeConformationShow } from '../services/conformationShowService.mjs';

const uid = () => randomBytes(6).toString('hex');
const prefix = 'TestFixture-2ioxx';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
const groomIds = [];
cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
afterAll(() => cleanup.run(), 60000);

async function makeOwner() {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${uid()}@test.local`,
      username: `tx2ioxx${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Specialized',
      lastName: 'Tack',
      money: 0,
    },
  });
  userIds.push(user.id);
  return user;
}

const pastClose = () => new Date(Date.now() - 60 * 60 * 1000);

async function makeShow(owner, fields) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${uid()}`,
      entryFee: 0,
      levelMin: 0,
      levelMax: 999,
      prize: 0,
      runDate: pastClose(),
      status: 'open',
      openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      closeDate: pastClose(),
      createdByUserId: owner.id,
      ...fields,
    },
  });
  showIds.push(show.id);
  return show;
}

async function scoresOf(showId, horses) {
  const results = await prisma.competitionResult.findMany({
    where: { showId },
    select: { horseId: true, score: true },
  });
  return Object.fromEntries(
    horses.map(({ label, horse }) => [label, Number(results.find(r => r.horseId === horse.id).score)]),
  );
}

describe('driving shows: a harness in the saddle place (Q-DESK-529 C)', () => {
  it('scores the All Purpose Saddle 0, the All Purpose Harness and Bridle +2 each, own harness +5', async () => {
    const owner = await makeOwner();
    const cases = [
      // [label, base, tack, expected score]
      // All Purpose pair: the saddle adds nothing, the bridle +2: (40 + 2) x 1.01 = 42.42 -> 42.
      ['all purpose saddle + bridle', 40, { saddle: 'all-purpose-saddle', bridle: 'all-purpose-bridle' }, 42],
      // All Purpose Saddle alone: 44 x 1.01 = 44.44 -> 44.
      ['all purpose saddle alone', 44, { saddle: 'all-purpose-saddle' }, 44],
      // All Purpose Harness + All Purpose Bridle: (45 + 4) x 1.01 = 49.49 -> 49.
      ['all purpose harness + bridle', 45, { saddle: 'all-purpose-harness', bridle: 'all-purpose-bridle' }, 49],
      // All Purpose Harness alone: (49 + 2) x 1.01 = 51.51 -> 52.
      ['all purpose harness alone', 49, { saddle: 'all-purpose-harness' }, 52],
      // Own harness + All Purpose Bridle: (52 + 7) x 1.01 = 59.59 -> 60.
      [
        'own harness + all purpose bridle',
        52,
        { saddle: 'combined-driving-harness', bridle: 'all-purpose-bridle' },
        60,
      ],
      // Own harness + own bridle: (55 + 10) x 1.01 = 65.65 -> 66.
      ['own harness + bridle', 55, { saddle: 'combined-driving-harness', bridle: 'combined-driving-bridle' }, 66],
      // Another driving discipline's harness: 58 x 1.01 = 58.58 -> 59.
      ['other driving harness', 58, { saddle: 'pleasure-driving-harness' }, 59],
      // A discipline saddle: 61 x 1.01 = 61.61 -> 62.
      ['dressage saddle', 61, { saddle: 'dressage-saddle' }, 62],
    ];
    const horses = [];
    for (const [label, base, tack, expected] of cases) {
      const horse = await createTestHorse(
        prisma,
        {
          name: `${prefix}-drive-${uid()}`,
          sex: 'Mare',
          dateOfBirth: new Date('2018-01-01'),
          age: 7,
          userId: owner.id,
          ...careForHealth('Good'), // with fed today: displayed Good, 0%
          lastFedDate: new Date(),
          temperament: 'Spirited', // Combined Driving: neutral (0%)
          obedience: base,
          stamina: base,
          strength: base,
          tack,
        },
        horseIds,
      );
      horses.push({ label, expected, horse });
    }
    const show = await makeShow(owner, { discipline: 'Combined Driving', levelMin: 1 });
    await prisma.showEntry.createMany({
      data: horses.map(({ horse }) => ({ showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 })),
    });

    await executeClosedShows({ body: { showIds: [show.id] } }, null, {
      scoreRng: () => 0,
      statGainRng: () => 0.999,
    });

    expect(await scoresOf(show.id, horses)).toEqual(
      Object.fromEntries(horses.map(({ label, expected }) => [label, expected])),
    );
  }, 60000);
});

describe('conformation shows: halters and lead ropes (Q-DESK-530, Q-DESK-531 B)', () => {
  it('adds the Show Halter and Show Lead Rope +5 each and a Basic Halter +2 to the settled score', async () => {
    const owner = await makeOwner();
    const groom = await prisma.groom.create({
      data: {
        name: `${prefix}-groom-${uid()}`,
        personality: 'gentle',
        userId: owner.id,
      },
    });
    groomIds.push(groom.id);
    const regions = {
      head: 60,
      neck: 60,
      shoulders: 60,
      back: 60,
      legs: 60,
      hooves: 60,
      topline: 60,
      hindquarters: 60,
    };
    const cases = [
      // [label, tack, points over the bare horse]
      ['bare', {}, 0],
      ['show halter', { halter: 'show-halter' }, 5],
      ['show lead rope', { leadRope: 'show-lead-rope' }, 5],
      ['show halter + lead rope', { halter: 'show-halter', leadRope: 'show-lead-rope' }, 10],
      ['leather halter', { halter: 'leather-halter' }, 2],
      ['foal halter', { halter: 'foal-halter' }, 2],
      ['handcrafted halter + show lead rope', { halter: 'crafted-basic-halter', leadRope: 'show-lead-rope' }, 7],
      ['ridden tack only', { saddle: 'dressage-saddle', bridle: 'all-purpose-bridle' }, 0],
    ];
    const horses = [];
    for (const [label, tack, points] of cases) {
      const horse = await createTestHorse(
        prisma,
        {
          name: `${prefix}-conf-${uid()}`,
          sex: 'Mare',
          dateOfBirth: new Date('2018-01-01'),
          age: 7,
          userId: owner.id,
          healthStatus: 'Good',
          bondScore: 50,
          temperament: 'Calm',
          conformationScores: { ...regions, overallConformation: 60 },
          tack,
        },
        horseIds,
      );
      horses.push({ label, points, horse });
    }
    const show = await makeShow(owner, { discipline: 'conformation', showType: 'conformation' });
    const groomSnapshot = {
      id: groom.id,
      name: groom.name,
      // An entry queued before Equoria-k1p62.9 recorded the groom's old skill
      // (Groom.showHandlingSkill, retired by Equoria-car5d.6) in this shape.
      showHandlingSkill: 'competent',
      personality: groom.personality,
    };
    for (const { horse } of horses) {
      await prisma.showEntry.create({
        data: { showId: show.id, horseId: horse.id, userId: owner.id, groomId: groom.id, groomSnapshot },
      });
    }

    // Luck pinned to +1% (the conformation score has a luck roll since
    // Equoria-k1p62.9, as the ridden half's does).
    await executeConformationShow(show.id, { rng: () => 0 });

    // Old contract: bare = 60 x 0.65 + 40 x 0.20 + 50 x 0.08 + 86 x 0.07 = 57, and
    // each horse scored bare + its tack points. New rulings (Stacey: Q-G6, Q-G6-FINAL,
    // Q-DESK-478..483; Equoria-k1p62.9): the 50/20/15/10/5 score from inputs frozen
    // at the run, then health and luck. The halter and lead rope points are unchanged
    // flat points added to the judged score before the percentages, as ridden tack.
    // This entry snapshot is the old format, so Show Handling falls back to the
    // groom's live profile (it has none: the neutral 17.5).
    const rows = await prisma.competitionResult.findMany({ where: { showId: show.id } });
    const rowOf = horse => rows.find(r => r.horseId === horse.id);
    const bareInputs = rowOf(horses.find(h => h.label === 'bare').horse).scoreInputs;
    expect(bareInputs.showHandling).toMatchObject({ points: 17.5, source: 'neutral' });
    expect(bareInputs.luckPercent).toBe(1);
    for (const { label, horse, points } of horses) {
      const row = rowOf(horse);
      expect([label, row.scoreInputs.tackPoints]).toEqual([label, points]);
      expect([label, row.scoreInputs.base]).toEqual([label, bareInputs.base]);
      expect([label, Number(row.score)]).toEqual([
        label,
        calculateConformationShowScore({ ...bareInputs, tackPoints: points }).finalScore,
      ]);
    }
    const scores = await scoresOf(show.id, horses);
    expect(scores['show halter + lead rope']).toBeGreaterThan(scores['show halter']);
    expect(scores['show halter']).toBeGreaterThan(scores.bare);
  }, 60000);
});
