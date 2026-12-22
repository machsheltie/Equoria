/**
 * The top three of a Conformation Show get the placement notice, after the payout has
 * committed, and a notice that cannot be written undoes nothing (Equoria-cjz1j.1).
 *
 * The failure is forced by a trigger on one player's notifications. Creating it takes a
 * table-level lock, so this case has a file of its own, holding the suite lock exclusive.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import {
  createConformationPayoutFixtures,
  evenLuck,
  expectNothingHeld,
  moneyOf,
} from './helpers/conformationPayoutFixtures.mjs';

const startMoney = 1000;
const fee = 100;
const fixtures = createConformationPayoutFixtures('TestFixture-cjz1jnotice');
const settle = show => executeConformationShow(show.id, { rng: evenLuck });

afterAll(() => fixtures.cleanup(), 60000);

describe('the placement notice', () => {
  /** Make Postgres refuse every notification of one player. */
  async function refuseNotificationsOf(userId) {
    const name = `cjz1j_no_notice_${randomBytes(4).toString('hex')}`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION ${name}() RETURNS trigger AS $$
      BEGIN
        IF NEW."userId" = '${userId}' THEN
          RAISE EXCEPTION 'injected test failure (cjz1j)';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${name} BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION ${name}()`,
    );
    return async () => {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON "Notification"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
    };
  }

  const noticesOf = userId =>
    prisma.notification.findMany({ where: { userId, type: 'competitionPlacement' }, select: { payload: true } });

  it('goes to the top three, and one that fails leaves the payout in place', async () => {
    const { show, entrants } = await fixtures.makeDueShow(4, fee);
    const [first, second, third, fourth] = entrants;
    const dropTrigger = await refuseNotificationsOf(first.owner.id);
    try {
      await settle(show);
    } finally {
      await dropTrigger();
    }

    expect(await noticesOf(first.owner.id)).toEqual([]);
    expect(await moneyOf(first.owner.id)).toBe(startMoney - fee + 200);
    const notice = (entrant, placement, prizeWon) => [
      {
        payload: {
          horseName: entrant.horse.name,
          placement,
          discipline: 'Conformation',
          showName: show.name,
          prizeWon,
          ageClass: 'Adults',
        },
      },
    ];
    expect(await noticesOf(second.owner.id)).toEqual(notice(second, '2nd', 120));
    expect(await noticesOf(third.owner.id)).toEqual(notice(third, '3rd', 80));
    expect(await noticesOf(fourth.owner.id)).toEqual([]);
    await expectNothingHeld(show.id);
  }, 120000);
});
