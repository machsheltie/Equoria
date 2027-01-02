/**
 * A Qualifier, Championship or Invitational takes only horses with its Prestige rank
 * (Equoria-3siaj.3).
 *
 * Q-DESK-770 A: "Distinguished horses may enter the first Prestige Invitationals; Elite horses
 * also get the premier Invitationals"; Bible volume 13: Recognized opens Qualifiers "in the
 * relevant discipline", Accomplished opens Championships. Q-DESK-771 A: "entry checked at entry
 * time, never removed later".
 *
 * Real app, JWT, CSRF and database; a second connection holds real locks. No mocks. Tests marked
 * "guard" pass without the rule too: they show what the rule must not change.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { registryBreedFor } from '../../../__tests__/helpers/schemaRows.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  competitionDateOfBirth,
  giveEligibleRider,
  giveEligibleGroom,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { enterShowDeferredTx, getShowForEntry } from '../services/competitionRouteQueries.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import {
  conformationScope,
  giveRank,
  majorEventColumns,
  overallPrestigeScope,
  rankRows,
  registryChampionshipColumns,
  riddenScope,
} from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-3siaj3';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const fee = 250;
/** A paid entry records the player's fee and the show's holding of it. */
const ledgerRowsPerEntry = 2;
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const riderIds = [];
const groomIds = [];
const clubIds = [];
const cleanup = createCleanupTracker();
let barrierClient;

async function makeUser(money = 10_000) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `siaj3${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Rank',
      lastName: 'Tester',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

const conformationScores = Object.fromEntries(
  ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline', 'overallConformation'].map(
    region => [region, 70],
  ),
);

/** A horse that meets every other rule of a ridden and of a Conformation Show. */
async function makeHorse(userId, data = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      conformationScores,
      ...data,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId }, riderIds);
  const { groom } = await giveEligibleGroom(
    prisma,
    { horseId: horse.id, userId, assignment: { createdAt: new Date(Date.now() - 5 * dayMs) } },
    groomIds,
  );
  return { ...horse, groomId: groom.id };
}

async function makeRankedHorse(userId, rank, scope) {
  const horse = await makeHorse(userId);
  await giveRank(horse.id, rank, scope);
  return horse;
}

/** An open show of the game's own; `event` makes it a major event, `data` changes any column. */
async function makeShow({ event = null, showType = 'ridden', discipline = 'Dressage', ...data } = {}) {
  const kind = showType === 'conformation' ? { showType, discipline: 'Conformation' } : { showType, discipline };
  const closeDate = new Date(Date.now() + 7 * dayMs);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      ...kind,
      entryFee: fee,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      runDate: closeDate,
      closeDate,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
      ...(event ? majorEventColumns({ ...event, ...kind }) : {}),
      ...data,
    },
  });
  showIds.push(show.id);
  return show;
}

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function post(user, path, body) {
  const token = tokenFor(user);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const get = (user, path) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

const enter = (user, show, horse, extra = {}) =>
  show.showType === 'conformation'
    ? post(user, '/api/v1/competition/conformation/enter', {
        showId: show.id,
        horseId: horse.id,
        groomId: horse.groomId,
        ...extra,
      })
    : post(user, '/api/v1/competition/enter', { showId: show.id, horseId: horse.id, ...extra });

/** Every trace an entry would leave. */
async function traces(user, show) {
  const [row, showRow, entries, ledger, weekly] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
    prisma.showEntry.count({ where: { showId: show.id } }),
    prisma.userTransaction.count({ where: { userId: user.id } }),
    prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  ]);
  return { money: Number(row.money), feeEscrow: showRow.feeEscrow, entries, ledger, weekly };
}

const refusalOf = (rankWord, competition) => ({
  success: false,
  code: 'prestigeRankRequired',
  message: `For horses with the Prestige rank ${rankWord} in ${competition}. This horse has not reached that rank yet.`,
});

async function expectRefused(user, show, horse, refusal) {
  const before = await traces(user, show);
  const res = await enter(user, show, horse);
  expect({ status: res.status, body: res.body }).toEqual({ status: 400, body: refusal });
  expect(await traces(user, show)).toEqual(before);
}

beforeAll(async () => {
  barrierClient = createBarrierClient();
  const ofShow = { where: { showId: { in: showIds } } };
  cleanup.add(() => releaseShowEscrow(showIds), 'escrow');
  cleanup.add(() => prisma.competitionResult.deleteMany(ofShow), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany(ofShow), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
}, 60000);

afterAll(() => cleanup.run(), 60000);

/** [event, the rank just below, the rank needed, a higher one, the word for the rank needed] */
const events = [
  ['a Qualifier', { eventClass: 'qualifier' }, null, 'recognized', 'accomplished', 'Recognized'],
  ['a Championship', { eventClass: 'championship' }, 'recognized', 'accomplished', 'distinguished', 'Accomplished'],
  [
    'an Invitational',
    { eventClass: 'prestigeInvitational' },
    'accomplished',
    'distinguished',
    'legendary',
    'Distinguished',
  ],
  [
    'a premier Invitational',
    { eventClass: 'prestigeInvitational', premier: true },
    'distinguished',
    'elite',
    'renowned',
    'Elite',
  ],
];

describe.each([
  ['ridden', 'Dressage', riddenScope('Dressage')],
  ['conformation', 'Conformation', conformationScope],
])('the rank a %s event asks for', (showType, competition, scope) => {
  it.each(events)(
    '%s refuses the rank just below and takes that rank and a higher one',
    async (_name, event, below, needed, above, word) => {
      const player = await makeUser();
      const show = await makeShow({ event, showType });
      await expectRefused(player, show, await makeRankedHorse(player.id, below, scope), refusalOf(word, competition));
      for (const [taken, rank] of [needed, above].entries()) {
        const res = await enter(player, show, await makeRankedHorse(player.id, rank, scope));
        expect(res.status).toBe(201);
        expect(await traces(player, show)).toMatchObject({
          money: 10_000 - (taken + 1) * fee,
          feeEscrow: (taken + 1) * fee,
          entries: taken + 1,
          ledger: (taken + 1) * ledgerRowsPerEntry,
        });
      }
    },
    90000,
  );

  it('counts only the rank in its own kind of competition', async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'championship' }, showType });
    const horse = await makeRankedHorse(player.id, 'legendary', overallPrestigeScope);
    await giveRank(horse.id, 'legendary', riddenScope('Racing'));
    await giveRank(horse.id, 'legendary', showType === 'ridden' ? conformationScope : riddenScope('Dressage'));
    await expectRefused(player, show, horse, refusalOf('Accomplished', competition));
  }, 60000);

  it("counts only this horse's ranks, not a stablemate's", async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'qualifier' }, showType });
    await makeRankedHorse(player.id, 'legendary', scope);
    await expectRefused(player, show, await makeHorse(player.id), refusalOf('Recognized', competition));
  }, 60000);

  it.each([
    ['a class without a rule yet', { prestigeEventClass: 'seasonalChampionship', key: 'winter' }],
    ['a key the game did not write', { prestigeEventClass: 'championship', key: 'championship' }],
    ['a breed and a key the game did not write', { prestigeEventClass: 'registryChampionship', key: 'registry' }],
  ])(
    'lets nobody in at a show with %s',
    async (_name, { prestigeEventClass, key }) => {
      const player = await makeUser();
      const horse = await makeRankedHorse(player.id, 'legendary', scope);
      const show = await makeShow({
        showType,
        prestigeEventClass,
        prestigeOccurrenceKey: `${key}/${uid()}`,
        ...(await registryBreedFor(prestigeEventClass)),
      });
      const before = await traces(player, show);
      expect((await enter(player, show, horse)).status).toBe(500);
      expect(await traces(player, show)).toEqual(before);
    },
    60000,
  );

  it('guard: takes a horse without any rank at a regular and at a seasonal show', async () => {
    const player = await makeUser();
    const seasonal = { prestigeEventClass: 'seasonalEvent', prestigeOccurrenceKey: `season/${uid()}` };
    for (const columns of [{}, seasonal]) {
      const show = await makeShow({ showType, ...columns });
      expect((await enter(player, show, await makeHorse(player.id))).status).toBe(201);
    }
  }, 60000);

  it('says the same before the entry as at the entry', async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'championship' }, showType });
    const ready = await makeRankedHorse(player.id, 'accomplished', scope);
    const short = await makeRankedHorse(player.id, 'recognized', scope);
    const { code, message } = refusalOf('Accomplished', competition);
    let verdictOf;
    if (showType === 'ridden') {
      const res = await get(player, `/api/v1/competition/show/${show.id}/entry-options`);
      expect(res.status).toBe(200);
      verdictOf = async ({ id }) => {
        const { eligible, code: given, reason } = res.body.data.horses.find(h => h.horseId === id);
        return { eligible, code: given, reasons: reason ? [reason] : [] };
      };
    } else {
      verdictOf = async ({ id }) => {
        const res = await get(player, `/api/v1/competition/conformation/eligibility/${id}?showId=${show.id}`);
        expect(res.status).toBe(200);
        const { eligible, errors } = res.body.data;
        return { eligible, code: eligible ? null : code, reasons: errors };
      };
    }
    expect(await verdictOf(ready)).toEqual({ eligible: true, code: null, reasons: [] });
    expect(await verdictOf(short)).toEqual({ eligible: false, code, reasons: [message] });
    expect((await enter(player, show, ready)).status).toBe(201);
    expect((await enter(player, show, short)).body.message).toBe(message);
  }, 60000);
});

/**
 * Old contract (Equoria-3siaj.3): a horse of any breed, Accomplished, entered a Registry
 * Championship with a made-up key (`registry/...`), ridden or Conformation.
 * Rulings: one is held "for each breed" and for horses "that could enter" (Q-DESK-1082),
 * Accomplished in Conformation (Q-DESK-1181); Equoria-2xni0.6 checks its key and its breed.
 * New contract: the same rank, asked of a horse of the breed at a show the game could have opened.
 * With the made-up key nobody gets in: the "lets nobody in" cases above hold that for both kinds.
 */
it('asks a Registry Championship entrant for Accomplished', async () => {
  const player = await makeUser();
  const recognized = await makeRankedHorse(player.id, 'recognized', conformationScope);
  const accomplished = await makeRankedHorse(player.id, 'accomplished', conformationScope);
  expect(recognized.breedId).toBe(accomplished.breedId);
  const show = await makeShow({ showType: 'conformation', ...registryChampionshipColumns(accomplished.breedId) });
  await expectRefused(player, show, recognized, refusalOf('Accomplished', 'Conformation'));
  expect((await enter(player, show, accomplished)).status).toBe(201);
}, 60000);

describe('every way in', () => {
  it('several horses sent at once: only those with the rank are entered and charged', async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'qualifier' } });
    const scope = riddenScope('Dressage');
    const ranks = ['recognized', null, 'elite', null];
    const horses = [];
    for (const rank of ranks) {
      horses.push(await makeRankedHorse(player.id, rank, scope));
    }
    const answers = await Promise.all(horses.map(horse => enter(player, show, horse)));
    expect(answers.map(res => res.status)).toEqual([201, 400, 201, 400]);
    const entries = await prisma.showEntry.findMany({ where: { showId: show.id }, select: { horseId: true } });
    expect(entries.map(e => e.horseId).sort()).toEqual([horses[0].id, horses[2].id].sort());
    expect(await traces(player, show)).toMatchObject({
      money: 10_000 - 2 * fee,
      feeEscrow: 2 * fee,
      ledger: 2 * ledgerRowsPerEntry,
    });
  }, 90000);

  it.each(['club', 'player'])(
    'a show made by a %s that carries an event class is not a way around the rank',
    async maker => {
      const player = await makeUser();
      const president = await makeUser();
      const club = await prisma.club.create({
        data: {
          name: `${prefix}-club-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'rank check test club',
          leaderId: president.id,
        },
      });
      clubIds.push(club.id);
      const show = await makeShow({
        event: { eventClass: 'championship' },
        ...(maker === 'club' ? { createdByClubId: club.id } : { createdByUserId: president.id }),
      });
      await expectRefused(player, show, await makeHorse(player.id), refusalOf('Accomplished', 'Dressage'));
      const ready = await makeRankedHorse(player.id, 'accomplished', riddenScope('Dressage'));
      expect((await enter(player, show, ready)).status).toBe(201);
    },
    60000,
  );

  it('a class or rank sent by the player changes nothing', async () => {
    const player = await makeUser();
    const claimed = {
      prestigeEventClass: 'regular',
      prestigeOccurrenceKey: null,
      rankNeeded: null,
      ranksHeld: ['legendary'],
      rank: 'legendary',
    };
    for (const showType of ['ridden', 'conformation']) {
      const show = await makeShow({ event: { eventClass: 'championship' }, showType });
      const before = await traces(player, show);
      const res = await enter(player, show, await makeHorse(player.id), claimed);
      expect(res.body.code).toBe('prestigeRankRequired');
      expect(await traces(player, show)).toEqual(before);
    }
  }, 60000);
});

describe('the rank is judged inside the entry', () => {
  it('on the class the show is stored with, whatever the caller read before', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id);
    const { id: showId } = await makeShow({ event: { eventClass: 'championship' } });
    const read = await getShowForEntry(showId);
    for (const show of [read, { ...read, prestigeEventClass: 'regular', prestigeOccurrenceKey: null }]) {
      const entering = enterShowDeferredTx({ show, showId, horseId: horse.id, userId: player.id });
      await expect(entering).rejects.toMatchObject({ code: 'prestigeRankRequired' });
    }
    expect(await traces(player, { id: showId })).toMatchObject({ money: 10_000, entries: 0, feeEscrow: 0 });
  }, 60000);

  it('a rank being recorded at the same moment counts only once it is recorded', async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'qualifier' } });
    const horse = await makeHorse(player.id);
    const [row] = rankRows(horse.id, 'recognized', riddenScope('Dressage'));
    const recording = await holdLock(barrierClient, tx => tx.horsePrestigeRank.create({ data: row }));
    try {
      await expectRefused(player, show, horse, refusalOf('Recognized', 'Dressage'));
    } finally {
      await recording.release();
    }
    expect((await enter(player, show, horse)).status).toBe(201);
    expect(await traces(player, show)).toMatchObject({ money: 10_000 - fee, feeEscrow: fee, entries: 1 });
  }, 60000);

  it('guard: a rank recorded while the entry waits for its turn counts for that entry', async () => {
    const player = await makeUser();
    const show = await makeShow({ event: { eventClass: 'qualifier' } });
    const horse = await makeHorse(player.id);
    const turn = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
    );
    const entering = enter(player, show, horse);
    const answered = entering.then(res => res.status);
    try {
      await turn.waitForQueued(1);
      await giveRank(horse.id, 'recognized', riddenScope('Dressage'));
    } finally {
      await turn.release();
    }
    expect(await answered).toBe(201);
    expect(await traces(player, show)).toMatchObject({ money: 10_000 - fee, feeEscrow: fee, entries: 1 });
  }, 60000);
});

describe('after the entry (Q-DESK-771: never removed later)', () => {
  it('guard: the entry runs and pays the player who entered, sold and with no rank left', async () => {
    const player = await makeUser();
    const buyer = await makeUser();
    const show = await makeShow({ event: { eventClass: 'championship' } });
    const horse = await makeRankedHorse(player.id, 'accomplished', riddenScope('Dressage'));
    expect((await enter(player, show, horse)).status).toBe(201);
    // No game code removes a rank; without one, only a run that never reads ranks can pass.
    await prisma.horsePrestigeRank.deleteMany({ where: { horseId: horse.id } });
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
    await prisma.show.update({ where: { id: show.id }, data: { closeDate: new Date(Date.now() - 3_600_000) } });

    await executeClosedShows({ body: { showIds: [show.id] } }, null, { statGainRng: () => 0.99 });

    expect(await prisma.show.findUnique({ where: { id: show.id } })).toMatchObject({ status: 'completed' });
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(1);
    const result = await prisma.competitionResult.findFirst({ where: { showId: show.id } });
    expect(result).toMatchObject({ horseId: horse.id, entrantUserId: player.id });
    expect(Number(result.placement)).toBe(1);
    expect((await traces(player, show)).money).toBe(10_000);
  }, 90000);

  it('guard: a rank changes no part of a score', async () => {
    const player = await makeUser();
    const horse = await makeHorse(player.id, { precision: 120, flexibility: 90, obedience: 80 });
    const now = new Date();
    const scoreNow = async () => {
      const row = await prisma.horse.findUnique({ where: { id: horse.id }, include: { prestigeRanks: true } });
      const [scored] = scoreShowEntries({
        show: { id: 1, showType: 'ridden', discipline: 'Dressage' },
        entries: [{ horseId: horse.id, horse: row }],
        assignmentByHorseId: new Map(),
        rng: () => 0.5,
        now,
      });
      return { ranks: row.prestigeRanks.length, score: scored.score, breakdown: scored.breakdown };
    };
    const before = await scoreNow();
    await giveRank(horse.id, 'legendary', riddenScope('Dressage'));
    await giveRank(horse.id, 'legendary', overallPrestigeScope);
    expect(before.ranks).toBe(0);
    expect(await scoreNow()).toEqual({ ...before, ranks: 12 });
  }, 60000);
});

describe('the Home suggestion', () => {
  const suggestedTo = async user => {
    const res = await get(user, '/api/v1/next-actions');
    expect(res.status).toBe(200);
    return res.body.data.actions.filter(a => a.type === 'compete').map(a => a.metadata.showId);
  };

  it('offers a Championship only for a horse with the rank, and survives a show it cannot judge', async () => {
    const soon = minutes => {
      const at = new Date(Date.now() + minutes * 60 * 1000);
      return { closeDate: at, runDate: at };
    };
    const unready = await makeUser();
    await makeRankedHorse(unready.id, 'recognized', riddenScope('Dressage'));
    const ready = await makeUser();
    await makeHorse(ready.id);
    await makeRankedHorse(ready.id, 'accomplished', riddenScope('Dressage'));
    // It closes first, so it would be the suggestion if it were taken for an ordinary show.
    const unjudgeable = await makeShow({
      prestigeEventClass: 'seasonalChampionship',
      prestigeOccurrenceKey: `winter/${uid()}`,
      ...soon(2),
    });
    const show = await makeShow({ event: { eventClass: 'championship' }, ...soon(3) });

    const toUnready = await suggestedTo(unready);
    expect(toUnready).not.toContain(show.id);
    expect(toUnready).not.toContain(unjudgeable.id);
    expect(await suggestedTo(ready)).toEqual([show.id]);
  }, 60000);
});
