/**
 * Equoria-masgo: the staff module's start-up ports fail closed until the app fills them.
 *
 * The staff routes reach other modules' rules and tools through ports, because the
 * staff module cannot import those modules without a cycle. Only the app layer fills them:
 * backend/app/routers.mjs calls each register* in buildRouters. Unfilled, every port throws
 * a clear error rather than answer with nothing, so a script or test that skips the app
 * fails loudly instead of renaming without the name rule, showing traits without the
 * viewer rule, or running an empty payday or show tool.
 *
 * Each case takes a fresh copy of its port in its own module registry
 * (jest.isolateModulesAsync, as in
 * modules/staff/__tests__/staffDeviceCookieProfiles.integration.test.mjs) and registers the
 * real implementation routers.mjs registers, so nothing here changes what any other test in
 * this worker reads. Payday, replays and show tools are only checked to be the registered
 * functions; nothing is run.
 */

import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma, { Prisma } from '../../packages/database/prismaClient.mjs';
import {
  declinePendingRequestsForSire,
  horseNameRejectionReason,
  pregnancyFeedCountsAfter,
  releaseStaffIfRetiredTx,
} from '../modules/horses/index.mjs';
import { createClubTx, endBlockedFriendshipsTx } from '../modules/community/index.mjs';
import { publicTraitModifiers } from '../modules/traits/index.mjs';
import { processWeeklySalaries, replayGroomPayrollTx } from '../modules/grooms/index.mjs';
import { replayRiderPayrollTx } from '../modules/riders/index.mjs';
import { diagnoseQuarantinedShow, testRunQuarantinedShow, runQuarantinedShow } from '../modules/competition/index.mjs';

/** A fresh, never-registered copy of a staff port, in its own module registry. */
async function freshPort(file) {
  let port;
  await jest.isolateModulesAsync(async () => {
    port = await import(`../modules/staff/services/${file}`);
  });
  return port;
}

afterEach(() => jest.resetModules());

describe('staff start-up ports fail closed until registered (Equoria-masgo)', () => {
  it('horse-name rule: throws unregistered; registered, answers exactly as the horses rule', async () => {
    const port = await freshPort('contentRulesPort.mjs');
    expect(() => port.horseNameRejection('Moonlit Meadow')).toThrow(
      'The horse-name rule was not registered at start-up',
    );

    port.registerHorseNameRule(horseNameRejectionReason);
    for (const name of ['Moonlit Meadow', 42, '', 'x'.repeat(500)]) {
      expect(port.horseNameRejection(name)).toBe(horseNameRejectionReason(name));
    }
    expect(port.horseNameRejection('Moonlit Meadow')).toBeNull();
    expect(port.horseNameRejection(42)).toBe('type');
  });

  it('horse trait view: throws unregistered; registered, shows hidden traits only when asked', async () => {
    const port = await freshPort('horseTraitViewPort.mjs');
    const modifiers = { positive: ['curious'], negative: [], hidden: ['playful'], dormant: [] };
    expect(() => port.horseTraitView(modifiers, { includeHidden: false })).toThrow(
      'The horse trait view was not registered at start-up',
    );

    port.registerHorseTraitView(publicTraitModifiers);
    for (const includeHidden of [false, true]) {
      expect(port.horseTraitView(modifiers, { includeHidden })).toEqual(
        publicTraitModifiers(modifiers, { includeHidden }),
      );
    }
    expect(port.horseTraitView(modifiers, { includeHidden: false })).not.toHaveProperty('hidden');
  });

  it('declining stud requests: throws unregistered; registered, runs the horses rule in the transaction', async () => {
    const port = await freshPort('studRequestPort.mjs');
    const params = { sireId: 2_147_483_000, reason: 'listingChanged' }; // no such stallion
    await expect(port.declineStudRequestsTx(prisma, params)).rejects.toThrow(
      'Declining stud requests was not registered at start-up',
    );

    port.registerStudRequestDecline(declinePendingRequestsForSire);
    expect(await port.declineStudRequestsTx(prisma, params)).toEqual([]);
  });

  it("releasing a retired horse's staff: throws unregistered; registered, runs the horses rule in the transaction", async () => {
    const port = await freshPort('retiredStaffPort.mjs');
    const horseId = 2_147_483_000; // no such horse
    await expect(prisma.$transaction(tx => port.releaseRetiredHorseStaffTx(tx, horseId))).rejects.toThrow(
      'Releasing a retired horse’s staff was not registered at start-up',
    );

    port.registerRetiredStaffRelease(releaseStaffIfRetiredTx);
    expect(await prisma.$transaction(tx => port.releaseRetiredHorseStaffTx(tx, horseId))).toBeNull();
  });

  it('counting the feeds of moved pregnancies: throws unregistered; registered, runs the horses rule in the transaction', async () => {
    const port = await freshPort('pregnancyFeedsPort.mjs');
    const seen = [];
    const assigned = await prisma.$transaction(async tx => {
      const timeBack = await tx.timeBack.create({
        data: {
          windowStart: new Date(0),
          windowEnd: new Date(60_000),
          pauseSeconds: 60,
          appliedById: randomUUID(),
          summary: {},
          reversedAt: new Date(),
        },
      });
      const bred = Prisma.sql`'2026-12-01T12:00:00Z'::timestamp(3)`;
      const noMare = Prisma.sql`SELECT 2147483000 AS rid, ${bred} AS old, ${bred} AS nv`;
      // A time-back that moves no pregnancy asks for nothing.
      const none = Prisma.sql`${noMare} WHERE FALSE`;
      expect((await port.feedCountsOfMoveTx(tx, timeBack.id, none)).sql).toBe('');
      expect((await port.feedCountsOfUndoTx(tx, timeBack.id)).sql).toBe('');
      await expect(port.feedCountsOfMoveTx(tx, timeBack.id, noMare)).rejects.toThrow(
        'Counting the feeds of a mare in foal was not registered at start-up',
      );
      port.registerPregnancyFeedCounts((client, moves) => {
        seen.push({ sameTransaction: client === tx, ids: moves.map(move => move.id) });
        return pregnancyFeedCountsAfter(client, moves);
      });
      const assignment = await port.feedCountsOfMoveTx(tx, timeBack.id, noMare);
      await tx.timeBack.delete({ where: { id: timeBack.id } });
      return assignment;
    });
    expect(seen).toEqual([{ sameTransaction: true, ids: [2147483000] }]);
    expect(assigned.values).toEqual(['{}']);
  });

  it('creating a club: throws unregistered; registered, runs the community function in the transaction', async () => {
    const port = await freshPort('clubCreationPort.mjs');
    const input = { name: `TestFixture-port-${randomUUID()}`, type: 'breed', category: 'Morgan', description: 'x' };
    await expect(port.createClub(prisma, input)).rejects.toThrow('Creating a club was not registered at start-up');

    port.registerClubCreation(createClubTx);
    const undo = new Error('undo');
    let created;
    await expect(
      prisma.$transaction(async tx => {
        created = await port.createClub(tx, input);
        throw undo;
      }),
    ).rejects.toBe(undo);
    expect(created).toEqual({ id: expect.any(Number), ...input });
    expect(await prisma.club.count({ where: { name: input.name } })).toBe(0);
  });

  it('ending blocked friendships: throws unregistered; registered, runs the community function in the transaction', async () => {
    const port = await freshPort('blockedFriendshipsPort.mjs');
    const userId = randomUUID(); // no such player
    await expect(prisma.$transaction(tx => port.endBlockedFriendships(tx, userId))).rejects.toThrow(
      'Ending blocked friendships was not registered at start-up',
    );

    port.registerBlockedFriendshipEnding(endBlockedFriendshipsTx);
    await expect(prisma.$transaction(tx => port.endBlockedFriendships(tx, userId))).resolves.toBeUndefined();
  });

  it('groom payday: throws unregistered; registered, hands back the registered payday', async () => {
    const port = await freshPort('groomPayrollPort.mjs');
    expect(() => port.groomPayrollRun()).toThrow('The groom payday was not registered at start-up');

    // The grooms module's weekly payday itself (routers.mjs registers it behind a
    // no-argument wrapper); it is handed back, never run here.
    port.registerGroomPayrollRun(processWeeklySalaries);
    expect(port.groomPayrollRun()).toBe(processWeeklySalaries);
  });

  it("payroll re-run: throws unregistered; registered, hands back each kind's replay and still refuses other kinds", async () => {
    const port = await freshPort('payrollReplayPort.mjs');
    for (const staffType of ['groom', 'rider']) {
      expect(() => port.payrollReplay(staffType)).toThrow('The payroll re-run was not registered at start-up');
    }

    port.registerPayrollReplays({ groom: replayGroomPayrollTx, rider: replayRiderPayrollTx });
    expect(port.payrollReplay('groom')).toBe(replayGroomPayrollTx);
    expect(port.payrollReplay('rider')).toBe(replayRiderPayrollTx);
    expect(() => port.payrollReplay('trainer')).toThrow('The payroll re-run was not registered at start-up');
  });

  it('quarantined-show tools: throw unregistered; registered, hands back the competition tools', async () => {
    const port = await freshPort('quarantinedShowToolsPort.mjs');
    expect(() => port.quarantinedShowTools()).toThrow('Quarantined-show tools were not registered at start-up');

    port.registerQuarantinedShowTools({ diagnoseQuarantinedShow, testRunQuarantinedShow, runQuarantinedShow });
    const tools = port.quarantinedShowTools();
    expect(tools).toEqual({ diagnoseQuarantinedShow, testRunQuarantinedShow, runQuarantinedShow });
    expect(Object.isFrozen(tools)).toBe(true);
  });
});
