/**
 * Outage time-back and the last moment to make a Club Prestige pennant (Equoria-sanaf, for
 * Equoria-1zgbx.1) - real HTTP, real DB, the Owner's real fresh codes. Nothing is mocked.
 *
 * A quarter still open for pennants when the outage began gets the lost time. One already closed
 * never reopens. When the club was named does not move, and neither does a breeder's standing
 * (Equoria-2xni0.4).
 *
 * The applied window (23-25 June 2026) is clear of the other time-back suites' windows. Apply moves
 * every matching row in the shared database, so the suite always undoes what it applied.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, freshCode, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbcp');
const rows = schemaRows('TestFixture-sanafTimeBack');
// Noon Eastern is 16:00 UTC in June.
const window = { start: '2026-06-23T12:00', end: '2026-06-25T12:00' };
const [before, start, during, later] = [
  '2026-06-20T16:00:00.000Z',
  '2026-06-23T16:00:00.000Z',
  '2026-06-24T16:00:00.000Z',
  '2026-07-05T16:00:00.000Z',
].map(text => new Date(text));
const givenBack = date => new Date(date.getTime() + 2 * 24 * 3_600_000);

// When each quarter closes for pennants, and when apply must leave it closing.
const quarters = {
  'open past the outage': { closesAt: later, after: givenBack(later) },
  'closing during the outage': { closesAt: during, after: givenBack(during) },
  'closing as the outage began': { closesAt: start, after: start },
  'closed before the outage': { closesAt: before, after: before },
};

let holdBefore;
let owner;
let device;
let applied;
let standing;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => rows.cleanUp(), 'rows');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (await prisma.timeBack.findMany({ where: { appliedById: scope() }, select: { id: true } })).map(
      r => r.id,
    );
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  stopEmailCapture();
  for (const row of Object.values(quarters)) {
    row.id = (await rows.prestigeQuarter(null, '2026-Q1', { closesAt: row.closesAt, namedAt: before })).id;
  }
  const [breeder, breed] = [await rows.player(), await rows.breed()];
  standing = await prisma.breederStanding.create({
    data: {
      userId: breeder.id,
      breedId: breed.id,
      standing: 'established',
      evidence: { results: [] },
      rulesVersion: 'test',
      reachedAt: during,
    },
  });
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  if (open.length > 0) {
    startEmailCapture();
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

/** When each quarter closes now, and when its club was named, by its label. */
async function datesNow() {
  const now = {};
  for (const [label, { id }] of Object.entries(quarters)) {
    const { closesAt, namedAt } = await prisma.clubPrestigeQuarter.findUnique({ where: { id } });
    now[label] = [closesAt, namedAt].map(date => date.toISOString());
  }
  return now;
}

const standingNow = () => prisma.breederStanding.findUnique({ where: { id: standing.id } });

/** The dates as first written, or as apply must leave them. */
const datesExpected = ({ applied: moved }) =>
  Object.fromEntries(
    Object.entries(quarters).map(([label, row]) => [
      label,
      [moved ? row.after : row.closesAt, before].map(date => date.toISOString()),
    ]),
  );

describe('An outage and the last moment to make a pennant', () => {
  it('gives the lost time to a quarter still open when it began, and reopens none', async () => {
    expect(await datesNow()).toEqual(datesExpected({ applied: false }));
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;
    expect(await datesNow()).toEqual(datesExpected({ applied: true }));
    expect(await standingNow()).toEqual(standing);
  }, 120_000);

  it('undo puts every one of them back', async () => {
    expect(applied?.id).toBeDefined();
    const res = await post(
      `${staffApi}/time-back/${applied.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(res.status).toBe(200);
    expect(await datesNow()).toEqual(datesExpected({ applied: false }));
    expect(await standingNow()).toEqual(standing);
  }, 120_000);
});
