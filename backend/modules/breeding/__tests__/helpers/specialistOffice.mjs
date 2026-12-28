/**
 * Players and horses for the tests of a Breeding Specialist's orders and reports
 * (Equoria-omqzc.5, .6): real rows, real sign-in and CSRF. Nobody can take the job on a page yet,
 * so its row, the Premium row and the specialist's price are written directly.
 */

import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { studStatuses } from '../../../../constants/schema.mjs';
import { birthDateForAge } from '../../../../utils/horseAge.mjs';

const origin = 'http://localhost:3000';

const atStud = Object.freeze({ studStatus: studStatuses.public, studFee: 500 });

/** Premium that covers every date these tests use. */
export const alwaysPremium = Object.freeze({
  startsAt: new Date('2026-06-01T04:00:00Z'),
  endsAt: new Date('2036-06-01T04:00:00Z'),
});
export const lapsedPremium = Object.freeze({
  startsAt: new Date('2026-06-01T04:00:00Z'),
  endsAt: new Date('2026-07-01T04:00:00Z'),
});

/** The refusal's status, code and words together, so a failure shows all three. */
export const answer = res => ({
  status: res.status,
  code: res.body.data?.code,
  message: res.body.message,
});

/** Every key at any depth of an answer. */
export function keysOf(value, found = new Set()) {
  if (Array.isArray(value)) {
    value.forEach(part => keysOf(part, found));
  } else if (value !== null && typeof value === 'object') {
    for (const [key, part] of Object.entries(value)) {
      found.add(key);
      keysOf(part, found);
    }
  }
  return [...found].sort();
}

/** Makers whose names all start with `prefix`; `cleanUp` removes exactly what they made. */
export function specialistOffice(prefix) {
  const rows = schemaRows(prefix);

  /** A signed-in player. */
  async function player({ money = 1000, role = 'user' } = {}) {
    const { id, email, username } = await rows.player();
    await prisma.user.update({ where: { id }, data: { money, role } });
    const token = generateTestToken({ id, email, role });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const get = path =>
      request(app)
        .get(`/api/v1${path}`)
        .set('Origin', origin)
        .set('Authorization', `Bearer ${token}`);
    const signed = (req, body, headers = {}) =>
      req
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .set(headers)
        .send(body);
    const post = (path, body, headers) =>
      signed(request(app).post(`/api/v1${path}`), body, headers);
    return {
      id,
      username,
      get,
      post,
      /** One press of the order button: `price` is what it showed, `key` names the press. */
      order: (specialist, mare, stallion, { price = specialist.price, key = randomUUID() } = {}) =>
        post(
          `/breeding-specialists/${specialist.specialistId}/reports`,
          { mareId: mare.id, stallionId: stallion.id, price },
          key === null ? {} : { 'Idempotency-Key': key },
        ),
      /** The specialist's own desk: their price, open or closed, and their count. */
      desk: () => get('/breeding-specialists/mine'),
      saveDesk: (desk, { csrf: withCsrf = true } = {}) =>
        signed(
          request(app).put('/api/v1/breeding-specialists/mine'),
          desk,
          withCsrf ? {} : { 'X-CSRF-Token': 'none' },
        ),
      reportsOf: mare => get(`/breeding-specialists/reports?mareId=${mare.id}`),
      report: reportId => get(`/breeding-specialists/reports/${reportId}`),
      moneyNow: async () =>
        (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money,
      /** The stored coin rows, oldest first. */
      ledger: () =>
        prisma.userTransaction.findMany({
          where: { userId: id },
          orderBy: { id: 'asc' },
          select: {
            type: true,
            category: true,
            amount: true,
            description: true,
            metadata: true,
            balanceAfter: true,
          },
        }),
    };
  }

  /** A player who holds the job and has a price; without a `desk` they have not saved one yet. */
  async function specialist({
    price = 80,
    isOpen = true,
    job = 'breeder',
    premium = alwaysPremium,
    desk = true,
    ...options
  } = {}) {
    const made = await player(options);
    if (premium) {
      await prisma.premiumMembership.create({
        data: { userId: made.id, level: 1, monthsGiven: 1, ...premium },
      });
    }
    if (job) {
      await prisma.playerJob.create({ data: { userId: made.id, job, pickedAt: new Date() } });
    }
    if (!desk) {
      return made;
    }
    const { id: specialistId } = await prisma.breedingSpecialist.create({
      data: { userId: made.id, price, isOpen },
    });
    return { ...made, specialistId, price };
  }

  const horse = (owner, sex, { age = 6, ...extra } = {}) =>
    rows.horse({
      userId: owner?.id ?? null,
      sex,
      age,
      dateOfBirth: birthDateForAge(age, new Date()),
      ...extra,
    });

  /** Every report on this mare, read past the shared client's omissions. */
  const savedReports = mare =>
    prisma.specialistReport.findMany({
      where: { mareId: mare.id },
      orderBy: { id: 'asc' },
      select: { id: true, specialistId: true, clientId: true, stallionId: true, snapshot: true },
    });

  return {
    rows,
    player,
    specialist,
    mare: (owner, extra) => horse(owner, 'Mare', extra),
    stallion: (owner, extra) => horse(owner, 'Stallion', extra),

    atStud,

    /** A client with a mare, a specialist, and another player's stallion at stud. */
    async office({ price = 80, money = 1000 } = {}) {
      const client = await player({ money });
      const breeder = await specialist({ price });
      const studOwner = await player();
      return {
        client,
        breeder,
        studOwner,
        her: await horse(client, 'Mare'),
        him: await horse(studOwner, 'Stallion', atStud),
      };
    },

    /** Coins, coin rows and reports of an office: a refused order leaves all of them alone. */
    stateOf: async ({ client, breeder, studOwner, her }) => ({
      money: [await client.moneyNow(), await breeder.moneyNow(), await studOwner.moneyNow()],
      ledger: [await client.ledger(), await breeder.ledger(), await studOwner.ledger()],
      reports: await savedReports(her),
    }),
    savedReports,

    async cleanUp() {
      const cleanup = createCleanupTracker();
      const userId = { in: [...rows.ids.users] };
      cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId } }), 'ledger');
      cleanup.add(() => rows.cleanUp(), 'rows');
      await cleanup.run();
    },
  };
}
