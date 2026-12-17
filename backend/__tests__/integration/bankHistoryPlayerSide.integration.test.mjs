/**
 * Bank history shows only the player's own side of each money move, the right
 * way round (Equoria-qyhir, Bible Vol 15 row 1 / audit E01).
 *
 * The ledger holds two kinds of row: the player's own row, and the game's own
 * side of a move (metadata.systemAccountSide: the escrow or burn account the
 * coins went to or came from, attributed to the player). The Bank page used to
 * show both by credit/debit alone, so a Horse Trader buy showed a spend AND an
 * income, entry fees and funding a prize showed as income, and winnings and
 * host revenue showed as spending. The wallet was always right; only the
 * history read was wrong.
 *
 * Every move here is made by the real code: the Horse Trader buy over HTTP, a
 * hosted show built through createShow, entries through the entry handler, and
 * the settlement through executeClosedShows. The history is read from the real
 * GET /api/v1/users/transactions route. Real backend, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { executeClosedShows } from '../../modules/competition/shows/showExecutionService.mjs';
import { createFundedShowFixtures } from '../../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const dir = dirname(fileURLToPath(import.meta.url));
const storePrice = 1000;
const PRIZE = 1000;
const entryFee = PRIZE / 10;

const fx = createFundedShowFixtures('TestFixture-qyhir');
const cleanup = createCleanupTracker();
const horseIds = [];

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

/** The history the page receives, as `category:type:amount` strings. */
async function historyOf(user) {
  const res = await request(app)
    .get('/api/v1/users/transactions')
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .query({ pageSize: 100 });
  expect(res.status).toBe(200);
  return res.body.data;
}

const shape = rows => rows.map(t => `${t.category}:${t.type}:${t.amount}`).sort();

describe('Bank history: the player side of each move, once, the right way round (Equoria-qyhir)', () => {
  let breedId;

  beforeAll(async () => {
    const names = Object.keys(JSON.parse(readFileSync(resolve(dir, '../../data/breedStarterStats.json'), 'utf8')));
    const [breed] = await prisma.$queryRaw`
      SELECT id FROM breeds
       WHERE name = ANY(${names})
         AND jsonb_typeof("breedGeneticProfile"->'ratingProfiles') = 'object'
       ORDER BY id LIMIT 1`;
    if (!breed) {
      throw new Error('bankHistoryPlayerSide needs a seeded breed; refusing to skip silently.');
    }
    breedId = breed.id;
  }, 30_000);

  afterAll(async () => {
    await cleanup.run();
    await fx.cleanup();
  }, 60_000);

  it('a Horse Trader buy is one spending row', async () => {
    const buyer = await fx.makeUser(5000, 'buyer');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ breedId, sex: 'Mare' });
    expect(res.status).toBe(201);
    horseIds.push(res.body.data.horse.id);

    const history = await historyOf(buyer);
    expect(shape(history.transactions)).toEqual([`horseTraderPurchase:debit:${storePrice}`]);
    expect(history.total).toBe(1);
  }, 60_000);

  it('hosting, entering, winning and host revenue each show once, on the player side', async () => {
    const { creator, showId, entrants } = await fx.buildClosedShow({
      prize: PRIZE,
      entryFee,
      entrantCount: 3,
    });
    await executeClosedShows({ body: { showIds: [showId] } }, null);

    // The host funded the prize (spending) and received every entry fee (income).
    const host = await historyOf(creator);
    expect(shape(host.transactions)).toEqual(
      [`showCreatePrizeEscrow:debit:${PRIZE}`, `showEntryFeesReceived:credit:${entryFee * 3}`].sort(),
    );
    expect(host.total).toBe(2);

    // Each entrant paid the fee (spending) and the winnings, if any, are income.
    const results = await prisma.competitionResult.findMany({ where: { showId } });
    const won = new Map(results.map(r => [r.horseId, Number(r.prizeWon ?? 0)]));
    let prizesSeen = 0;
    for (const { owner, horse } of entrants) {
      const expected = [`competitionEntry:debit:${entryFee}`];
      const prize = won.get(horse.id) ?? 0;
      if (prize > 0) {
        expected.push(`showPayoutPrize:credit:${prize}`);
        prizesSeen += 1;
      }
      const history = await historyOf(owner);
      expect(shape(history.transactions)).toEqual(expected.sort());
      expect(history.total).toBe(expected.length);
    }
    expect(prizesSeen).toBeGreaterThan(0);
  }, 120_000);
});
