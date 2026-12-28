/**
 * Reading a Breeding Specialist's saved reports (Equoria-omqzc.5).
 *
 *   - Q-DESK-637: a report stays with the mare, and only her owner of today reads it.
 *   - Q-DESK-633 B: no client, and nothing for the specialist; the count they may see is in
 *     specialistDesk.
 *   - q274, S-Q9, Q-DESK-1042 A: no odds, genes, hidden trait or number. The answers are held
 *     against exact lists, so a new field fails here before a player sees it.
 *   - A horse is named as it is called today while it is there, else as it was saved.
 *
 * Real routes, sign-in and database.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { answer, keysOf, specialistOffice } from './helpers/specialistOffice.mjs';

const { rows, player, specialist, mare, stallion, cleanUp } = specialistOffice('TestFixture-omqzc5read');
afterEach(cleanUp, 60000);

const noMare = { status: 404, code: undefined, message: 'Mare not found' };
const noReport = { status: 404, code: undefined, message: 'Report not found' };
const weakerLine = 'A foal from this pair would be born a little weaker for it.';

// Everything a player must never read, each a word or number found nowhere else in the pair.
const secrets = {
  colorGenotype: { E_Extension: 'secretGene/e', A_Agouti: 'A/a' },
  epigeneticModifiers: { positive: ['secretShown'], negative: [], hidden: ['secretHidden'] },
  temperament: 'Bold',
  speed: 987,
  horseXp: 98765,
};
const secretWords = /secret|odds|genotype|temperament|Bold|percent|%/i;

/** A mare and another player's stallion, both by one grandsire, and the report on them. */
async function reported() {
  const [client, breeder, studOwner] = [await player(), await specialist(), await player()];
  const shared = await stallion(studOwner);
  const her = await mare(client, { sireId: shared.id, ...secrets });
  const him = await stallion(studOwner, {
    sireId: shared.id,
    studStatus: studStatuses.public,
    studFee: 500,
    ...secrets,
  });
  const res = await client.order(breeder, her, him);
  expect(res.status).toBe(201);
  return { client, breeder, studOwner, shared, her, him, ordered: res.body.data.report };
}

async function rename(horse) {
  const name = rows.name();
  await prisma.horse.update({ where: { id: horse.id }, data: { name } });
  return name;
}

async function read(reader, id) {
  const res = await reader.report(id);
  expect(res.status).toBe(200);
  return res.body.data.report;
}

describe('what the answers hold', () => {
  it('the order and the reading show one report, and only the listed facts at any depth', async () => {
    const { client, breeder, her, him, shared, ordered } = await reported();
    const res = await client.report(ordered.id);
    expect(res.body).toEqual({ success: true, data: { report: ordered } });
    expect(Object.keys(ordered).sort()).toEqual([
      'createdAt',
      'foalNote',
      'id',
      'mare',
      'preparedBy',
      'sharedAncestors',
      'stallion',
    ]);
    expect(ordered).toMatchObject({
      preparedBy: breeder.username,
      mare: { name: her.name },
      stallion: { name: him.name },
      foalNote: weakerLine,
    });
    // Exact: neither a horse nor an ancestor carries an id.
    expect(ordered.sharedAncestors).toEqual([
      {
        name: shared.name,
        places: [
          ['sire', 'sire'],
          ['dam', 'sire'],
        ],
      },
    ]);
    const horseFacts = [
      'age',
      'breed',
      'colorName',
      'conformation',
      'faceMarking',
      'gaitScores',
      'legMarkings',
      'name',
      'sex',
      'shade',
      'whitePattern',
    ];
    expect(Object.keys(ordered.mare).sort()).toEqual(horseFacts);
    expect(Object.keys(ordered.stallion).sort()).toEqual(horseFacts);
    const deeper = [
      ...['frontLeft', 'frontRight', 'hindLeft', 'hindRight'],
      ...['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'],
      ...['overallConformation', 'walk', 'trot', 'canter', 'gallop', 'gaiting', 'score', 'name'],
    ];
    const known = [...horseFacts, ...deeper];
    expect(keysOf([ordered.mare, ordered.stallion]).filter(key => !known.includes(key))).toEqual([]);
    expect(JSON.stringify([ordered.mare, ordered.stallion])).not.toMatch(secretWords);
  });

  it("a mare's list is newest first, and each entry is four facts", async () => {
    const { client, breeder, her, him, ordered } = await reported();
    const own = await stallion(client);
    const second = (await client.order(breeder, her, own)).body.data.report;
    const entry = ({ id, createdAt }, stallionName) => ({
      id,
      createdAt,
      preparedBy: breeder.username,
      stallionName,
    });
    const res = await client.reportsOf(her);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        reports: [entry(second, own.name), entry(ordered, him.name)],
        pagination: { page: 1, limit: 50, total: 2, totalPages: 1 },
      },
    });
    const next = await client.get(`/breeding-specialists/reports?mareId=${her.id}&limit=1&page=2`);
    expect(next.body.data.reports).toEqual([entry(ordered, him.name)]);
  });

  it('a mare without reports has an empty list', async () => {
    const owner = await player();
    const res = await owner.reportsOf(await mare(owner));
    expect(res.status).toBe(200);
    expect(res.body.data.reports).toEqual([]);
  });
});

describe('who reads a report', () => {
  it("nobody but the mare's owner: not the specialist, the stallion's owner, staff or a stranger", async () => {
    const { breeder, studOwner, her, ordered } = await reported();
    for (const other of [breeder, studOwner, await player(), await player({ role: 'admin' })]) {
      expect(answer(await other.report(ordered.id))).toEqual(noReport);
      expect(answer(await other.reportsOf(her))).toEqual(noMare);
    }
    const signedOut = await request(app).get(`/api/v1/breeding-specialists/reports/${ordered.id}`);
    expect(signedOut.status).toBe(401);
  });

  it('answers a report or a mare that never was in the same words', async () => {
    const reader = await player();
    expect(answer(await reader.report(2147483647))).toEqual(noReport);
    expect(answer(await reader.reportsOf({ id: 2147483647 }))).toEqual(noMare);
  });

  it('goes with the mare when she is sold', async () => {
    const { client, her, ordered } = await reported();
    const buyer = await player();
    await prisma.horse.update({ where: { id: her.id }, data: { userId: buyer.id } });
    expect(await read(buyer, ordered.id)).toEqual(ordered);
    expect((await buyer.reportsOf(her)).body.data.reports).toHaveLength(1);
    expect(answer(await client.report(ordered.id))).toEqual(noReport);
    expect(answer(await client.reportsOf(her))).toEqual(noMare);
  });

  it.each([
    ['/reports'],
    ['/reports?mareId=mare'],
    ['/reports?mareId=2147483648'],
    ['/reports?mareId=1&limit=101'],
    ['/reports/report'],
    ['/reports/2147483648'],
  ])('a request that makes no sense is refused: %s', async path => {
    const reader = await player();
    expect((await reader.get(`/breeding-specialists${path}`)).status).toBe(400);
  });
});

describe('the names in an old report', () => {
  it('are the ones the pair and an ancestor have today', async () => {
    const { client, shared, her, him, ordered } = await reported();
    const [mareName, stallionName, ancestorName] = [await rename(her), await rename(him), await rename(shared)];
    expect(await read(client, ordered.id)).toEqual({
      ...ordered,
      mare: { ...ordered.mare, name: mareName },
      stallion: { ...ordered.stallion, name: stallionName },
      sharedAncestors: [{ ...ordered.sharedAncestors[0], name: ancestorName }],
    });
    const { reports } = (await client.reportsOf(her)).body.data;
    expect(reports[0].stallionName).toBe(stallionName);
  });

  it('are the saved ones for a horse that is gone', async () => {
    const { client, shared, him, her, ordered } = await reported();
    await prisma.horse.delete({ where: { id: him.id } });
    await prisma.horse.update({ where: { id: her.id }, data: { sireId: null } });
    await prisma.horse.delete({ where: { id: shared.id } });
    expect(await read(client, ordered.id)).toEqual(ordered);
    expect((await client.reportsOf(her)).body.data.reports[0].stallionName).toBe(him.name);
  });

  it("follow the specialist's name while they are here, and keep it when they are gone", async () => {
    const { client, breeder, her, ordered } = await reported();
    const username = rows.name();
    await prisma.user.update({ where: { id: breeder.id }, data: { username } });
    expect((await read(client, ordered.id)).preparedBy).toBe(username);
    expect((await client.reportsOf(her)).body.data.reports[0].preparedBy).toBe(username);
    await prisma.userTransaction.deleteMany({ where: { userId: breeder.id } });
    await prisma.user.delete({ where: { id: breeder.id } });
    expect(await read(client, ordered.id)).toEqual(ordered);
  });

  it('are all that changes: the rest stays as on the day of the report', async () => {
    const { client, her, ordered } = await reported();
    await prisma.horse.update({
      where: { id: her.id },
      data: { conformationScores: { head: 1 }, gaitScores: { walk: 1 }, sireId: null },
    });
    expect(await read(client, ordered.id)).toEqual(ordered);
  });
});
