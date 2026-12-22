/**
 * Due shows of every kind whose horses can be bought between entry, run and payout
 * (Equoria-vc855: the Prestige five-owner check counts the owners at the run).
 *
 * One horse fits every kind: it has the ridden stats, the gaits, the conformation and
 * the health the three scorers read, `score` apart, so with the fixed rolls `runShow`
 * passes the placings follow the order of entry. Horses change hands through the real
 * marketplace route. Real DB, no mocks; cleanup() is id-scoped and loud.
 */

import { randomBytes } from 'node:crypto';
import { expect } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../../app.mjs';
import config from '../../../../config/config.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
} from '../../../../__tests__/helpers/eligibleCompetitor.mjs';
import { careForHealth } from '../../../../__tests__/helpers/healthFixture.mjs';
import { releaseShowEscrow } from '../../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createClubShow } from '../../shows/clubShowService.mjs';
import { executeClosedShows } from '../../shows/showExecutionService.mjs';
import {
  checkConformationEntryInTx,
  executeConformationShow,
} from '../../services/conformationShowService.mjs';
import { createEscrowedShowRow } from './escrowedShowRow.mjs';

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const salePrice = 100;
const uid = () => randomBytes(5).toString('hex');

export const wholeGaits = { walk: 70, trot: 70, canter: 70, gallop: 70, gaiting: null };
export const brokenGaits = { walk: 70 };

const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [
      r,
      score,
    ]),
  );

/** The staged JSON of a show: an ordering, a held class, or null. */
export const stagedOf = async showId =>
  (await prisma.show.findUnique({ where: { id: showId }, select: { stagedOrdering: true } }))
    .stagedOrdering;

/** The show's ledger rows, best placing first. */
export const ledgerOf = showId => prisma.$queryRaw`
  SELECT "horseId", "placement", "fieldSize", "distinctOwnerCount", "prestigeValid", "prestigeAwarded"
  FROM "horse_prestige_events" WHERE "showId" = ${showId} ORDER BY "placement"`;

/** @param {string} prefix - TestFixture-... name prefix for every row. */
export function createRunOwnerFixtures(prefix) {
  const ids = { user: [], horse: [], show: [], club: [], groom: [], rider: [] };

  async function makePlayer(money = 0) {
    const tag = uid();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `TFvc855-${tag}`,
        email: `${prefix}-${tag}@test.local`,
        password: 'irrelevant-hash',
        firstName: 'Run',
        lastName: 'Owner',
        money,
      },
    });
    ids.user.push(user.id);
    return user;
  }

  const makePlayers = async count => {
    const players = [];
    for (let i = 0; i < count; i++) {
      players.push(await makePlayer(salePrice));
    }
    return players;
  };

  const makeHorse = (owner, score) =>
    createTestHorse(
      prisma,
      {
        name: `${prefix}-${uid()}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(),
        age: 7,
        userId: owner.id,
        ...careForHealth('Very Good'),
        temperament: 'Calm',
        bondScore: 50,
        speed: score,
        stamina: score,
        agility: score,
        balance: score,
        precision: score,
        strength: score,
        conformationScores: regions(score),
        gaitScores: wholeGaits,
        epigeneticModifiers: { positive: [], negative: [], hidden: [], dormant: [] },
      },
      ids.horse,
    );

  /** Enter `horse` for `player`; a Conformation entry goes through its real entry rules. */
  async function enter(kind, showId, player, horse, db = prisma) {
    let groomFields = {};
    if (kind === 'conformation') {
      const { groom } = await giveEligibleGroom(
        prisma,
        {
          horseId: horse.id,
          userId: player.id,
          assignment: { startDate: new Date(Date.now() - 5 * dayMs) },
        },
        ids.groom,
      );
      groomFields = await prisma.$transaction(tx =>
        checkConformationEntryInTx(tx, {
          horseId: horse.id,
          groomId: groom.id,
          userId: player.id,
        }),
      );
    }
    await db.showEntry.create({
      data: {
        showId,
        horseId: horse.id,
        userId: player.id,
        feePaid: 0,
        ...(kind === 'conformation'
          ? { groomId: groomFields.groomId, groomSnapshot: groomFields.groomSnapshot }
          : {}),
      },
    });
  }

  async function makeShow(kind) {
    const host = await makePlayer();
    const closeDate = new Date(Date.now() - hourMs);
    const openDate = new Date(Date.now() - 8 * dayMs);
    let show;
    if (kind === 'club') {
      const club = await prisma.club.create({
        data: {
          name: `${prefix}-club-${uid()}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'vc855 run owner test club',
          leaderId: host.id,
        },
      });
      ids.club.push(club.id);
      await prisma.clubMembership.create({
        data: { clubId: club.id, userId: host.id, role: 'president' },
      });
      const { id } = await createClubShow({
        clubId: club.id,
        userId: host.id,
        name: `${prefix}-club-${uid()}`,
        discipline: 'Dressage',
        level: 1,
        entryFee: 0,
        kind: 'regular',
      });
      ids.show.push(id);
      show = await prisma.show.update({ where: { id }, data: { closeDate, runDate: closeDate } });
    } else {
      const conformation = kind === 'conformation';
      show = await createEscrowedShowRow(prisma, {
        name: `${prefix}-${kind}-${uid()}`,
        discipline: conformation ? 'Conformation' : 'Dressage',
        showType: kind,
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: conformation ? 0 : 1000,
        openDate,
        closeDate,
        runDate: closeDate,
        status: 'open',
        createdByUserId: host.id,
      });
      ids.show.push(show.id);
    }
    return show;
  }

  /**
   * A due show with `horses` horses entered by `entrants` players in turn, so horse i was
   * entered by player i modulo `entrants` and places i + 1. Every player can buy one horse.
   */
  async function dueShow(kind, { horses = 5, entrants = 5 } = {}) {
    const show = await makeShow(kind);
    const players = await makePlayers(entrants);
    const field = [];
    for (let i = 0; i < horses; i++) {
      const horse = await makeHorse(players[i % entrants], 95 - i * 13);
      await enter(kind, show.id, players[i % entrants], horse);
      field.push(horse);
    }
    return { kind, id: show.id, players, horses: field };
  }

  /** `buyer` buys `horse` from whoever owns it, through the real purchase. */
  async function buy(buyer, horse) {
    await prisma.horse.update({ where: { id: horse.id }, data: { forSale: true, salePrice } });
    const token = jwt.sign({ id: buyer.id, role: buyer.role }, config.jwtSecret, {
      expiresIn: '1h',
    });
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post(`/api/v1/marketplace/buy/${horse.id}`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ price: salePrice });
    expect(res.body).toMatchObject({ success: true });
    expect(res.status).toBe(200);
  }

  /** The nightly run of this one show; the error it ended with, or null. */
  async function runShow({ kind, id }, now = new Date()) {
    try {
      await (kind === 'conformation'
        ? executeConformationShow(id, { now, rng: () => 0.5 })
        : executeClosedShows({ body: { showIds: [id] } }, null, {
            now,
            scoreRng: () => 0.5,
            statGainRng: () => 0.99,
          }));
      return null;
    } catch (error) {
      return error;
    }
  }

  async function cleanup() {
    const tracker = createCleanupTracker();
    const ofShow = { where: { showId: { in: ids.show } } };
    const byId = list => ({ where: { id: { in: list } } });
    tracker.add(() => prisma.competitionResult.deleteMany(ofShow), 'competitionResult');
    tracker.add(() => prisma.showEntry.deleteMany(ofShow), 'showEntry');
    tracker.add(async () => {
      await releaseShowEscrow(ids.show);
      await prisma.show.deleteMany(byId(ids.show)); // ledger rows cascade with the show
    }, 'show');
    tracker.add(
      () => prisma.horseSale.deleteMany({ where: { horseId: { in: ids.horse } } }),
      'horseSale',
    );
    tracker.add(() => prisma.rider.deleteMany(byId(ids.rider)), 'rider');
    tracker.add(() => prisma.groom.deleteMany(byId(ids.groom)), 'groom');
    tracker.add(() => prisma.horse.deleteMany(byId(ids.horse)), 'horse');
    tracker.add(
      () => prisma.clubMembership.deleteMany({ where: { clubId: { in: ids.club } } }),
      'clubMembership',
    );
    tracker.add(() => prisma.club.deleteMany(byId(ids.club)), 'club');
    tracker.add(() => prisma.user.deleteMany(byId(ids.user)), 'user');
    await tracker.run();
  }

  return { ids, makePlayer, makePlayers, makeHorse, enter, dueShow, buy, runShow, cleanup };
}
