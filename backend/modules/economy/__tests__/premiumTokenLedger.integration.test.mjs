/**
 * The Premium Token wallet and its ledger (Equoria-li9s4.1): giving, spending and taking back.
 * Real rows in the test database. The race tests hold the player's row with a second client, so
 * every racer is really waiting before any of them may go on. What the database itself refuses is
 * tested in premiumTokensMembershipJobsSchema.integration.test.mjs.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';
import { debitMoneyOrThrow, systemAccountBurn } from '../services/financialLedgerService.mjs';
import {
  findPremiumTokenEntry,
  grantPremiumTokensTx,
  readPremiumTokenBalance,
  spendPremiumTokensTx,
  takeBackPremiumTokensTx,
} from '../services/premiumTokenLedgerService.mjs';

const rows = schemaRows('premiumTokenLedger');
const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await rows.cleanUp();
}, 60000);

const newKey = () => `ledgerTest:${tag()}`;
const inTransaction = work => prisma.$transaction(work, { maxWait: 20000, timeout: 60000 });
const call = extra => ({ source: 'ledgerTest', operationKey: newKey(), ...extra });

const grant = (userId, amount, extra) =>
  inTransaction(tx => grantPremiumTokensTx(tx, call({ userId, amount, ...extra })));
const spend = (userId, price, extra) =>
  inTransaction(tx => spendPremiumTokensTx(tx, call({ userId, price, ...extra })));
const takeBack = (userId, grantEntryId, extra) =>
  inTransaction(tx => takeBackPremiumTokensTx(tx, call({ userId, grantEntryId, ...extra })));

/** The code a refused change carries, any other failure as text, or 'accepted'. */
const outcome = promise =>
  promise.then(
    () => 'accepted',
    error => error.code ?? String(error),
  );
/** The answer of a change, or the code it was refused with. */
const settled = promise => promise.catch(error => error.code ?? String(error));

const newPlayer = async () => (await rows.player()).id;
const balanceOf = userId => readPremiumTokenBalance(prisma, userId);

/**
 * The player's changes, oldest first, after proving that the ledger adds up: numbered 1, 2, 3,
 * every balance the sum of the changes so far, never below zero, and the wallet reads the last.
 */
async function changesOf(userId) {
  const entries = await prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { entryNumber: 'asc' } });
  let sum = 0;
  const expected = entries.map(({ change }, index) => {
    sum += change;
    return { entryNumber: index + 1, balanceAfter: sum };
  });
  expect(entries.map(({ entryNumber, balanceAfter }) => ({ entryNumber, balanceAfter }))).toEqual(expected);
  expect(Math.min(0, ...expected.map(entry => entry.balanceAfter))).toBe(0);
  expect(await balanceOf(userId)).toBe(sum);
  return entries.map(entry => entry.change);
}

// FOR UPDATE, not the weaker lock the wallet takes: it also stops an insert's foreign key check,
// so a writer that forgot its own lock still queues here and then shows the fault.
const playerRow = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

/** Both at once; either may go first. */
const race = (userId, ...senders) =>
  raceBehindLock(
    barrierClient,
    playerRow(userId),
    senders.map(send => () => settled(send())),
  );

/** Both at once, and the first sender is first in the queue. */
async function raceInOrder(userId, first, second) {
  const barrier = await holdLock(barrierClient, playerRow(userId));
  const inFlight = [];
  try {
    inFlight.push(settled(first()));
    await barrier.waitForQueued(1);
    inFlight.push(settled(second()));
    await barrier.waitForQueued(2);
  } finally {
    await barrier.release();
    // Also when the barrier failed: no sender may run on into the next test.
    await Promise.all(inFlight);
  }
  return Promise.all(inFlight);
}

describe('the wallet', () => {
  it('starts at 0, writes one row per change, and leaves coins alone', async () => {
    const userId = await newPlayer();
    const { money } = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await balanceOf(userId)).toBe(0);

    const first = await grant(userId, 5, { details: { note: 'welcome' } });
    expect(first).toMatchObject({ balance: 5, replayed: false });
    expect(first.entry).toMatchObject({ type: 'grant', source: 'ledgerTest', details: { note: 'welcome' } });
    expect(await spend(userId, 2)).toMatchObject({ balance: 3, replayed: false, entry: { type: 'spend' } });
    expect(await grant(userId, 1)).toMatchObject({ balance: 4, replayed: false });

    expect(await changesOf(userId)).toEqual([5, -2, 1]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).money).toBe(money);
    expect(await prisma.userTransaction.count({ where: { userId } })).toBe(0);
  });

  it('can be spent to exactly 0 and no further, even when the caller saves after a refusal', async () => {
    const userId = await newPlayer();
    await grant(userId, 5);
    expect(await spend(userId, 5)).toMatchObject({ balance: 0 });

    const refused = await inTransaction(tx => outcome(spendPremiumTokensTx(tx, call({ userId, price: 1 }))));

    expect(refused).toBe('notEnoughTokens');
    expect(await changesOf(userId)).toEqual([5, -5]);
  });

  it('keeps nothing when the caller fails after the change', async () => {
    const userId = await newPlayer();
    const gift = await grant(userId, 5);
    const failAfter = change =>
      outcome(
        inTransaction(async tx => {
          await change(tx);
          throw Object.assign(new Error('the caller failed'), { code: 'callerFailed' });
        }),
      );

    expect(await failAfter(tx => grantPremiumTokensTx(tx, call({ userId, amount: 3 })))).toBe('callerFailed');
    expect(await failAfter(tx => spendPremiumTokensTx(tx, call({ userId, price: 3 })))).toBe('callerFailed');
    expect(await failAfter(tx => takeBackPremiumTokensTx(tx, call({ userId, grantEntryId: gift.entry.id })))).toBe(
      'callerFailed',
    );

    expect(await changesOf(userId)).toEqual([5]);
  });

  it('refuses a grant past the most a wallet can hold', async () => {
    const userId = await newPlayer();
    expect(await grant(userId, maxPostgresInt)).toMatchObject({ balance: maxPostgresInt });
    expect(await outcome(grant(userId, 1))).toBe('walletFull');
    expect(await changesOf(userId)).toEqual([maxPostgresInt]);
  });

  it('refuses a player who does not exist', async () => {
    expect(await outcome(grant(`nobody-${tag()}`, 1))).toBe('playerNotFound');
  });
});

describe('the plain reads', () => {
  it('answer 0 and null when there is no row, from the root client and inside a transaction', async () => {
    const userId = await newPlayer();
    const operationKey = newKey();
    for (const read of [work => work(prisma), inTransaction]) {
      expect(await read(client => readPremiumTokenBalance(client, userId))).toBe(0);
      expect(await read(client => findPremiumTokenEntry(client, { userId, operationKey }))).toBeNull();
    }
    const { entry } = await grant(userId, 5, { operationKey });
    expect(await findPremiumTokenEntry(prisma, { userId, operationKey })).toMatchObject({ id: entry.id, change: 5 });
  });

  it('do not wait for the player’s row', async () => {
    const userId = await newPlayer();
    const operationKey = newKey();
    await grant(userId, 5, { operationKey });
    const barrier = await holdLock(barrierClient, playerRow(userId));
    try {
      const read = await inTransaction(async tx => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`;
        return [
          await readPremiumTokenBalance(tx, userId),
          (await findPremiumTokenEntry(tx, { userId, operationKey })).change,
        ];
      });
      expect(read).toEqual([5, 5]);
    } finally {
      await barrier.release();
    }
  });

  // Prisma ignores an undefined filter, so these would answer with somebody else's row.
  it('refuse to look without a player or a key', async () => {
    const userId = await newPlayer();
    await grant(userId, 5);
    expect(await outcome(readPremiumTokenBalance(prisma, undefined))).toMatch(/userId is required/);
    expect(await outcome(findPremiumTokenEntry(prisma, { operationKey: 'a' }))).toMatch(/userId is required/);
    expect(await outcome(findPremiumTokenEntry(prisma, { userId }))).toMatch(/operationKey must be/);
  });
});

describe('two requests at once', () => {
  it('lets only one of two spends have the last tokens', async () => {
    const userId = await newPlayer();
    await grant(userId, 5);

    const answers = await race(
      userId,
      () => spend(userId, 5),
      () => spend(userId, 5),
    );

    expect(answers.filter(answer => answer === 'notEnoughTokens')).toHaveLength(1);
    expect(answers.filter(answer => answer.balance === 0)).toHaveLength(1);
    expect(await changesOf(userId)).toEqual([5, -5]);
  });

  it('counts both of two different grants', async () => {
    const userId = await newPlayer();

    const answers = await race(
      userId,
      () => grant(userId, 5),
      () => grant(userId, 3),
    );

    expect(answers.map(answer => answer.replayed)).toEqual([false, false]);
    expect((await changesOf(userId)).sort()).toEqual([3, 5]);
  });

  it.each([
    ['grant', userId => grant(userId, 2, { operationKey: 'doubleClick' }), [5, 2], 7],
    ['spend', userId => spend(userId, 2, { operationKey: 'doubleClick' }), [5, -2], 3],
  ])('does one %s when it is sent twice', async (_label, send, changes, balance) => {
    const userId = await newPlayer();
    await grant(userId, 5);

    const answers = await race(
      userId,
      () => send(userId),
      () => send(userId),
    );

    expect(answers.map(answer => answer.replayed).sort()).toEqual([false, true]);
    expect(answers.map(answer => answer.balance)).toEqual([balance, balance]);
    expect(answers[0].entry.id).toBe(answers[1].entry.id);
    expect(await changesOf(userId)).toEqual(changes);
  });

  it('spends what a grant ahead of it brought', async () => {
    const userId = await newPlayer();

    const [granted, spent] = await raceInOrder(
      userId,
      () => grant(userId, 5),
      () => spend(userId, 5),
    );

    expect([granted.balance, spent.balance]).toEqual([5, 0]);
    expect(await changesOf(userId)).toEqual([5, -5]);
  });

  it('refuses a spend that came before the grant', async () => {
    const userId = await newPlayer();

    const [spent, granted] = await raceInOrder(
      userId,
      () => spend(userId, 5),
      () => grant(userId, 5),
    );

    expect([spent, granted.balance]).toEqual(['notEnoughTokens', 5]);
    expect(await changesOf(userId)).toEqual([5]);
  });

  it('takes back only what a spend ahead of it left', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 50);

    const [spent, taken] = await raceInOrder(
      userId,
      () => spend(userId, 30),
      () => takeBack(userId, entry.id),
    );

    expect(spent).toMatchObject({ balance: 20 });
    expect(taken).toMatchObject({ balance: 0, writtenOff: 30 });
    expect(await changesOf(userId)).toEqual([50, -30, -20]);
  });

  it('refuses a spend that came after the take-back', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 50);

    const [taken, spent] = await raceInOrder(
      userId,
      () => takeBack(userId, entry.id),
      () => spend(userId, 30),
    );

    expect(taken).toMatchObject({ balance: 0, writtenOff: 0 });
    expect(spent).toBe('notEnoughTokens');
    expect(await changesOf(userId)).toEqual([50, -50]);
  });

  it('takes one gift back once', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 5);
    await grant(userId, 5);

    const answers = await race(
      userId,
      () => takeBack(userId, entry.id),
      () => takeBack(userId, entry.id),
    );

    expect(answers.filter(answer => answer === 'alreadyTakenBack')).toHaveLength(1);
    expect(answers.filter(answer => answer.balance === 5)).toHaveLength(1);
    expect(await changesOf(userId)).toEqual([5, 5, -5]);
  });

  it('finishes both when one moves tokens then coins and the other coins then tokens', async () => {
    const userId = await newPlayer();
    const { money } = await prisma.user.update({ where: { id: userId }, data: { money: 100 } });
    const tokens = tx => grantPremiumTokensTx(tx, call({ userId, amount: 2 }));
    const coins = tx =>
      debitMoneyOrThrow(tx, { userId, amount: 10, systemAccount: systemAccountBurn, category: 'ledgerTest' });
    const both = (one, two) => () =>
      inTransaction(async tx => {
        await one(tx);
        await two(tx);
        return 'done';
      });

    expect(await raceInOrder(userId, both(tokens, coins), both(coins, tokens))).toEqual(['done', 'done']);

    expect(await changesOf(userId)).toEqual([2, 2]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).money).toBe(money - 20);
  });
});

describe('a repeated key', () => {
  it('answers with the first row and today’s balance, and writes nothing', async () => {
    const userId = await newPlayer();
    const again = { operationKey: newKey(), details: { item: 'a', list: [1, 2] } };
    const first = await grant(userId, 5, again);
    await grant(userId, 4);

    const repeat = await grant(userId, 5, again);

    expect(repeat).toMatchObject({ replayed: true, balance: 9, entry: { id: first.entry.id, balanceAfter: 5 } });
    expect(await changesOf(userId)).toEqual([5, 4]);
  });

  it('is refused for a different grant, spend or take-back', async () => {
    const userId = await newPlayer();
    const granted = { operationKey: newKey(), details: { note: 'a' } };
    const spent = { operationKey: newKey(), details: { item: 'a' } };
    const taken = { operationKey: newKey() };
    const gift = await grant(userId, 9, granted);
    const other = await grant(userId, 3);
    await spend(userId, 1, spent);
    await takeBack(userId, other.entry.id, taken);

    const different = [
      () => grant(userId, 8, granted),
      () => grant(userId, 9, { ...granted, source: 'elsewhere' }),
      () => grant(userId, 9, { ...granted, details: { note: 'b' } }),
      () => spend(userId, 9, granted),
      () => spend(userId, 1, { ...spent, source: 'elsewhere' }),
      () => spend(userId, 1, { ...spent, details: { item: 'b' } }),
      () => takeBack(userId, gift.entry.id, taken),
    ];
    for (const send of different) {
      expect(await outcome(send())).toBe('operationKeyReused');
    }
    expect(await changesOf(userId)).toEqual([9, 3, -1, -3]);
  });

  it('is the same purchase when only the price changed', async () => {
    const userId = await newPlayer();
    await grant(userId, 9);
    const purchase = { operationKey: newKey(), details: { item: 'a' } };
    await spend(userId, 2, purchase);

    expect(await spend(userId, 4, purchase)).toMatchObject({ replayed: true, balance: 7, entry: { change: -2 } });
    expect(await changesOf(userId)).toEqual([9, -2]);
  });

  it('is another action for another player', async () => {
    const [one, two] = [await newPlayer(), await newPlayer()];
    const operationKey = newKey();
    await grant(one, 5, { operationKey });

    expect(await grant(two, 3, { operationKey })).toMatchObject({ replayed: false, balance: 3 });
    expect([await balanceOf(one), await balanceOf(two)]).toEqual([5, 3]);
  });
});

describe('taking a gift back', () => {
  it('takes an untouched gift whole, and a repeat says the same', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 5);
    const again = { operationKey: newKey() };

    expect(await takeBack(userId, entry.id, again)).toMatchObject({
      balance: 0,
      writtenOff: 0,
      replayed: false,
      entry: { type: 'takeBack', change: -5, takesBackEntryId: entry.id },
    });
    expect(await takeBack(userId, entry.id, again)).toMatchObject({ balance: 0, writtenOff: 0, replayed: true });
    expect(await changesOf(userId)).toEqual([5, -5]);
  });

  it('writes the gift off with a row of 0 when everything is spent', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 5);
    await spend(userId, 5);

    const taken = await takeBack(userId, entry.id);

    expect(taken).toMatchObject({ balance: 0, writtenOff: 5 });
    expect(Object.is(taken.entry.change, 0)).toBe(true);
    expect(await changesOf(userId)).toEqual([5, -5, 0]);
  });

  // Q-DESK-619: what they have at that moment is taken; what comes after it is theirs.
  it('takes 3 of a gift of 5 when 3 are left, and never the 4 won later', async () => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 5);
    await spend(userId, 5);
    await grant(userId, 3);

    expect(await takeBack(userId, entry.id)).toMatchObject({ balance: 0, writtenOff: 2, entry: { change: -3 } });

    expect(await grant(userId, 4)).toMatchObject({ balance: 4 });
    expect(await outcome(takeBack(userId, entry.id))).toBe('alreadyTakenBack');
    expect(await changesOf(userId)).toEqual([5, -5, 3, -3, 4]);
  });

  it('finds only a gift of this player', async () => {
    const [userId, other] = [await newPlayer(), await newPlayer()];
    await grant(userId, 5);
    const { entry: spent } = await spend(userId, 1);
    const { entry: theirs } = await grant(other, 5);

    for (const id of [theirs.id, spent.id, maxPostgresInt]) {
      expect(await outcome(takeBack(userId, id))).toBe('grantNotFound');
    }
    expect(await changesOf(userId)).toEqual([5, -1]);
    expect(await changesOf(other)).toEqual([5]);
  });
});

describe('staff accounts', () => {
  it.each(['moderator', 'admin', 'owner'])('refuses a grant to the %s', async role => {
    const userId = await newPlayer();
    await prisma.user.update({ where: { id: userId }, data: { role } });
    expect(await outcome(grant(userId, 5))).toBe('recipientNotAPlayer');
    expect(await changesOf(userId)).toEqual([]);
  });

  it('leaves a new moderator the tokens they had, and an old key still answers', async () => {
    const userId = await newPlayer();
    const again = { operationKey: newKey() };
    const { entry } = await grant(userId, 5, again);
    await prisma.user.update({ where: { id: userId }, data: { role: 'moderator' } });

    expect(await grant(userId, 5, again)).toMatchObject({ replayed: true, balance: 5, entry: { id: entry.id } });
    expect(await outcome(grant(userId, 5))).toBe('recipientNotAPlayer');
    expect(await changesOf(userId)).toEqual([5]);
  });
});

describe('a bad call', () => {
  const writers = [
    ['grant', grantPremiumTokensTx, 'amount'],
    ['spend', spendPremiumTokensTx, 'price'],
    ['take-back', takeBackPremiumTokensTx, 'grantEntryId'],
  ];

  it.each(writers)('%s: throws before it changes anything', async (_label, write, number) => {
    const userId = await newPlayer();
    const { entry } = await grant(userId, 5);
    const good = call({ userId, [number]: number === 'grantEntryId' ? entry.id : 1 });

    expect(await outcome(write(undefined, good))).toMatch(/interactive transaction client is required/);
    expect(await outcome(write(prisma, good))).toMatch(/interactive transaction client is required/);
    const bad = [
      ...[0, -1, 1.5, '1', undefined, maxPostgresInt + 1].map(value => ({ [number]: value })),
      { userId: undefined },
      { source: ' ' },
      { operationKey: '' },
      { operationKey: 'k'.repeat(201) },
      { details: null },
      { details: ['a'] },
    ];
    for (const change of bad) {
      expect(await outcome(inTransaction(tx => write(tx, { ...good, ...change })))).toMatch(/^Error: Premium Tokens: /);
    }
    expect(await changesOf(userId)).toEqual([5]);
    // The good call, with the longest key, does work.
    const longest = { ...good, operationKey: 'k'.repeat(200) };
    expect(await outcome(inTransaction(tx => write(tx, longest)))).toBe('accepted');
  });
});
